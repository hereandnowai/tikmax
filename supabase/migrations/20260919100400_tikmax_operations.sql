-- =====================================================================
-- tikmax — operator and administrator RPCs
--
-- The two back-office surfaces. Both are SECURITY DEFINER and both check
-- authority on the first line: an operator function starts from
-- `current_operator_id()` and can only ever touch that company's rows, and an
-- admin function starts from `is_admin()`.
--
-- Nothing here takes an operator id from the client for authorisation. Where
-- one is passed, it is checked against `has_operator_access()` first.
-- =====================================================================

-- ---------------------------------------------------------------------
-- seat layout generation
--
-- Operators pick a coach template and a row count; the server builds the
-- layout JSON. Letting a client post arbitrary layout JSON would let it invent
-- seats, or berths priced at the multiplier, on a coach that has neither.
-- ---------------------------------------------------------------------
create or replace function public.generate_layout(
  p_template text,
  p_rows int,
  p_ladies_rows int default 0
)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_cols       int[];
  v_total_cols int;
  v_kind       text := 'seater';
  v_span       int  := 1;
  v_decks      int  := 1;
  v_seats      jsonb := '[]'::jsonb;
  v_n          int := 0;
  v_row        int;
  v_col        int;
  v_deck       int;
  v_prefix     text;
  v_deck_seats jsonb;
  v_out        jsonb := '[]'::jsonb;
begin
  if p_rows is null or p_rows < 1 or p_rows > 30 then
    raise exception 'INVALID_ROW_COUNT';
  end if;

  case p_template
    -- 2+2 with a central aisle: the standard air-conditioned intercity coach.
    when 'SEATER_2X2'  then v_cols := array[0,1,3,4];   v_total_cols := 5;
    -- 3+2, the high-density configuration common on regional routes.
    when 'SEATER_3X2'  then v_cols := array[0,1,2,4,5]; v_total_cols := 6;
    -- 2+1, wider seats, premium services.
    when 'SEATER_2X1'  then v_cols := array[0,1,3];     v_total_cols := 4;
    -- 14-seat minibus: 3 across with a single seat opposite the door.
    when 'MINIBUS_3X1' then v_cols := array[0,1,2,4];   v_total_cols := 5;
    -- Berths, two decks, one berth spanning two grid rows.
    when 'SLEEPER_2X1' then v_cols := array[0,1,3];     v_total_cols := 4;
                            v_kind := 'sleeper'; v_span := 2; v_decks := 2;
    else raise exception 'UNKNOWN_LAYOUT_TEMPLATE: %', p_template;
  end case;

  for v_deck in 0 .. v_decks - 1 loop
    v_seats := '[]'::jsonb;
    v_prefix := case when v_decks = 1 then '' when v_deck = 0 then 'L' else 'U' end;
    for v_row in 0 .. p_rows - 1 loop
      foreach v_col in array v_cols loop
        v_n := v_n + 1;
        v_seats := v_seats || jsonb_build_object(
          'id',      v_prefix || (case when v_decks = 1 then v_n else v_n - v_deck * p_rows * array_length(v_cols, 1) end),
          'row',     v_row * v_span,
          'col',     v_col,
          'kind',    v_kind,
          'rowSpan', v_span,
          -- Seats set aside for women travellers, counted from the front.
          'ladies',  (v_row < p_ladies_rows)
        );
      end loop;
    end loop;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'key',   case when v_deck = 0 then 'lower' else 'upper' end,
      'rows',  p_rows * v_span,
      'cols',  v_total_cols,
      'seats', v_seats
    ));
  end loop;

  return jsonb_build_object(
    'decks', v_out,
    'aisleCols', array_to_json(
      array(select g from generate_series(0, v_total_cols - 1) g where not (g = any (v_cols)))
    )::jsonb,
    'template', p_template
  );
end;
$$;

create or replace function public.layout_seat_count(p_layout jsonb)
returns int
language sql
immutable
as $$
  select count(*)::int
  from jsonb_array_elements(p_layout -> 'decks') d,
       jsonb_array_elements(d -> 'seats') s;
$$;

-- =====================================================================
-- OPERATOR
-- =====================================================================

-- Postgres ships `unaccent` as an extension that may not be enabled. This
-- keeps slug generation working either way rather than failing an application.
create or replace function public.unaccent_fallback(p_text text)
returns text
language sql
immutable
as $$
  select translate(
    p_text,
    'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ',
    'aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUY'
  );
