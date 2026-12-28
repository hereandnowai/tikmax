-- =====================================================================
-- tikmax — marketplace features: operator and admin RPCs, and grants
--
-- Same rules as the first back-office migration: SECURITY DEFINER, authority
-- checked on the first line, an operator can only ever reach its own rows,
-- and nothing takes an operator id from the client for authorisation.
-- =====================================================================

-- =====================================================================
-- shared helpers for reports
-- =====================================================================

/** Refuse a reversed or runaway date range before it becomes a slow query. */
create or replace function public.check_report_range(p_from date, p_to date)
returns void
language plpgsql
immutable
as $$
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception 'INVALID_RANGE';
  end if;
end;
$$;

-- =====================================================================
-- OPERATOR
-- =====================================================================

/** The caller's company. Now also carries its policy and review count. */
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
    'review_count', o.review_count,
    'refund_tiers', o.refund_tiers,
    'effective_refund_tiers', public.operator_refund_tiers(o.id),
    'currency', (select c.currency from public.countries c where c.code = o.country_code),
    'review_note', o.review_note,
    'reviewed_at', o.reviewed_at,
    'bus_count', (select count(*)::int from public.buses b where b.operator_id = o.id),
    'trip_count', (select count(*)::int from public.trips t
                     join public.buses b on b.id = t.bus_id where b.operator_id = o.id),
    'crew_count', (select count(*)::int from public.crew_members m where m.operator_id = o.id and m.active),
    'member_role', coalesce((select m.member_role::text from public.operator_members m
                              where m.operator_id = o.id and m.user_id = auth.uid()), 'OWNER')
  )
  from public.operators o
  where o.id = public.current_operator_id();
$$;

/**
 * Set the company's cancellation policy. Null goes back to the platform
 * default. Applies to tickets sold from now on; tickets already sold keep the
 * policy they were sold under.
 */
create or replace function public.operator_set_refund_policy(p_tiers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_op    int := public.current_operator_id();
  v_tiers jsonb;
begin
  if v_op is null then
    raise exception 'NO_OPERATOR';
  end if;
  if (select status from public.operators where id = v_op) = 'SUSPENDED' then
    raise exception 'OPERATOR_SUSPENDED';
  end if;

  v_tiers := case when p_tiers is null or p_tiers = 'null'::jsonb then null
                  else public.validate_refund_tiers(p_tiers) end;
  update public.operators set refund_tiers = v_tiers where id = v_op;

  perform public.log_audit('operator.refund_policy', 'operator', v_op::text,
    jsonb_build_object('tiers', v_tiers));
  return public.operator_refund_tiers(v_op);
end;
$$;

-- ---------------------------------------------------------------------
-- crew
-- ---------------------------------------------------------------------

create or replace function public.operator_crew()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'full_name', m.full_name,
    'phone', m.phone,
    'role', m.role,
    'licence_number', m.licence_number,
    'licence_expires_on', m.licence_expires_on,
    'active', m.active,
    'next_departure', (
      select jsonb_build_object('trip_id', dc.trip_id, 'date', dc.travel_date,
                                'departure_time', t.departure_time,
                                'route', fc.name || ' → ' || tc.name)
      from public.departure_crew dc
      join public.trips t   on t.id = dc.trip_id
      join public.cities fc on fc.id = t.from_city_id
      join public.cities tc on tc.id = t.to_city_id
      where dc.crew_id = m.id and dc.travel_date >= current_date
      order by dc.travel_date, t.departure_time
      limit 1)
  ) order by m.active desc, m.role, m.full_name), '[]'::jsonb)
  from public.crew_members m
  where m.operator_id = public.current_operator_id();
$$;

/**
 * Add or edit a crew member. Drivers must have a licence number and expiry:
 * a coach cannot be put in the hands of someone whose permit nobody checked.
 */
create or replace function public.operator_upsert_crew(
  p_crew_id            int,
  p_full_name          text,
  p_phone              text,
  p_role               public.crew_role,
  p_licence_number     text default null,
  p_licence_expires_on date default null,
  p_active             boolean default true
)
returns public.crew_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_op   int := public.current_operator_id();
  v_crew public.crew_members;
begin
  if v_op is null then
    raise exception 'NO_OPERATOR';
  end if;
  if length(trim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'CREW_NAME_REQUIRED';
  end if;
  if p_role in ('DRIVER', 'CO_DRIVER')
     and (coalesce(trim(p_licence_number), '') = '' or p_licence_expires_on is null) then
    raise exception 'LICENCE_REQUIRED';
  end if;

  if p_crew_id is null then
    insert into public.crew_members (operator_id, full_name, phone, role, licence_number, licence_expires_on, active)
    values (v_op, trim(p_full_name), nullif(trim(coalesce(p_phone, '')), ''), p_role,
            nullif(trim(coalesce(p_licence_number, '')), ''), p_licence_expires_on, coalesce(p_active, true))
    returning * into v_crew;
  else
    update public.crew_members set
      full_name = trim(p_full_name),
      phone = nullif(trim(coalesce(p_phone, '')), ''),
      role = p_role,
      licence_number = nullif(trim(coalesce(p_licence_number, '')), ''),
      licence_expires_on = p_licence_expires_on,
      active = coalesce(p_active, true)
    where id = p_crew_id and operator_id = v_op
    returning * into v_crew;
    if not found then
      raise exception 'CREW_NOT_FOUND';
    end if;
  end if;

  perform public.log_audit('crew.upsert', 'crew', v_crew.id::text,
    jsonb_build_object('operator_id', v_op, 'name', v_crew.full_name, 'role', v_crew.role, 'active', v_crew.active));
  return v_crew;
end;
$$;

/**
 * Put a crew on one departure, replacing whoever was there.
 *
 * Refuses a driver whose licence has lapsed by the travel date, and anyone
 * already on another coach whose journey overlaps this one: one person
 * cannot drive Abidjan–Bouaké and Abidjan–San-Pédro at the same time.
 */
create or replace function public.operator_assign_crew(p_trip_id int, p_date date, p_crew_ids int[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_op     int := public.current_operator_id();
  v_trip   public.trips%rowtype;
  v_start  timestamptz;
  v_end    timestamptz;
  v_id     int;
  v_member public.crew_members;
begin
  if v_op is null then
    raise exception 'NO_OPERATOR';
  end if;
  select t.* into v_trip from public.trips t join public.buses b on b.id = t.bus_id
   where t.id = p_trip_id and b.operator_id = v_op;
  if not found then
    raise exception 'TRIP_NOT_FOUND';
  end if;
  if p_date is null or p_date < current_date - 1 then
    raise exception 'INVALID_DATE';
  end if;

  v_start := public.journey_departure(p_trip_id, p_date);
  v_end := v_start + make_interval(mins => v_trip.duration_minutes + v_trip.arrival_window_minutes);

  foreach v_id in array coalesce(p_crew_ids, '{}') loop
    select * into v_member from public.crew_members where id = v_id and operator_id = v_op and active;
    if not found then
      raise exception 'CREW_NOT_FOUND';
    end if;
    if v_member.role in ('DRIVER', 'CO_DRIVER')
       and (v_member.licence_expires_on is null or v_member.licence_expires_on < p_date) then
      raise exception 'LICENCE_EXPIRED: %', v_member.full_name;
    end if;
    if exists (
      select 1
      from public.departure_crew dc
      join public.trips t2 on t2.id = dc.trip_id
      where dc.crew_id = v_id
        and not (dc.trip_id = p_trip_id and dc.travel_date = p_date)
        and dc.travel_date between p_date - 3 and p_date + 3
        and tstzrange(public.journey_departure(t2.id, dc.travel_date),
                      public.journey_departure(t2.id, dc.travel_date)
                        + make_interval(mins => t2.duration_minutes + t2.arrival_window_minutes))
            && tstzrange(v_start, v_end)
    ) then
      raise exception 'CREW_DOUBLE_BOOKED: %', v_member.full_name;
    end if;
  end loop;

  delete from public.departure_crew where trip_id = p_trip_id and travel_date = p_date;
  insert into public.departure_crew (trip_id, travel_date, crew_id, assigned_by)
  select distinct p_trip_id, p_date, x, auth.uid() from unnest(coalesce(p_crew_ids, '{}')) x;

  perform public.log_audit('crew.assign', 'trip', p_trip_id::text,
    jsonb_build_object('operator_id', v_op, 'date', p_date, 'crew', p_crew_ids));

  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'full_name', m.full_name, 'role', m.role, 'phone', m.phone)
                     order by m.role, m.full_name)
    from public.departure_crew dc join public.crew_members m on m.id = dc.crew_id
    where dc.trip_id = p_trip_id and dc.travel_date = p_date), '[]'::jsonb);