$$;


/**
 * Submit or update a company's application to join tikmax.
 *
 * Creates the operator in PENDING and promotes the caller's profile to the
 * OPERATOR role. This is the one path by which a role changes without an
 * administrator, and it is safe: OPERATOR by itself grants nothing until an
 * administrator approves the company, and an APPROVED company cannot be
 * edited back into PENDING to escape a suspension.
 */
create or replace function public.operator_apply(p_application jsonb)
returns public.operators
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user     uuid := auth.uid();
  v_existing public.operators;
  v_operator public.operators;
  v_slug     text;
  v_name     text := trim(coalesce(p_application ->> 'name', ''));
  v_default_rate numeric := coalesce(
    (select (value #>> '{}')::numeric from public.platform_settings where key = 'default_commission_rate'), 8.0);
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if length(v_name) < 2 then
    raise exception 'COMPANY_NAME_REQUIRED';
  end if;
  if coalesce(p_application ->> 'country_code', '') = '' then
    raise exception 'COUNTRY_REQUIRED';
  end if;

  select * into v_existing from public.operators where owner_id = v_user
    and status in ('DRAFT', 'PENDING', 'APPROVED', 'SUSPENDED')
    order by created_at limit 1;

  if found and v_existing.status in ('APPROVED', 'SUSPENDED') then
    raise exception 'ALREADY_REGISTERED';
  end if;

  v_slug := regexp_replace(lower(unaccent_fallback(v_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from v_slug) || '-' || substr(md5(v_user::text), 1, 4);

  if found then
    update public.operators set
      name                = v_name,
      legal_name          = nullif(p_application ->> 'legal_name', ''),
      country_code        = upper(p_application ->> 'country_code'),
      registration_number = nullif(p_application ->> 'registration_number', ''),
      tax_id              = nullif(p_application ->> 'tax_id', ''),
      transport_licence   = nullif(p_application ->> 'transport_licence', ''),
      contact_name        = nullif(p_application ->> 'contact_name', ''),
      contact_phone       = nullif(p_application ->> 'contact_phone', ''),
      contact_email       = nullif(p_application ->> 'contact_email', ''),
      head_office_city_id = nullif(p_application ->> 'head_office_city_id', '')::int,
      payout_wallet       = nullif(p_application ->> 'payout_wallet', ''),
      payout_number       = nullif(p_application ->> 'payout_number', ''),
      status              = 'PENDING'
    where id = v_existing.id
    returning * into v_operator;
  else
    insert into public.operators (
      name, slug, owner_id, country_code, status, legal_name, registration_number, tax_id,
      transport_licence, contact_name, contact_phone, contact_email, head_office_city_id,
      payout_wallet, payout_number, commission_rate, rating, brand_color
    ) values (
      v_name, v_slug, v_user, upper(p_application ->> 'country_code'), 'PENDING',
      nullif(p_application ->> 'legal_name', ''),
      nullif(p_application ->> 'registration_number', ''),
      nullif(p_application ->> 'tax_id', ''),
      nullif(p_application ->> 'transport_licence', ''),
      nullif(p_application ->> 'contact_name', ''),
      nullif(p_application ->> 'contact_phone', ''),
      nullif(p_application ->> 'contact_email', ''),
      nullif(p_application ->> 'head_office_city_id', '')::int,
      nullif(p_application ->> 'payout_wallet', ''),
      nullif(p_application ->> 'payout_number', ''),
      v_default_rate, 0, '#0A78D0'
    ) returning * into v_operator;

    insert into public.operator_members (operator_id, user_id, member_role)
    values (v_operator.id, v_user, 'OWNER')
    on conflict do nothing;
  end if;

  -- Promote to OPERATOR, but never demote an administrator who happens to
  -- also run a company in a test environment.
  update public.profiles set role = 'OPERATOR' where id = v_user and role = 'PASSENGER';

  perform public.log_audit('operator.apply', 'operator', v_operator.id::text,
    jsonb_build_object('name', v_operator.name, 'country', v_operator.country_code));

  return v_operator;
end;
$$;

/** The caller's company, with its live counts. Null when they have none. */
create or replace function public.operator_me()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', o.id,
    'name', o.name,
    'slug', o.slug,
    'status', o.status,
    'country_code', o.country_code,
    'legal_name', o.legal_name,
    'registration_number', o.registration_number,
    'tax_id', o.tax_id,
    'transport_licence', o.transport_licence,
    'contact_name', o.contact_name,
    'contact_phone', o.contact_phone,
    'contact_email', o.contact_email,
    'head_office_city_id', o.head_office_city_id,
    'payout_wallet', o.payout_wallet,
    'payout_number', o.payout_number,
    'commission_rate', o.commission_rate,
    'rating', o.rating,
    'review_note', o.review_note,
    'reviewed_at', o.reviewed_at,
    'bus_count', (select count(*)::int from public.buses b where b.operator_id = o.id),
    'trip_count', (select count(*)::int from public.trips t
                     join public.buses b on b.id = t.bus_id where b.operator_id = o.id),
    'member_role', coalesce((select m.member_role::text from public.operator_members m
                              where m.operator_id = o.id and m.user_id = auth.uid()), 'OWNER')
  )
  from public.operators o
  where o.id = public.current_operator_id();
$$;

/** Headline numbers for the operator dashboard, in one round trip. */
create or replace function public.operator_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_op int := public.current_operator_id();
  v_today date;
  v_tz text;
begin
  if v_op is null then
    raise exception 'NO_OPERATOR';
  end if;

  select coalesce(c.timezone, 'UTC') into v_tz
  from public.operators o left join public.countries c on c.code = o.country_code
  where o.id = v_op;
  v_today := (now() at time zone v_tz)::date;

  return jsonb_build_object(
    'today', v_today,
    'currency', coalesce((select c.currency from public.operators o
                          join public.countries c on c.code = o.country_code where o.id = v_op), 'XOF'),
    'departures_today', (
      select count(*)::int from public.trips t
      join public.buses b on b.id = t.bus_id
      where b.operator_id = v_op and t.active
    ),
    'seats_sold_today', (
      select count(*)::int from public.booking_seats bs
      join public.bookings bk on bk.id = bs.booking_id
      where bk.operator_id = v_op and bs.travel_date = v_today and bs.active
    ),
    'revenue_today', coalesce((
      select sum(bk.base_fare - bk.commission_amount) from public.bookings bk
      where bk.operator_id = v_op and bk.travel_date = v_today and bk.status = 'CONFIRMED'
    ), 0),
    'revenue_30d', coalesce((
      select sum(bk.base_fare - bk.commission_amount) from public.bookings bk
      where bk.operator_id = v_op and bk.status = 'CONFIRMED'
        and bk.created_at >= now() - interval '30 days'
    ), 0),
    'bookings_30d', (
      select count(*)::int from public.bookings bk
      where bk.operator_id = v_op and bk.created_at >= now() - interval '30 days'
    ),
    'balance', coalesce((
      select sum(amount) from public.operator_ledger where operator_id = v_op
    ), 0),
    -- Seats sold against seats offered across the next seven days of departures.
    'occupancy_7d', coalesce((
      select round(100.0 * sum(sold) / nullif(sum(offered), 0), 0)
      from (
        select
          b.total_seats as offered,
          (select count(*)::int from public.booking_seats bs
            where bs.trip_id = t.id and bs.travel_date = d::date and bs.active) as sold
        from generate_series(v_today, v_today + 6, interval '1 day') d
        cross join public.trips t
        join public.buses b on b.id = t.bus_id
        where t.active and b.operator_id = v_op
      ) s
    ), 0),
    'upcoming', coalesce((
      select jsonb_agg(x order by x ->> 'date', x ->> 'departure_time') from (
        select jsonb_build_object(
          'trip_id', t.id,
          'date', d::date,
          'departure_time', t.departure_time,
          'route', fc.name || ' → ' || tc.name,
          'bus_name', b.name,
          'total_seats', b.total_seats,
          'sold', (select count(*)::int from public.booking_seats bs
                    where bs.trip_id = t.id and bs.travel_date = d::date and bs.active)
        ) as x
        from generate_series(v_today, v_today + 6, interval '1 day') d
        join public.trips t on t.active
        join public.buses b on b.id = t.bus_id and b.operator_id = v_op
        join public.cities fc on fc.id = t.from_city_id
        join public.cities tc on tc.id = t.to_city_id
        order by d, t.departure_time
        limit 20
      ) s
    ), '[]'::jsonb)
  );
end;
$$;

/** The company's fleet. */
create or replace function public.operator_buses()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id,
    'name', b.name,
    'bus_type', b.bus_type,
    'total_seats', b.total_seats,
    'amenities', b.amenities,
    'template', b.layout ->> 'template',
    'trip_count', (select count(*)::int from public.trips t where t.bus_id = b.id)
  ) order by b.name), '[]'::jsonb)
  from public.buses b
  where b.operator_id = public.current_operator_id();
$$;

/**
 * Add or edit a coach. The layout is generated from a template so a client can
 * never describe a coach that does not exist.
 */
create or replace function public.operator_upsert_bus(
  p_bus_id     int,
  p_name       text,
  p_bus_type   public.bus_type,
  p_template   text,
  p_rows       int,
  p_ladies_rows int default 0,
  p_amenities  text[] default '{}'
)
returns public.buses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_op     int := public.current_operator_id();
  v_layout jsonb;
  v_bus    public.buses;
  v_status public.operator_status;
begin
  if v_op is null then
    raise exception 'NO_OPERATOR';
  end if;
  select status into v_status from public.operators where id = v_op;
  if v_status = 'SUSPENDED' then
    raise exception 'OPERATOR_SUSPENDED';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'BUS_NAME_REQUIRED';
  end if;

  v_layout := public.generate_layout(p_template, p_rows, p_ladies_rows);

  if p_bus_id is null then
    insert into public.buses (operator_id, name, bus_type, layout, total_seats, amenities)
    values (v_op, trim(p_name), p_bus_type, v_layout, public.layout_seat_count(v_layout), coalesce(p_amenities, '{}'))
    returning * into v_bus;
  else
    update public.buses set
      name = trim(p_name), bus_type = p_bus_type, layout = v_layout,
      total_seats = public.layout_seat_count(v_layout), amenities = coalesce(p_amenities, '{}')
    where id = p_bus_id and operator_id = v_op
    returning * into v_bus;
    if not found then
      raise exception 'BUS_NOT_FOUND';
    end if;
  end if;

  perform public.log_audit('bus.upsert', 'bus', v_bus.id::text,
    jsonb_build_object('operator_id', v_op, 'name', v_bus.name, 'seats', v_bus.total_seats));
  return v_bus;
end;
$$;

create or replace function public.operator_delete_bus(p_bus_id int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_op int := public.current_operator_id();
begin
  if v_op is null then
    raise exception 'NO_OPERATOR';
  end if;
  -- Refuse while the coach still carries a published route: withdrawing a
  -- coach out from under a sold ticket is how a passenger gets stranded.
  if exists (select 1 from public.trips where bus_id = p_bus_id) then
    raise exception 'BUS_HAS_TRIPS';
  end if;
  delete from public.buses where id = p_bus_id and operator_id = v_op;
  if not found then
    raise exception 'BUS_NOT_FOUND';
  end if;
  perform public.log_audit('bus.delete', 'bus', p_bus_id::text, jsonb_build_object('operator_id', v_op));
end;
$$;

/** The company's published routes. */
create or replace function public.operator_trips()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'bus_id', t.bus_id,
    'bus_name', b.name,
    'from_city_id', t.from_city_id,
    'to_city_id', t.to_city_id,
    'from_city', fc.name,
    'to_city', tc.name,
    'from_country', fc.country_code,
    'to_country', tc.country_code,
    'departure_time', t.departure_time,
    'duration_minutes', t.duration_minutes,
    'base_fare', t.base_fare,
    'currency', t.currency,
    'sleeper_multiplier', t.sleeper_multiplier,
    'active', t.active,
    'is_cross_border', fc.country_code is distinct from tc.country_code,
    'sold_next_7d', (
      select count(*)::int from public.booking_seats bs
      where bs.trip_id = t.id and bs.active
        and bs.travel_date between current_date and current_date + 6
    )
  ) order by fc.name, t.departure_time), '[]'::jsonb)
  from public.trips t
  join public.buses b   on b.id = t.bus_id
  join public.cities fc on fc.id = t.from_city_id
  join public.cities tc on tc.id = t.to_city_id
  where b.operator_id = public.current_operator_id();