end;
$$;

/** The manifest, now naming the crew on board. */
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
      'crew', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'full_name', m.full_name, 'role', m.role,
                                            'phone', m.phone, 'licence_number', m.licence_number)
                         order by m.role, m.full_name)
        from public.departure_crew dc join public.crew_members m on m.id = dc.crew_id
        where dc.trip_id = t.id and dc.travel_date = p_date), '[]'::jsonb),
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

-- ---------------------------------------------------------------------
-- promo codes: one set of functions for both back offices
--
-- An administrator manages every code and may create tikmax-funded ones
-- (operator_id null). An operator manages only its own, always in its own
-- currency, and only once approved.
-- ---------------------------------------------------------------------
create or replace function public.upsert_offer(p_offer jsonb)
returns public.offers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin    boolean := public.is_admin();
  v_id       int;
  v_op       int;
  v_currency char(3);
  v_existing public.offers;
  v_offer    public.offers;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  begin
    v_id := nullif(p_offer ->> 'id', '')::int;
  exception when invalid_text_representation then
    raise exception 'INVALID_OFFER';
  end;

  if v_id is not null then
    select * into v_existing from public.offers where id = v_id for update;
    if not found then
      raise exception 'OFFER_NOT_FOUND';
    end if;
    if not v_admin and v_existing.operator_id is distinct from public.current_operator_id() then
      raise exception 'FORBIDDEN';
    end if;
    -- Who pays for a code, and in what money, is fixed once it exists.
    v_op := v_existing.operator_id;
    v_currency := v_existing.currency;
  elsif v_admin then
    v_op := nullif(p_offer ->> 'operator_id', '')::int;
    if v_op is null then
      v_currency := upper(nullif(p_offer ->> 'currency', ''));
    else
      select c.currency into v_currency
      from public.operators o join public.countries c on c.code = o.country_code where o.id = v_op;
    end if;
  else
    v_op := public.current_operator_id();
    if v_op is null then
      raise exception 'NO_OPERATOR';
    end if;
    if (select status from public.operators where id = v_op) <> 'APPROVED' then
      raise exception 'OPERATOR_NOT_APPROVED';
    end if;
    select c.currency into v_currency
    from public.operators o join public.countries c on c.code = o.country_code where o.id = v_op;
  end if;

  if v_currency is null or not exists (select 1 from public.countries where currency = v_currency) then
    raise exception 'INVALID_CURRENCY';
  end if;

  begin
    if v_id is null then
      insert into public.offers (
        code, operator_id, currency, title, description, discount_type, discount_value,
        max_discount, min_fare, starts_at, ends_at, usage_limit, per_user_limit, active, created_by
      ) values (
        upper(trim(p_offer ->> 'code')), v_op, v_currency,
        trim(p_offer ->> 'title'), nullif(trim(coalesce(p_offer ->> 'description', '')), ''),
        (p_offer ->> 'discount_type')::public.discount_type,
        case when p_offer ->> 'discount_type' = 'FLAT'
             then public.round_money((p_offer ->> 'discount_value')::numeric, v_currency)
             else (p_offer ->> 'discount_value')::numeric end,
        public.round_money(nullif(p_offer ->> 'max_discount', '')::numeric, v_currency),
        public.round_money(coalesce(nullif(p_offer ->> 'min_fare', '')::numeric, 0), v_currency),
        coalesce(nullif(p_offer ->> 'starts_at', '')::timestamptz, now()),
        nullif(p_offer ->> 'ends_at', '')::timestamptz,
        nullif(p_offer ->> 'usage_limit', '')::int,
        coalesce(nullif(p_offer ->> 'per_user_limit', '')::int, 1),
        coalesce((p_offer ->> 'active')::boolean, true),
        auth.uid()
      ) returning * into v_offer;
    else
      update public.offers set
        code = upper(trim(p_offer ->> 'code')),
        title = trim(p_offer ->> 'title'),
        description = nullif(trim(coalesce(p_offer ->> 'description', '')), ''),
        discount_type = (p_offer ->> 'discount_type')::public.discount_type,
        discount_value = case when p_offer ->> 'discount_type' = 'FLAT'
                              then public.round_money((p_offer ->> 'discount_value')::numeric, v_currency)
                              else (p_offer ->> 'discount_value')::numeric end,
        max_discount = public.round_money(nullif(p_offer ->> 'max_discount', '')::numeric, v_currency),
        min_fare = public.round_money(coalesce(nullif(p_offer ->> 'min_fare', '')::numeric, 0), v_currency),
        starts_at = coalesce(nullif(p_offer ->> 'starts_at', '')::timestamptz, starts_at),
        ends_at = nullif(p_offer ->> 'ends_at', '')::timestamptz,
        usage_limit = nullif(p_offer ->> 'usage_limit', '')::int,
        per_user_limit = coalesce(nullif(p_offer ->> 'per_user_limit', '')::int, 1),
        active = coalesce((p_offer ->> 'active')::boolean, active)
      where id = v_id
      returning * into v_offer;
    end if;
  exception
    when unique_violation then
      raise exception 'OFFER_CODE_TAKEN';
    when check_violation or not_null_violation or invalid_text_representation
         or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
      raise exception 'INVALID_OFFER';
  end;

  perform public.log_audit('offer.upsert', 'offer', v_offer.id::text,
    jsonb_build_object('code', v_offer.code, 'operator_id', v_offer.operator_id,
                       'type', v_offer.discount_type, 'value', v_offer.discount_value, 'active', v_offer.active));
  return v_offer;
end;
$$;

create or replace function public.set_offer_active(p_offer_id int, p_active boolean)
returns public.offers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer public.offers;
begin
  update public.offers set active = p_active
   where id = p_offer_id
     and (public.is_admin() or (operator_id is not null and operator_id = public.current_operator_id()))
   returning * into v_offer;
  if not found then
    raise exception 'OFFER_NOT_FOUND';
  end if;
  perform public.log_audit('offer.set_active', 'offer', p_offer_id::text,
    jsonb_build_object('code', v_offer.code, 'active', p_active));
  return v_offer;
end;
$$;

/** Codes the caller may manage, with how much each has been used. */
create or replace function public.managed_offers()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_admin boolean := public.is_admin();
  v_op    int := public.current_operator_id();
begin
  if not v_admin and v_op is null then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id,
      'code', o.code,
      'operator_id', o.operator_id,
      'operator_name', op.name,
      'currency', o.currency,
      'title', o.title,
      'description', o.description,
      'discount_type', o.discount_type,
      'discount_value', o.discount_value,
      'max_discount', o.max_discount,
      'min_fare', o.min_fare,
      'starts_at', o.starts_at,
      'ends_at', o.ends_at,
      'usage_limit', o.usage_limit,
      'per_user_limit', o.per_user_limit,
      'active', o.active,
      'redemptions', (select count(*)::int from public.offer_redemptions r where r.offer_id = o.id),
      'discount_total', coalesce((select sum(r.discount) from public.offer_redemptions r where r.offer_id = o.id), 0)
    ) order by o.active desc, o.created_at desc)
    from public.offers o
    left join public.operators op on op.id = o.operator_id
    where v_admin or o.operator_id = v_op
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
-- reviews the company has received
-- ---------------------------------------------------------------------
create or replace function public.operator_reviews()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'rating', r.rating,
    'comment', r.comment,
    'status', r.status,
    'moderation_note', r.moderation_note,
    'created_at', r.created_at,
    'travel_date', bk.travel_date,
    'pnr', bk.pnr,
    'route', fc.name || ' → ' || tc.name,
    'author', coalesce(
      nullif(split_part(trim(p.full_name), ' ', 1), '')
        || coalesce(' ' || left(nullif(split_part(trim(p.full_name), ' ', 2), ''), 1) || '.', ''),
      '—')
  ) order by r.created_at desc), '[]'::jsonb)
  from public.reviews r
  join public.bookings bk on bk.id = r.booking_id
  join public.trips t     on t.id = r.trip_id
  join public.cities fc   on fc.id = t.from_city_id
  join public.cities tc   on tc.id = t.to_city_id
  left join public.profiles p on p.id = r.user_id
  where r.operator_id = public.current_operator_id();
$$;

-- ---------------------------------------------------------------------
-- operator reports
--
-- Every report returns { kind, columns, money, rows[, totals] }: the app
-- renders and exports any of them without knowing which one it has.
-- `money` names the columns to format in the row's `currency`.
-- ---------------------------------------------------------------------
create or replace function public.operator_report(p_kind text, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_op int := public.current_operator_id();
  v_tz text;
begin
  if v_op is null then
    raise exception 'NO_OPERATOR';
  end if;
  perform public.check_report_range(p_from, p_to);
  select coalesce(c.timezone, 'UTC') into v_tz
  from public.operators o left join public.countries c on c.code = o.country_code where o.id = v_op;

  if p_kind = 'bookings' then
    return jsonb_build_object(
      'kind', p_kind,
      'columns', jsonb_build_array('pnr', 'sold_on', 'travel_date', 'route', 'seats', 'status',
                                   'fare', 'discount', 'commission', 'channel', 'contact_phone'),
      'money', jsonb_build_array('fare', 'discount', 'commission'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'booking_id', bk.id,
          'pnr', bk.pnr,
          'sold_on', (bk.created_at at time zone v_tz)::date,
          'travel_date', bk.travel_date,
          'route', fc.name || ' → ' || tc.name,
          'seats', (select count(*)::int from public.booking_seats bs where bs.booking_id = bk.id),
          'status', bk.status,
          'fare', bk.base_fare,
          'discount', bk.operator_discount,
          'commission', bk.commission_amount,
          'channel', bk.channel,
          'contact_phone', bk.contact_phone,
          'currency', bk.currency
        ) order by bk.created_at desc)
        from public.bookings bk
        join public.trips t   on t.id = bk.trip_id
        join public.cities fc on fc.id = t.from_city_id
        join public.cities tc on tc.id = t.to_city_id
        where bk.operator_id = v_op
          and (bk.created_at at time zone v_tz)::date between p_from and p_to
      ), '[]'::jsonb));

  elsif p_kind = 'statement' then
    return jsonb_build_object(
      'kind', p_kind,
      'columns', jsonb_build_array('date', 'entry_type', 'pnr', 'amount', 'note'),
      'money', jsonb_build_array('amount', 'sales', 'commission', 'refunds', 'net', 'balance'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'date', (l.created_at at time zone v_tz)::date,
          'entry_type', l.entry_type,
          'pnr', bk.pnr,
          'booking_id', l.booking_id,
          'amount', l.amount,
          'note', l.note,
          'currency', l.currency
        ) order by l.created_at desc, l.id desc)
        from public.operator_ledger l
        left join public.bookings bk on bk.id = l.booking_id
        where l.operator_id = v_op
          and (l.created_at at time zone v_tz)::date between p_from and p_to
      ), '[]'::jsonb),
      'totals', coalesce((
        select jsonb_agg(jsonb_build_object(
          'currency', currency, 'sales', sales, 'commission', commission,
          'refunds', refunds, 'net', net, 'balance', balance))
        from (
          select x.currency,
                 coalesce(sum(x.amount) filter (where x.entry_type = 'SALE' and x.in_range), 0) as sales,
                 -coalesce(sum(x.amount) filter (where x.entry_type = 'COMMISSION' and x.in_range), 0) as commission,
                 -coalesce(sum(x.amount) filter (where x.entry_type = 'REFUND' and x.in_range), 0) as refunds,
                 coalesce(sum(x.amount) filter (where x.in_range), 0) as net,
                 sum(x.amount) as balance
          from (
            select l.currency, l.entry_type, l.amount,
                   (l.created_at at time zone v_tz)::date between p_from and p_to as in_range
            from public.operator_ledger l where l.operator_id = v_op
          ) x
          group by x.currency
        ) s
      ), '[]'::jsonb));

  elsif p_kind = 'occupancy' then
    return jsonb_build_object(
      'kind', p_kind,
      'columns', jsonb_build_array('route', 'departure_time', 'bus_name', 'days', 'offered', 'sold',
                                   'occupancy_pct', 'revenue'),
      'money', jsonb_build_array('revenue'),
      'rows', coalesce((
        select jsonb_agg(x order by (x ->> 'occupancy_pct')::numeric desc) from (
          select jsonb_build_object(
            'trip_id', t.id,
            'route', fc.name || ' → ' || tc.name,
            'departure_time', t.departure_time,
            'bus_name', b.name,
            'days', (p_to - p_from + 1),
            'offered', b.total_seats * (p_to - p_from + 1),
            'sold', s.sold,
            'occupancy_pct', round(100.0 * s.sold / nullif(b.total_seats * (p_to - p_from + 1), 0), 1),
            'revenue', s.revenue,
            'currency', t.currency
          ) as x
          from public.trips t
          join public.buses b   on b.id = t.bus_id
          join public.cities fc on fc.id = t.from_city_id
          join public.cities tc on tc.id = t.to_city_id
          cross join lateral (
            select count(*)::int as sold, coalesce(sum(bs.fare), 0) as revenue
            from public.booking_seats bs
            where bs.trip_id = t.id and bs.active and bs.travel_date between p_from and p_to
          ) s
          where b.operator_id = v_op and (t.active or s.sold > 0)
        ) q
      ), '[]'::jsonb));
  end if;

  raise exception 'UNKNOWN_REPORT: %', p_kind;