$$;

/**
 * Publish or edit a route. Boarding and dropping points are created alongside
 * it: a route with no pick-up point cannot be sold, so the two are one action.
 * `p_points` = { "boarding": [{name, address, offset_minutes}], "dropping": [...] }
 */
create or replace function public.operator_upsert_trip(
  p_trip_id          int,
  p_bus_id           int,
  p_from_city_id     int,
  p_to_city_id       int,
  p_departure_time   time,
  p_duration_minutes int,
  p_base_fare        numeric,
  p_points           jsonb default '{}'::jsonb,
  p_sleeper_multiplier numeric default 1.35,
  p_arrival_window_minutes int default 45,
  p_active           boolean default true
)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_op       int := public.current_operator_id();
  v_status   public.operator_status;
  v_trip     public.trips;
  v_currency char(3);
  v_point    jsonb;
begin
  if v_op is null then
    raise exception 'NO_OPERATOR';
  end if;
  select status into v_status from public.operators where id = v_op;
  -- A company still being vetted may draft routes but not sell them.
  if v_status <> 'APPROVED' and p_active then
    raise exception 'OPERATOR_NOT_APPROVED';
  end if;
  if not exists (select 1 from public.buses where id = p_bus_id and operator_id = v_op) then
    raise exception 'BUS_NOT_FOUND';
  end if;
  if p_from_city_id = p_to_city_id then
    raise exception 'SAME_CITY';
  end if;
  if p_duration_minutes < 15 or p_duration_minutes > 3600 then
    raise exception 'INVALID_DURATION';
  end if;
  if p_base_fare <= 0 then
    raise exception 'INVALID_FARE';
  end if;

  -- The route is priced in the currency of the country it departs from.
  select c.currency into v_currency
  from public.cities ci join public.countries c on c.code = ci.country_code
  where ci.id = p_from_city_id;
  if v_currency is null then
    raise exception 'UNKNOWN_CITY';
  end if;

  if p_trip_id is null then
    insert into public.trips (
      bus_id, from_city_id, to_city_id, departure_time, duration_minutes,
      base_fare, sleeper_multiplier, currency, arrival_window_minutes, active
    ) values (
      p_bus_id, p_from_city_id, p_to_city_id, p_departure_time, p_duration_minutes,
      public.round_money(p_base_fare, v_currency), p_sleeper_multiplier, v_currency,
      p_arrival_window_minutes, p_active
    ) returning * into v_trip;
  else
    update public.trips set
      bus_id = p_bus_id, from_city_id = p_from_city_id, to_city_id = p_to_city_id,
      departure_time = p_departure_time, duration_minutes = p_duration_minutes,
      base_fare = public.round_money(p_base_fare, v_currency),
      sleeper_multiplier = p_sleeper_multiplier, currency = v_currency,
      arrival_window_minutes = p_arrival_window_minutes, active = p_active
    where id = p_trip_id
      and bus_id in (select id from public.buses where operator_id = v_op)
    returning * into v_trip;
    if not found then
      raise exception 'TRIP_NOT_FOUND';
    end if;
  end if;

  if p_points ? 'boarding' then
    delete from public.boarding_points where trip_id = v_trip.id;
    for v_point in select * from jsonb_array_elements(p_points -> 'boarding') loop
      insert into public.boarding_points (trip_id, name, address, offset_minutes)
      values (v_trip.id, v_point ->> 'name', coalesce(v_point ->> 'address', ''),
              coalesce((v_point ->> 'offset_minutes')::int, 0));
    end loop;
  end if;

  if p_points ? 'dropping' then
    delete from public.dropping_points where trip_id = v_trip.id;
    for v_point in select * from jsonb_array_elements(p_points -> 'dropping') loop
      insert into public.dropping_points (trip_id, name, address, offset_minutes)
      values (v_trip.id, v_point ->> 'name', coalesce(v_point ->> 'address', ''),
              coalesce((v_point ->> 'offset_minutes')::int, p_duration_minutes));
    end loop;
  end if;

  if p_points ? 'rest' then
    delete from public.rest_stops where trip_id = v_trip.id;
    for v_point in select * from jsonb_array_elements(p_points -> 'rest') loop
      insert into public.rest_stops (trip_id, name, kind, offset_minutes, duration_minutes)
      values (v_trip.id, v_point ->> 'name', coalesce(v_point ->> 'kind', 'MEAL'),
              coalesce((v_point ->> 'offset_minutes')::int, 0),
              coalesce((v_point ->> 'duration_minutes')::int, 20));
    end loop;
  end if;

  -- A route with no pick-up point cannot be sold; refuse to publish one.
  if v_trip.active and not exists (select 1 from public.boarding_points where trip_id = v_trip.id) then
    raise exception 'BOARDING_POINT_REQUIRED';
  end if;
  if v_trip.active and not exists (select 1 from public.dropping_points where trip_id = v_trip.id) then
    raise exception 'DROPPING_POINT_REQUIRED';
  end if;

  perform public.log_audit('trip.upsert', 'trip', v_trip.id::text,
    jsonb_build_object('operator_id', v_op, 'active', v_trip.active, 'fare', v_trip.base_fare));
  return v_trip;