end;
$$;

-- =====================================================================
-- ADMIN
-- =====================================================================

/** Network headline numbers, now including work waiting on an admin. */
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
    'refunds_pending', (select count(*)::int from public.bookings where refund_status in ('PENDING', 'FAILED')),
    'payments_open', (select count(*)::int from public.payment_intents
                       where status in ('PENDING', 'PUSHED') and expires_at > now()),
    'reviews_30d', (select count(*)::int from public.reviews where created_at >= now() - interval '30 days'),
    'offers_live', (select count(*)::int from public.offers
                     where active and starts_at <= now() and (ends_at is null or ends_at > now())),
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

/** Approve, reject, suspend or reinstate — and now tell the company. */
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

  perform public.notify(v_operator.owner_id,
    case upper(p_decision)
      when 'APPROVE' then 'OPERATOR_APPROVED'
      when 'REJECT' then 'OPERATOR_REJECTED'
      when 'SUSPEND' then 'OPERATOR_SUSPENDED'
      else 'OPERATOR_REINSTATED'
    end,
    jsonb_build_object('name', v_operator.name, 'note', p_note));
  return v_operator;
end;
$$;

-- ---------------------------------------------------------------------
-- operations: bookings, payments, refunds, trips
-- ---------------------------------------------------------------------

/** Find a booking by PNR, phone, e-mail or traveller name. */
create or replace function public.admin_list_bookings(
  p_query  text default null,
  p_status text default null,
  p_limit  int default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(x order by x ->> 'created_at' desc) from (
      select jsonb_build_object(
        'id', bk.id,
        'pnr', bk.pnr,
        'status', bk.status,
        'travel_date', bk.travel_date,
        'departure_time', t.departure_time,
        'route', fc.name || ' → ' || tc.name,
        'operator_name', o.name,
        'seats', (select count(*)::int from public.booking_seats bs where bs.booking_id = bk.id),
        'total_fare', bk.total_fare,
        'discount_amount', bk.discount_amount,
        'currency', bk.currency,
        'contact_phone', bk.contact_phone,
        'contact_email', bk.contact_email,
        'user_email', p.email,
        'payment_wallet', bk.payment_wallet,
        'channel', bk.channel,
        'refund_status', bk.refund_status,
        'refund_amount', bk.refund_amount,
        'created_at', bk.created_at
      ) as x
      from public.bookings bk
      join public.trips t   on t.id = bk.trip_id
      join public.cities fc on fc.id = t.from_city_id
      join public.cities tc on tc.id = t.to_city_id
      left join public.operators o on o.id = bk.operator_id
      left join public.profiles p  on p.id = bk.user_id
      where (p_status is null or p_status = '' or bk.status::text = upper(p_status))
        and (v_q is null
             or bk.pnr ilike '%' || v_q || '%'
             or bk.contact_phone ilike '%' || v_q || '%'
             or bk.contact_email ilike '%' || v_q || '%'
             or p.email ilike '%' || v_q || '%'
             or exists (select 1 from public.booking_seats bs
                         where bs.booking_id = bk.id and bs.passenger_name ilike '%' || v_q || '%'))
      order by bk.created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 300)
    ) s
  ), '[]'::jsonb);
end;
$$;

/** Every attempt to collect money, including the ones that never landed. */
create or replace function public.admin_list_payments(
  p_status public.payment_status default null,
  p_limit  int default 100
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
    select jsonb_agg(x order by x ->> 'created_at' desc) from (
      select jsonb_build_object(
        'id', i.id,
        'status', i.status,
        'amount', i.amount,
        'discount_amount', i.discount_amount,
        'currency', i.currency,
        'wallet', i.wallet,
        'payer_phone', i.payer_phone,
        'seats', coalesce(array_length(i.seat_ids, 1), 0),
        'travel_date', i.travel_date,
        'route', fc.name || ' → ' || tc.name,
        'user_email', p.email,
        'failure_reason', i.failure_reason,
        'provider_ref', i.provider_ref,
        'booking_id', i.booking_id,
        'pnr', bk.pnr,
        'created_at', i.created_at,
        'expires_at', i.expires_at,
        'confirmed_at', i.confirmed_at
      ) as x
      from public.payment_intents i
      join public.trips t   on t.id = i.trip_id
      join public.cities fc on fc.id = t.from_city_id
      join public.cities tc on tc.id = t.to_city_id
      left join public.profiles p on p.id = i.user_id
      left join public.bookings bk on bk.id = i.booking_id
      where p_status is null or i.status = p_status
      order by i.created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 300)
    ) s
  ), '[]'::jsonb);