end;
$$;

create or replace function public.operator_set_trip_active(p_trip_id int, p_active boolean)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_op   int := public.current_operator_id();
  v_trip public.trips;
begin
  if v_op is null then
    raise exception 'NO_OPERATOR';
  end if;
  if p_active and (select status from public.operators where id = v_op) <> 'APPROVED' then
    raise exception 'OPERATOR_NOT_APPROVED';
  end if;

  update public.trips set active = p_active
   where id = p_trip_id and bus_id in (select id from public.buses where operator_id = v_op)
   returning * into v_trip;
  if not found then
    raise exception 'TRIP_NOT_FOUND';
  end if;

  perform public.log_audit('trip.set_active', 'trip', p_trip_id::text,
    jsonb_build_object('operator_id', v_op, 'active', p_active));
  return v_trip;
end;
$$;

/**
 * The passenger manifest for one departure: who is on the coach, in which
 * seat, with which identity document. This is the document ECOWAS requires on
 * a cross-border run, and the list the clerk works from at the gate.
 */
create or replace function public.operator_manifest(p_trip_id int, p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_op int := public.current_operator_id();
begin
  if not exists (
    select 1 from public.trips t join public.buses b on b.id = t.bus_id
    where t.id = p_trip_id and (b.operator_id = v_op or public.is_admin())
  ) then
    raise exception 'FORBIDDEN';
  end if;

  return (
    select jsonb_build_object(
      'trip_id', t.id,
      'date', p_date,
      'departure_time', t.departure_time,
      'departs_at', public.journey_departure(t.id, p_date),
      'route', fc.name || ' → ' || tc.name,
      'bus_name', b.name,
      'total_seats', b.total_seats,
      'is_cross_border', fc.country_code is distinct from tc.country_code,
      'currency', t.currency,
      'passengers', coalesce((
        select jsonb_agg(jsonb_build_object(
          'booking_seat_id', bs.id,
          'pnr', bk.pnr,
          'seat_id', bs.seat_id,
          'name', bs.passenger_name,
          'age', bs.age,
          'gender', bs.gender,
          'fare', bs.fare,
          'id_document_type', bs.id_document_type,
          'id_document_number', bs.id_document_number,
          'contact_phone', bk.contact_phone,
          'boarded_at', bs.boarded_at,
          'channel', bk.channel,
          'boarding_point', bp.name
        ) order by bs.seat_id)
        from public.booking_seats bs
        join public.bookings bk on bk.id = bs.booking_id
        left join public.boarding_points bp on bp.id = bk.boarding_point_id
        where bs.trip_id = t.id and bs.travel_date = p_date and bs.active
      ), '[]'::jsonb)
    )
    from public.trips t
    join public.buses b   on b.id = t.bus_id
    join public.cities fc on fc.id = t.from_city_id
    join public.cities tc on tc.id = t.to_city_id
    where t.id = p_trip_id
  );
end;
$$;

/** Mark a traveller as boarded (or undo it) at the gate. */
create or replace function public.operator_check_in(p_booking_seat_id int, p_boarded boolean default true)
returns public.booking_seats
language plpgsql
security definer
set search_path = public
as $$
declare
  v_op   int := public.current_operator_id();
  v_seat public.booking_seats;
begin
  update public.booking_seats bs
     set boarded_at = case when p_boarded then now() else null end,
         boarded_by = case when p_boarded then auth.uid() else null end
   where bs.id = p_booking_seat_id
     and bs.active
     and exists (
       select 1 from public.trips t join public.buses b on b.id = t.bus_id
       where t.id = bs.trip_id and (b.operator_id = v_op or public.is_admin())
     )
   returning * into v_seat;

  if not found then
    raise exception 'FORBIDDEN';
  end if;
  return v_seat;
end;
$$;

-- =====================================================================
-- ADMIN
-- =====================================================================

/** Network-wide headline numbers. */
create or replace function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return jsonb_build_object(
    'bookings_today', (select count(*)::int from public.bookings
                        where created_at >= date_trunc('day', now())),
    'bookings_30d',   (select count(*)::int from public.bookings
                        where created_at >= now() - interval '30 days'),
    'operators_active',  (select count(*)::int from public.operators where status = 'APPROVED'),
    'operators_pending', (select count(*)::int from public.operators where status = 'PENDING'),
    'operators_suspended', (select count(*)::int from public.operators where status = 'SUSPENDED'),
    'passengers', (select count(*)::int from public.profiles where role = 'PASSENGER'),
    'cities', (select count(*)::int from public.cities where active),
    'countries_live', (select count(distinct ci.country_code)::int
                        from public.trips t join public.cities ci on ci.id = t.from_city_id
                        where t.active),
    -- Money is reported per currency: adding XOF to MAD would be meaningless.
    'gmv_30d', coalesce((
      select jsonb_agg(jsonb_build_object('currency', currency, 'gmv', gmv, 'commission', commission))
      from (
        select currency, sum(total_fare) as gmv, sum(commission_amount) as commission
        from public.bookings
        where status = 'CONFIRMED' and created_at >= now() - interval '30 days'
        group by currency order by sum(total_fare) desc
      ) s
    ), '[]'::jsonb),
    'top_routes', coalesce((
      select jsonb_agg(jsonb_build_object('route', route, 'bookings', n))
      from (
        select fc.name || ' → ' || tc.name as route, count(*)::int as n
        from public.bookings bk
        join public.trips t   on t.id = bk.trip_id
        join public.cities fc on fc.id = t.from_city_id
        join public.cities tc on tc.id = t.to_city_id
        where bk.created_at >= now() - interval '30 days'
        group by 1 order by 2 desc limit 5
      ) s
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_list_operators(
  p_status public.operator_status default null,
  p_query  text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id,
      'name', o.name,
      'legal_name', o.legal_name,
      'status', o.status,
      'country_code', o.country_code,
      'registration_number', o.registration_number,
      'tax_id', o.tax_id,
      'transport_licence', o.transport_licence,
      'contact_name', o.contact_name,
      'contact_phone', o.contact_phone,
      'contact_email', o.contact_email,
      'payout_wallet', o.payout_wallet,
      'payout_number', o.payout_number,
      'commission_rate', o.commission_rate,
      'rating', o.rating,
      'review_note', o.review_note,
      'reviewed_at', o.reviewed_at,
      'created_at', o.created_at,
      'owner_email', p.email,
      'bus_count', (select count(*)::int from public.buses b where b.operator_id = o.id),
      'trip_count', (select count(*)::int from public.trips t
                      join public.buses b on b.id = t.bus_id where b.operator_id = o.id),
      'bookings_30d', (select count(*)::int from public.bookings bk
                        where bk.operator_id = o.id and bk.created_at >= now() - interval '30 days')
    ) order by
        -- Applications waiting on a human come first.
        case o.status when 'PENDING' then 0 when 'APPROVED' then 1 else 2 end,
        o.created_at desc)
    from public.operators o
    left join public.profiles p on p.id = o.owner_id
    where (p_status is null or o.status = p_status)
      and (p_query is null or p_query = '' or o.name ilike '%' || p_query || '%'
           or o.legal_name ilike '%' || p_query || '%' or p.email ilike '%' || p_query || '%')
  ), '[]'::jsonb);
end;
$$;

/**
 * Approve, reject, suspend or reinstate a company.
 *
 * Suspension pulls every route out of sale in the same transaction, so a
 * suspended company cannot take another franc while the decision propagates.
 */
create or replace function public.admin_review_operator(
  p_operator_id int,
  p_decision    text,
  p_note        text default null
)
returns public.operators
language plpgsql
security definer
set search_path = public
as $$
declare
  v_operator public.operators;
  v_status   public.operator_status;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  v_status := case upper(p_decision)
    when 'APPROVE'   then 'APPROVED'
    when 'REJECT'    then 'REJECTED'
    when 'SUSPEND'   then 'SUSPENDED'
    when 'REINSTATE' then 'APPROVED'
    else null
  end::public.operator_status;

  if v_status is null then
    raise exception 'UNKNOWN_DECISION: %', p_decision;
  end if;
  if v_status in ('REJECTED', 'SUSPENDED') and coalesce(trim(p_note), '') = '' then
    raise exception 'REASON_REQUIRED';
  end if;

  update public.operators
     set status = v_status, reviewed_at = now(), reviewed_by = auth.uid(), review_note = p_note
   where id = p_operator_id
   returning * into v_operator;
  if not found then
    raise exception 'OPERATOR_NOT_FOUND';
  end if;

  if v_status in ('REJECTED', 'SUSPENDED') then
    update public.trips set active = false
     where bus_id in (select id from public.buses where operator_id = p_operator_id);
  end if;

  perform public.log_audit('operator.' || lower(p_decision), 'operator', p_operator_id::text,
    jsonb_build_object('status', v_status, 'note', p_note, 'name', v_operator.name));
  return v_operator;
end;
$$;

create or replace function public.admin_set_commission(p_operator_id int, p_rate numeric)
returns public.operators
language plpgsql
security definer
set search_path = public
as $$
declare
  v_operator public.operators;
  v_old numeric;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_rate < 0 or p_rate > 50 then
    raise exception 'INVALID_RATE';
  end if;

  select commission_rate into v_old from public.operators where id = p_operator_id;
  update public.operators set commission_rate = p_rate where id = p_operator_id
    returning * into v_operator;
  if not found then
    raise exception 'OPERATOR_NOT_FOUND';
  end if;

  perform public.log_audit('operator.commission', 'operator', p_operator_id::text,
    jsonb_build_object('from', v_old, 'to', p_rate));
  return v_operator;
end;
$$;

create or replace function public.admin_list_users(p_query text default null, p_role public.user_role default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'full_name', p.full_name,
      'email', p.email,
      'phone', p.phone,
      'role', p.role,
      'country_code', p.country_code,
      'is_active', p.is_active,
      'created_at', p.created_at,
      'bookings', (select count(*)::int from public.bookings b where b.user_id = p.id),
      'operator_name', (select o.name from public.operators o where o.owner_id = p.id limit 1)
    ) order by p.created_at desc)
    from (
      select * from public.profiles
      where (p_role is null or role = p_role)
        and (p_query is null or p_query = ''
             or full_name ilike '%' || p_query || '%'
             or email ilike '%' || p_query || '%'
             or phone ilike '%' || p_query || '%')
      order by created_at desc
      limit 200
    ) p
  ), '[]'::jsonb);