end;
$$;

/** Refunds owed. Null status lists every cancellation that owed money. */
create or replace function public.admin_list_refunds(p_status public.refund_status default null)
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
      'booking_id', bk.id,
      'pnr', bk.pnr,
      'cancelled_at', bk.cancelled_at,
      'travel_date', bk.travel_date,
      'refund_amount', bk.refund_amount,
      'refund_percent', bk.refund_percent,
      'currency', bk.currency,
      'refund_status', bk.refund_status,
      'refund_reference', bk.refund_reference,
      'refunded_at', bk.refunded_at,
      'payment_wallet', bk.payment_wallet,
      'payment_phone', bk.payment_phone,
      'contact_phone', bk.contact_phone,
      'country_code', bk.country_code,
      'user_email', p.email,
      'operator_name', o.name
    ) order by bk.cancelled_at desc)
    from public.bookings bk
    left join public.profiles p  on p.id = bk.user_id
    left join public.operators o on o.id = bk.operator_id
    where bk.refund_status is not null
      and (p_status is null or bk.refund_status = p_status)
  ), '[]'::jsonb);
end;
$$;

/**
 * Record the outcome of a refund transfer. A success needs the provider's
 * transaction reference — that is what a traveller quotes when they say the
 * money never arrived.
 */
create or replace function public.admin_process_refund(
  p_booking_id uuid,
  p_success    boolean,
  p_reference  text
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if coalesce(trim(p_reference), '') = '' then
    raise exception 'REFERENCE_REQUIRED';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;
  if v_booking.refund_status is null or v_booking.refund_status = 'PROCESSED' then
    raise exception 'REFUND_NOT_PENDING';
  end if;

  if p_success then
    update public.bookings
       set refund_status = 'PROCESSED', refund_reference = trim(p_reference),
           refunded_at = now(), payment_status = 'REFUNDED'
     where id = p_booking_id
     returning * into v_booking;
    perform public.notify(v_booking.user_id, 'REFUND_PROCESSED', jsonb_build_object(
      'booking_id', v_booking.id, 'pnr', v_booking.pnr, 'amount', v_booking.refund_amount,
      'currency', v_booking.currency, 'reference', v_booking.refund_reference));
  else
    update public.bookings
       set refund_status = 'FAILED', refund_reference = trim(p_reference)
     where id = p_booking_id
     returning * into v_booking;
    perform public.notify(v_booking.user_id, 'REFUND_FAILED', jsonb_build_object(
      'booking_id', v_booking.id, 'pnr', v_booking.pnr, 'amount', v_booking.refund_amount,
      'currency', v_booking.currency));
  end if;

  perform public.log_audit('refund.' || case when p_success then 'processed' else 'failed' end,
    'booking', p_booking_id::text,
    jsonb_build_object('pnr', v_booking.pnr, 'amount', v_booking.refund_amount, 'note', trim(p_reference)));
  return v_booking;
end;
$$;

/** Every route on the network, whoever runs it. */
create or replace function public.admin_list_trips(p_query text default null, p_active boolean default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(x order by x ->> 'route', x ->> 'departure_time') from (
      select jsonb_build_object(
        'id', t.id,
        'operator_id', o.id,
        'operator_name', o.name,
        'operator_status', o.status,
        'bus_name', b.name,
        'route', fc.name || ' → ' || tc.name,
        'from_country', fc.country_code,
        'to_country', tc.country_code,
        'departure_time', t.departure_time,
        'duration_minutes', t.duration_minutes,
        'base_fare', t.base_fare,
        'currency', t.currency,
        'active', t.active,
        'sold_next_7d', (select count(*)::int from public.booking_seats bs
                          where bs.trip_id = t.id and bs.active
                            and bs.travel_date between current_date and current_date + 6)
      ) as x
      from public.trips t
      join public.buses b     on b.id = t.bus_id
      join public.operators o on o.id = b.operator_id
      join public.cities fc   on fc.id = t.from_city_id
      join public.cities tc   on tc.id = t.to_city_id
      where (p_active is null or t.active = p_active)
        and (v_q is null or o.name ilike '%' || v_q || '%'
             or fc.name ilike '%' || v_q || '%' or tc.name ilike '%' || v_q || '%')
      limit 300
    ) s
  ), '[]'::jsonb);
end;
$$;

/**
 * Pull a route out of sale (or put it back). Pausing someone else's route
 * needs a reason on the record; restarting needs the company to be approved.
 */
create or replace function public.admin_set_trip_active(p_trip_id int, p_active boolean, p_note text default null)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip public.trips;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not p_active and coalesce(trim(p_note), '') = '' then
    raise exception 'REASON_REQUIRED';
  end if;
  if p_active and not exists (
    select 1 from public.trips t join public.buses b on b.id = t.bus_id
    join public.operators o on o.id = b.operator_id
    where t.id = p_trip_id and o.status = 'APPROVED'
  ) then
    raise exception 'OPERATOR_NOT_APPROVED';
  end if;

  update public.trips set active = p_active where id = p_trip_id returning * into v_trip;
  if not found then
    raise exception 'TRIP_NOT_FOUND';
  end if;

  perform public.log_audit('trip.admin_set_active', 'trip', p_trip_id::text,
    jsonb_build_object('active', p_active, 'note', p_note));
  return v_trip;
end;
$$;

-- ---------------------------------------------------------------------
-- master data: cities, countries, settings
-- ---------------------------------------------------------------------

create or replace function public.admin_upsert_city(
  p_city_id      int,
  p_country_code char(2),
  p_name         text,
  p_region       text,
  p_rank         int default 100,
  p_active       boolean default true
)
returns public.cities
language plpgsql
security definer
set search_path = public
as $$
declare
  v_city public.cities;
  v_slug text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'CITY_NAME_REQUIRED';
  end if;
  if not exists (select 1 from public.countries where code = upper(p_country_code)) then
    raise exception 'UNKNOWN_COUNTRY';
  end if;
  if not coalesce(p_active, true) and p_city_id is not null and exists (
    select 1 from public.trips where active and (from_city_id = p_city_id or to_city_id = p_city_id)
  ) then
    raise exception 'CITY_HAS_TRIPS';
  end if;

  v_slug := trim(both '-' from regexp_replace(lower(public.unaccent_fallback(trim(p_name))), '[^a-z0-9]+', '-', 'g'));

  begin
    if p_city_id is null then
      insert into public.cities (country_code, name, region, slug, rank, active)
      values (upper(p_country_code), trim(p_name), coalesce(nullif(trim(p_region), ''), trim(p_name)),
              v_slug, coalesce(p_rank, 100), coalesce(p_active, true))
      returning * into v_city;
    else
      update public.cities set
        country_code = upper(p_country_code), name = trim(p_name),
        region = coalesce(nullif(trim(p_region), ''), trim(p_name)),
        slug = v_slug, rank = coalesce(p_rank, 100), active = coalesce(p_active, true)
      where id = p_city_id
      returning * into v_city;
      if not found then
        raise exception 'CITY_NOT_FOUND';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'CITY_EXISTS';
  end;

  perform public.log_audit('city.upsert', 'city', v_city.id::text,
    jsonb_build_object('name', v_city.name, 'country', v_city.country_code, 'active', v_city.active));
  return v_city;
end;
$$;

/** Every country, including those not yet switched on. */
create or replace function public.admin_countries()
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
      'code', c.code, 'name_fr', c.name_fr, 'name_en', c.name_en, 'flag', c.flag,
      'currency', c.currency, 'vat_rate', c.vat_rate, 'booking_fee_per_seat', c.booking_fee_per_seat,
      'active', c.active,
      'cities', (select count(*)::int from public.cities ci where ci.country_code = c.code and ci.active)
    ) order by c.name_fr)
    from public.countries c
  ), '[]'::jsonb);
end;
$$;

/**
 * VAT rate, booking fee and on/off for one market. The seeded rates are the
 * standard ones and need the client's accountant — this is where the answer
 * gets entered. Applies to sales from now on; sold tickets keep their tax.
 */
create or replace function public.admin_update_country(
  p_code        char(2),
  p_vat_rate    numeric,
  p_booking_fee numeric,
  p_active      boolean
)
returns public.countries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old     public.countries;
  v_country public.countries;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_old from public.countries where code = upper(p_code);
  if not found then
    raise exception 'UNKNOWN_COUNTRY';
  end if;
  if p_vat_rate is null or p_vat_rate < 0 or p_vat_rate >= 0.5 then
    raise exception 'INVALID_VAT_RATE';
  end if;
  if p_booking_fee is null or p_booking_fee < 0 then
    raise exception 'INVALID_FEE';
  end if;
  if not coalesce(p_active, true) and exists (
    select 1 from public.trips t join public.cities ci on ci.id = t.from_city_id
    where t.active and ci.country_code = v_old.code
  ) then
    raise exception 'COUNTRY_HAS_TRIPS';
  end if;

  update public.countries
     set vat_rate = round(p_vat_rate, 4),
         booking_fee_per_seat = public.round_money(p_booking_fee, currency),
         active = coalesce(p_active, true)
   where code = v_old.code
   returning * into v_country;

  perform public.log_audit('country.update', 'country', v_country.code,
    jsonb_build_object('name', v_country.name_fr,
                       'vat', jsonb_build_object('from', v_old.vat_rate, 'to', v_country.vat_rate),
                       'fee', jsonb_build_object('from', v_old.booking_fee_per_seat, 'to', v_country.booking_fee_per_seat),
                       'active', v_country.active));
  return v_country;
end;
$$;

create or replace function public.admin_settings()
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
      'key', s.key, 'value', s.value, 'description', s.description, 'updated_at', s.updated_at,
      'editable', s.key in ('seat_hold_minutes', 'max_seats_per_booking', 'default_commission_rate', 'refund_tiers')
    ) order by s.key)
    from public.platform_settings s
  ), '[]'::jsonb);
end;
$$;

/**
 * Change one platform setting. Only the settings the engine actually reads
 * are writable, and each is bounded: a 0-minute hold or a 50-seat ticket is
 * a typo, not a policy. VAT and the booking fee live per country now; the
 * two legacy global keys are read-only.
 */
create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old   jsonb;
  v_value jsonb;
  v_num   numeric;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select value into v_old from public.platform_settings where key = p_key;
  if not found then
    raise exception 'UNKNOWN_SETTING';
  end if;

  if p_key = 'refund_tiers' then
    v_value := public.validate_refund_tiers(p_value);
  elsif p_key in ('seat_hold_minutes', 'max_seats_per_booking', 'default_commission_rate') then
    begin
      v_num := (p_value #>> '{}')::numeric;
    exception when others then
      raise exception 'INVALID_SETTING';
    end;
    if v_num is null
       or (p_key = 'seat_hold_minutes' and (v_num <> trunc(v_num) or v_num not between 5 and 60))
       or (p_key = 'max_seats_per_booking' and (v_num <> trunc(v_num) or v_num not between 1 and 6))
       or (p_key = 'default_commission_rate' and v_num not between 0 and 50) then
      raise exception 'INVALID_SETTING';
    end if;
    v_value := to_jsonb(v_num);
  else
    raise exception 'SETTING_READ_ONLY';
  end if;

  update public.platform_settings
     set value = v_value, updated_at = now(), updated_by = auth.uid()
   where key = p_key;

  perform public.log_audit('setting.update', 'setting', p_key,
    jsonb_build_object('from', v_old, 'to', v_value));
  return v_value;
end;
$$;

-- ---------------------------------------------------------------------
-- reviews: moderation
-- ---------------------------------------------------------------------
create or replace function public.admin_list_reviews(
  p_status     public.review_status default null,
  p_max_rating int default null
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
    select jsonb_agg(x order by x ->> 'created_at' desc) from (
      select jsonb_build_object(
        'id', r.id,
        'rating', r.rating,
        'comment', r.comment,
        'status', r.status,
        'moderation_note', r.moderation_note,
        'created_at', r.created_at,
        'operator_name', o.name,
        'route', fc.name || ' → ' || tc.name,
        'pnr', bk.pnr,
        'author', coalesce(p.full_name, p.email, '—'),
        'author_email', p.email
      ) as x
      from public.reviews r
      join public.operators o on o.id = r.operator_id
      join public.bookings bk on bk.id = r.booking_id
      join public.trips t     on t.id = r.trip_id
      join public.cities fc   on fc.id = t.from_city_id
      join public.cities tc   on tc.id = t.to_city_id
      left join public.profiles p on p.id = r.user_id
      where (p_status is null or r.status = p_status)
        and (p_max_rating is null or r.rating <= p_max_rating)
      order by r.created_at desc
      limit 300
    ) s
  ), '[]'::jsonb);
end;
$$;

/**
 * Hide a review (abuse, personal data, off-topic) or restore it. Hiding
 * needs a reason, which the author is told; the rating is recomputed either
 * way. The review itself is never deleted.
 */