end;
$$;

/**
 * Change someone's role.
 *
 * Two guards that matter: an admin cannot demote themselves (which would lock
 * the last administrator out of the console), and promoting to OPERATOR
 * without a company is refused because it would produce an account with a
 * back-office role and nothing behind it.
 */
create or replace function public.admin_set_user_role(p_user_id uuid, p_role public.user_role)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_old public.user_role;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'CANNOT_CHANGE_OWN_ROLE';
  end if;

  select role into v_old from public.profiles where id = p_user_id;
  if v_old is null then
    raise exception 'USER_NOT_FOUND';
  end if;
  if p_role = 'OPERATOR' and not exists (select 1 from public.operators where owner_id = p_user_id) then
    raise exception 'NO_OPERATOR_FOR_USER';
  end if;

  update public.profiles set role = p_role where id = p_user_id returning * into v_profile;

  perform public.log_audit('user.role', 'profile', p_user_id::text,
    jsonb_build_object('from', v_old, 'to', p_role, 'email', v_profile.email));
  return v_profile;
end;
$$;

create or replace function public.admin_audit(p_limit int default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'action', a.action, 'entity_type', a.entity_type, 'entity_id', a.entity_id,
      'metadata', a.metadata, 'created_at', a.created_at,
      'actor', coalesce(a.actor_email, 'système')
    ) order by a.created_at desc)
    from (select * from public.audit_log order by created_at desc limit least(greatest(p_limit, 1), 500)) a
  ), '[]'::jsonb);
end;
$$;