create or replace function public.admin_moderate_review(p_review_id int, p_hide boolean, p_note text default null)
returns public.reviews
language plpgsql
security definer
set search_path = public
as $$
declare
  v_review public.reviews;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if p_hide and coalesce(trim(p_note), '') = '' then
    raise exception 'REASON_REQUIRED';
  end if;

  update public.reviews
     set status = case when p_hide then 'HIDDEN' else 'PUBLISHED' end::public.review_status,
         moderation_note = case when p_hide then trim(p_note) else null end,
         moderated_by = auth.uid(), moderated_at = now()
   where id = p_review_id
   returning * into v_review;
  if not found then
    raise exception 'REVIEW_NOT_FOUND';
  end if;

  perform public.recompute_operator_rating(v_review.operator_id);
  perform public.log_audit('review.' || case when p_hide then 'hide' else 'restore' end,
    'review', p_review_id::text, jsonb_build_object('note', p_note, 'rating', v_review.rating));
  if p_hide then
    perform public.notify(v_review.user_id, 'REVIEW_HIDDEN', jsonb_build_object('note', trim(p_note)));
  end if;
  return v_review;
end;
$$;

-- ---------------------------------------------------------------------
-- broadcasts
-- ---------------------------------------------------------------------

/**
 * Send one message to everyone matching an audience. Fanned out into each
 * person's inbox rather than read from a shared row, so read state is per
 * person and a later change of role does not un-send a message.
 */
create or replace function public.admin_broadcast(
  p_title        text,
  p_body         text,
  p_role         public.user_role default null,
  p_country_code char(2) default null
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if length(trim(coalesce(p_title, ''))) not between 2 and 80
     or length(trim(coalesce(p_body, ''))) not between 2 and 500 then
    raise exception 'INVALID_BROADCAST';
  end if;

  insert into public.notifications (user_id, kind, title, body)
  select p.id, 'BROADCAST', trim(p_title), trim(p_body)
  from public.profiles p
  where p.is_active
    and (p_role is null or p.role = p_role)
    and (p_country_code is null or p.country_code = upper(p_country_code));
  get diagnostics v_count = row_count;

  insert into public.broadcasts (title, body, audience, recipients, sent_by)
  values (trim(p_title), trim(p_body),
          jsonb_build_object('role', p_role, 'country_code', upper(p_country_code)), v_count, auth.uid());

  perform public.log_audit('broadcast.send', 'broadcast', null,
    jsonb_build_object('name', trim(p_title), 'recipients', v_count, 'role', p_role, 'country', p_country_code));
  return v_count;
end;
$$;

create or replace function public.admin_broadcasts()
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
      'id', b.id, 'title', b.title, 'body', b.body, 'audience', b.audience,
      'recipients', b.recipients, 'created_at', b.created_at, 'sent_by', p.email
    ) order by b.created_at desc)
    from (select * from public.broadcasts order by created_at desc limit 50) b
    left join public.profiles p on p.id = b.sent_by
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
-- admin reports — same { kind, columns, money, rows } shape as the
-- operator's. Sale dates are read in the country of sale's timezone.
-- ---------------------------------------------------------------------
create or replace function public.admin_report(p_kind text, p_from date, p_to date)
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
  perform public.check_report_range(p_from, p_to);

  if p_kind = 'revenue' then
    return jsonb_build_object(
      'kind', p_kind,
      'columns', jsonb_build_array('date', 'currency', 'bookings', 'seats', 'gross', 'discounts',
                                   'fees', 'tax', 'collected', 'commission', 'refunds'),
      'money', jsonb_build_array('gross', 'discounts', 'fees', 'tax', 'collected', 'commission', 'refunds'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'date', d, 'currency', currency, 'bookings', n, 'seats', seats, 'gross', gross,
          'discounts', discounts, 'fees', fees, 'tax', tax, 'collected', collected,
          'commission', commission, 'refunds', refunds
        ) order by d desc, currency)
        from (
          select (bk.created_at at time zone coalesce(c.timezone, 'UTC'))::date as d,
                 bk.currency,
                 count(*)::int as n,
                 sum((select count(*) from public.booking_seats bs where bs.booking_id = bk.id))::int as seats,
                 sum(bk.base_fare) as gross,
                 sum(bk.discount_amount) as discounts,
                 sum(bk.convenience_fee) as fees,
                 sum(bk.tax) as tax,
                 sum(bk.total_fare) as collected,
                 sum(bk.commission_amount) as commission,
                 coalesce(sum(bk.refund_amount), 0) as refunds
          from public.bookings bk
          left join public.countries c on c.code = bk.country_code
          where (bk.created_at at time zone coalesce(c.timezone, 'UTC'))::date between p_from and p_to
          group by 1, 2
        ) s
      ), '[]'::jsonb));

  elsif p_kind = 'operators' then
    -- The settlement sheet: what each company earned in the period, and what
    -- tikmax owes it overall.
    return jsonb_build_object(
      'kind', p_kind,
      'columns', jsonb_build_array('operator', 'currency', 'bookings', 'sales', 'commission', 'refunds',
                                   'net', 'balance', 'payout_wallet', 'payout_number'),
      'money', jsonb_build_array('sales', 'commission', 'refunds', 'net', 'balance'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'operator_id', o.id, 'operator', o.name, 'currency', l.currency,
          'bookings', (select count(*)::int from public.bookings bk
                        left join public.countries c2 on c2.code = bk.country_code
                        where bk.operator_id = o.id
                          and (bk.created_at at time zone coalesce(c2.timezone, 'UTC'))::date between p_from and p_to),
          'sales', l.sales, 'commission', l.commission, 'refunds', l.refunds,
          'net', l.net, 'balance', l.balance,
          'payout_wallet', o.payout_wallet, 'payout_number', o.payout_number
        ) order by l.net desc)
        from public.operators o
        left join public.countries c on c.code = o.country_code
        join lateral (
          select x.currency,
                 coalesce(sum(x.amount) filter (where x.entry_type = 'SALE' and x.in_range), 0) as sales,
                 -coalesce(sum(x.amount) filter (where x.entry_type = 'COMMISSION' and x.in_range), 0) as commission,
                 -coalesce(sum(x.amount) filter (where x.entry_type = 'REFUND' and x.in_range), 0) as refunds,
                 coalesce(sum(x.amount) filter (where x.in_range), 0) as net,
                 sum(x.amount) as balance
          from (
            select ol.currency, ol.entry_type, ol.amount,
                   (ol.created_at at time zone coalesce(c.timezone, 'UTC'))::date between p_from and p_to as in_range
            from public.operator_ledger ol where ol.operator_id = o.id
          ) x
          group by x.currency
        ) l on true
      ), '[]'::jsonb));

  elsif p_kind = 'cancellations' then
    return jsonb_build_object(
      'kind', p_kind,
      'columns', jsonb_build_array('operator', 'currency', 'cancelled', 'refund_total', 'refund_pending',
                                   'refund_processed', 'avg_percent'),
      'money', jsonb_build_array('refund_total', 'refund_pending', 'refund_processed'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'operator', operator, 'currency', currency, 'cancelled', n, 'refund_total', total,
          'refund_pending', pending, 'refund_processed', processed, 'avg_percent', avg_pct
        ) order by n desc)
        from (
          select coalesce(o.name, '—') as operator, bk.currency, count(*)::int as n,
                 coalesce(sum(bk.refund_amount), 0) as total,
                 coalesce(sum(bk.refund_amount) filter (where bk.refund_status in ('PENDING', 'FAILED')), 0) as pending,
                 coalesce(sum(bk.refund_amount) filter (where bk.refund_status = 'PROCESSED'), 0) as processed,
                 round(avg(coalesce(bk.refund_percent, 0)), 0) as avg_pct
          from public.bookings bk
          left join public.operators o on o.id = bk.operator_id
          left join public.countries c on c.code = bk.country_code
          where bk.status = 'CANCELLED'
            and (bk.cancelled_at at time zone coalesce(c.timezone, 'UTC'))::date between p_from and p_to
          group by 1, 2
        ) s
      ), '[]'::jsonb));

  elsif p_kind = 'occupancy' then
    return jsonb_build_object(
      'kind', p_kind,
      'columns', jsonb_build_array('operator', 'route', 'departure_time', 'days', 'offered', 'sold',
                                   'occupancy_pct', 'revenue'),
      'money', jsonb_build_array('revenue'),
      'rows', coalesce((
        select jsonb_agg(x order by (x ->> 'occupancy_pct')::numeric desc nulls last) from (
          select jsonb_build_object(
            'trip_id', t.id,
            'operator', o.name,
            'route', fc.name || ' → ' || tc.name,
            'departure_time', t.departure_time,
            'days', (p_to - p_from + 1),
            'offered', b.total_seats * (p_to - p_from + 1),
            'sold', s.sold,
            'occupancy_pct', round(100.0 * s.sold / nullif(b.total_seats * (p_to - p_from + 1), 0), 1),
            'revenue', s.revenue,
            'currency', t.currency
          ) as x
          from public.trips t
          join public.buses b     on b.id = t.bus_id
          join public.operators o on o.id = b.operator_id
          join public.cities fc   on fc.id = t.from_city_id
          join public.cities tc   on tc.id = t.to_city_id
          cross join lateral (
            select count(*)::int as sold, coalesce(sum(bs.fare), 0) as revenue
            from public.booking_seats bs
            where bs.trip_id = t.id and bs.active and bs.travel_date between p_from and p_to
          ) s
          where t.active or s.sold > 0
        ) q
      ), '[]'::jsonb));

  elsif p_kind = 'offers' then
    return jsonb_build_object(
      'kind', p_kind,
      'columns', jsonb_build_array('code', 'funded_by', 'currency', 'redemptions', 'discount_total', 'collected'),
      'money', jsonb_build_array('discount_total', 'collected'),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
          'code', o.code,
          'funded_by', coalesce(op.name, 'tikmax'),
          'currency', o.currency,
          'redemptions', s.n,
          'discount_total', s.discount,
          'collected', s.collected
        ) order by s.n desc)
        from public.offers o
        left join public.operators op on op.id = o.operator_id
        join lateral (
          select count(*)::int as n, coalesce(sum(r.discount), 0) as discount,
                 coalesce(sum(bk.total_fare), 0) as collected
          from public.offer_redemptions r
          join public.bookings bk on bk.id = r.booking_id
          where r.offer_id = o.id and r.created_at::date between p_from and p_to
        ) s on s.n > 0
      ), '[]'::jsonb));
  end if;

  raise exception 'UNKNOWN_REPORT: %', p_kind;
end;
$$;

-- =====================================================================
-- GRANTS
--
-- Supabase's default privileges grant EXECUTE on every new function to anon
-- and authenticated. So the default-deny from the first policies migration is
-- re-applied here, and the internal helpers — including ones that predate
-- this file, like log_audit — are explicitly taken away from signed-in users.
-- Only the functions listed after that are part of the API.
-- =====================================================================
revoke execute on all functions in schema public from public, anon;

revoke execute on function
  public.log_audit(text, text, text, jsonb),
  public.quote_fare(int, text[]),
  public.unavailable_seats(int, date),
  public.expire_stale_intents(),
  public.bootstrap_admin(text),
  public.notify(uuid, text, jsonb, text, text),
  public.resolve_offer(text, int, numeric, uuid),
  public.offer_discount(public.offers, numeric),
  public.quote_with_discount(jsonb, numeric),
  public.recompute_operator_rating(int),
  public.validate_refund_tiers(jsonb),
  public.default_refund_tiers(),
  public.refund_percent_for(jsonb, numeric),
  public.operator_refund_tiers(int),
  public.seat_is_ladies(jsonb, text),
  public.check_report_range(date, date)
from authenticated;

-- Called by row level security policies, so every signed-in user needs it.
-- The earlier migration relied on Supabase's default grant for this one;
-- stated explicitly now so the policies do not depend on a platform default.
grant execute on function public.has_operator_access(int) to authenticated;

-- traveller
grant execute on function
  public.initiate_payment(int, date, jsonb, int, int, text, text, text, text, text, text),
  public.preview_offer(text, int, text[]),
  public.list_offers(int),
  public.submit_review(uuid, int, text),
  public.operator_public_reviews(int, int),
  public.booking_crew(uuid),
  public.mark_notifications_read(bigint[])
to authenticated;

-- operator (and, for offers, admin)
grant execute on function
  public.operator_set_refund_policy(jsonb),
  public.operator_crew(),
  public.operator_upsert_crew(int, text, text, public.crew_role, text, date, boolean),
  public.operator_assign_crew(int, date, int[]),
  public.operator_reviews(),
  public.operator_report(text, date, date),
  public.upsert_offer(jsonb),
  public.set_offer_active(int, boolean),
  public.managed_offers()
to authenticated;

-- admin
grant execute on function
  public.admin_list_bookings(text, text, int),
  public.admin_list_payments(public.payment_status, int),
  public.admin_list_refunds(public.refund_status),
  public.admin_process_refund(uuid, boolean, text),
  public.admin_list_trips(text, boolean),
  public.admin_set_trip_active(int, boolean, text),
  public.admin_upsert_city(int, char, text, text, int, boolean),
  public.admin_countries(),
  public.admin_update_country(char, numeric, numeric, boolean),
  public.admin_settings(),
  public.admin_set_setting(text, jsonb),
  public.admin_list_reviews(public.review_status, int),
  public.admin_moderate_review(int, boolean, text),
  public.admin_broadcast(text, text, public.user_role, char),
  public.admin_broadcasts(),
  public.admin_report(text, date, date)
to authenticated;
