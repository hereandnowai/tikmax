-- =====================================================================
-- tikmax — booking engine
--
-- Replaces the single-country RPCs. Everything a client may call lives here,
-- runs as the definer, and re-derives money and availability from the database
-- rather than trusting the request. A client can ask to buy a seat; it can
-- never tell the server what that seat costs.
--
-- Concurrency model, unchanged and still the core claim of the product:
--   * every write to a journey takes a transaction-scoped advisory lock keyed
--     on (trip, date), so two sales of the same seat serialise;
--   * a partial unique index on active booking_seats is the backstop if the
--     lock is ever bypassed;
--   * the seat hold is owned by a payment_intent, so an abandoned checkout
--     releases its seats on expiry instead of stranding them.
-- =====================================================================

-- ---------------------------------------------------------------------
-- money
-- ---------------------------------------------------------------------

-- ISO 4217 minor units. XOF and XAF have none — there is no CFA centime in
-- circulation — while TND has three. Rounding every currency to two decimals
-- would both invent coins that do not exist and lose millimes that do.
create or replace function public.currency_minor_units(p_currency char(3))
returns int
language sql
immutable
as $$
  select case upper(p_currency)
    when 'TND' then 3
    when 'MAD' then 2
    when 'DZD' then 2
    when 'MRU' then 2
    when 'CDF' then 2
    else 0
  end;
$$;

create or replace function public.round_money(p_amount numeric, p_currency char(3))
returns numeric
language sql
immutable
as $$
  select round(p_amount, public.currency_minor_units(p_currency));
$$;

-- ---------------------------------------------------------------------
-- time
-- ---------------------------------------------------------------------

-- A trip departs at a wall-clock time in the country it leaves from. Resolving
-- that to an instant needs the origin country's zone, not the server's.
create or replace function public.journey_departure(p_trip_id int, p_date date)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select (p_date + t.departure_time) at time zone coalesce(c.timezone, 'UTC')
  from public.trips t
  join public.cities ci on ci.id = t.from_city_id
  left join public.countries c on c.code = ci.country_code
  where t.id = p_trip_id;
$$;

-- ---------------------------------------------------------------------
-- fares
-- ---------------------------------------------------------------------

-- Seat kind lookup inside a bus layout. Unknown ids return null, which every
-- caller treats as a hard error rather than a free seat.
create or replace function public.seat_kind(p_layout jsonb, p_seat_id text)
returns text
language sql
immutable
as $$
  select s ->> 'kind'
  from jsonb_array_elements(p_layout -> 'decks') d,
       jsonb_array_elements(d -> 'seats') s
  where s ->> 'id' = p_seat_id
  limit 1;
$$;

-- Berths cost the seat fare times the trip's multiplier. Mirrored in
-- src/lib/fare.ts, which is preview-only; this is the authority.
create or replace function public.seat_fare(
  p_base numeric, p_multiplier numeric, p_kind text, p_currency char(3) default 'XOF'
)
returns numeric
language sql
immutable
as $$
  select public.round_money(
    case when p_kind = 'sleeper' then p_base * p_multiplier else p_base end,
    p_currency
  );
$$;

/**
 * The whole price of a set of seats on a trip, as
 * { fare, booking_fee, tax, total, currency, seat_count }.
 *
 * Booking fee and VAT come from the country of departure, not a global
 * constant: 300 XOF and 5 MAD are the same money, 300 MAD is not.
 */
create or replace function public.quote_fare(p_trip_id int, p_seat_ids text[])
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_trip     public.trips%rowtype;
  v_layout   jsonb;
  v_country  public.countries%rowtype;
  v_fare     numeric := 0;
  v_fee      numeric;
  v_tax      numeric;
  v_count    int := coalesce(array_length(p_seat_ids, 1), 0);
  v_seat_id  text;
  v_kind     text;
begin
  select * into v_trip from public.trips where id = p_trip_id;
  if not found then
    raise exception 'TRIP_NOT_FOUND';
  end if;

  select layout into v_layout from public.buses where id = v_trip.bus_id;
  select c.* into v_country
  from public.cities ci join public.countries c on c.code = ci.country_code
  where ci.id = v_trip.from_city_id;

  foreach v_seat_id in array coalesce(p_seat_ids, '{}') loop
    v_kind := public.seat_kind(v_layout, v_seat_id);
    if v_kind is null then
      raise exception 'UNKNOWN_SEAT: %', v_seat_id;
    end if;
    v_fare := v_fare + public.seat_fare(v_trip.base_fare, v_trip.sleeper_multiplier, v_kind, v_trip.currency);
  end loop;

  v_fee := public.round_money(coalesce(v_country.booking_fee_per_seat, 0) * v_count, v_trip.currency);
  v_tax := public.round_money(v_fare * coalesce(v_country.vat_rate, 0), v_trip.currency);

  return jsonb_build_object(
    'fare', v_fare,
    'booking_fee', v_fee,
    'tax', v_tax,
    'total', v_fare + v_fee + v_tax,
    'currency', v_trip.currency,
    'vat_rate', coalesce(v_country.vat_rate, 0),
    'booking_fee_per_seat', coalesce(v_country.booking_fee_per_seat, 0),
    'seat_count', v_count
  );
end;
$$;

-- ---------------------------------------------------------------------
-- availability
-- ---------------------------------------------------------------------

-- Seats on a journey that somebody else has locked: sold, or held by a live
-- payment intent belonging to another traveller.
create or replace function public.unavailable_seats(p_trip_id int, p_date date)
returns table (seat_id text)
language sql
stable
set search_path = public
as $$
  select bs.seat_id from public.booking_seats bs
    where bs.trip_id = p_trip_id and bs.travel_date = p_date and bs.active
  union
  select h.seat_id from public.seat_holds h
    where h.trip_id = p_trip_id and h.travel_date = p_date
      and h.expires_at > now()
      and h.user_id is distinct from auth.uid();
$$;

-- ---------------------------------------------------------------------
-- search_trips
-- Signature and result shape both change, so the old one is dropped first.
-- ---------------------------------------------------------------------
drop function if exists public.search_trips(int, int, date);

create or replace function public.search_trips(p_from int, p_to int, p_date date)
returns table (
  trip_id                int,
  operator_id            int,
  operator_name          text,
  rating                 numeric,
  bus_name               text,
  bus_type               public.bus_type,
  amenities              text[],
  departure_time         time,
  arrival_at             timestamptz,
  arrival_window_minutes int,
  duration_minutes       int,
  base_fare              numeric,
  sleeper_multiplier     numeric,
  currency               char(3),
  seats_available        int,
  total_seats            int,
  rest_stops             int,
  is_cross_border        boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    t.id,
    o.id,
    o.name,
    o.rating,
    b.name,
    b.bus_type,
    b.amenities,
    t.departure_time,
    public.journey_departure(t.id, p_date) + make_interval(mins => t.duration_minutes),
    t.arrival_window_minutes,
    t.duration_minutes,
    t.base_fare,
    t.sleeper_multiplier,
    t.currency,
    greatest(
      0,
      b.total_seats - (select count(*)::int from public.unavailable_seats(t.id, p_date))
    ),
    b.total_seats,
    (select count(*)::int from public.rest_stops rs where rs.trip_id = t.id),
    fc.country_code is distinct from tc.country_code
  from public.trips t
  join public.buses b     on b.id = t.bus_id
  join public.operators o on o.id = b.operator_id
  join public.cities fc   on fc.id = t.from_city_id
  join public.cities tc   on tc.id = t.to_city_id
  where t.active
    -- A suspended or unvetted company must not be able to take money.
    and o.status = 'APPROVED'
    and t.from_city_id = p_from
    and t.to_city_id = p_to
    -- Never sell a seat on a coach that has already left.
    and public.journey_departure(t.id, p_date) > now()
  order by t.departure_time;
$$;

-- ---------------------------------------------------------------------
-- get_trip_seats: everything the seat picker needs, in one round trip
-- ---------------------------------------------------------------------
create or replace function public.get_trip_seats(p_trip_id int, p_date date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'trip', jsonb_build_object(
      'id', t.id,
      'departure_time', t.departure_time,
      'duration_minutes', t.duration_minutes,
      'arrival_window_minutes', t.arrival_window_minutes,
      'departs_at', public.journey_departure(t.id, p_date),
      'base_fare', t.base_fare,
      'sleeper_multiplier', t.sleeper_multiplier,
      'currency', t.currency,
      'bus_name', b.name,
      'bus_type', b.bus_type,
      'amenities', b.amenities,
      'operator_id', o.id,
      'operator_name', o.name,
      'rating', o.rating,
      'from_city', fc.name,
      'to_city', tc.name,
      'from_country', fc.country_code,
      'to_country', tc.country_code,
      'is_cross_border', fc.country_code is distinct from tc.country_code,
      'vat_rate', coalesce(ct.vat_rate, 0),
      'booking_fee_per_seat', coalesce(ct.booking_fee_per_seat, 0)
    ),
    'layout', b.layout,
    -- `booked` and `held` are separate so the UI can say "just taken" rather
    -- than "sold out" when a hold is what stands in the way.
    'booked', coalesce((
      select jsonb_agg(bs.seat_id) from public.booking_seats bs
      where bs.trip_id = t.id and bs.travel_date = p_date and bs.active), '[]'::jsonb),
    'held', coalesce((
      select jsonb_agg(h.seat_id) from public.seat_holds h
      where h.trip_id = t.id and h.travel_date = p_date
        and h.expires_at > now() and h.user_id is distinct from auth.uid()), '[]'::jsonb),
    'boarding_points', coalesce((
      select jsonb_agg(jsonb_build_object('id', bp.id, 'name', bp.name, 'address', bp.address,
                                          'offset_minutes', bp.offset_minutes) order by bp.offset_minutes)
      from public.boarding_points bp where bp.trip_id = t.id), '[]'::jsonb),
    'dropping_points', coalesce((
      select jsonb_agg(jsonb_build_object('id', dp.id, 'name', dp.name, 'address', dp.address,
                                          'offset_minutes', dp.offset_minutes) order by dp.offset_minutes)
      from public.dropping_points dp where dp.trip_id = t.id), '[]'::jsonb),
    'rest_stops', coalesce((
      select jsonb_agg(jsonb_build_object('id', rs.id, 'name', rs.name, 'kind', rs.kind,
                                          'offset_minutes', rs.offset_minutes,
                                          'duration_minutes', rs.duration_minutes) order by rs.offset_minutes)
      from public.rest_stops rs where rs.trip_id = t.id), '[]'::jsonb)
  )
  from public.trips t
  join public.buses b     on b.id = t.bus_id
  join public.operators o on o.id = b.operator_id
  join public.cities fc   on fc.id = t.from_city_id
  join public.cities tc   on tc.id = t.to_city_id
  left join public.countries ct on ct.code = fc.country_code
  where t.id = p_trip_id and o.status = 'APPROVED';
$$;

-- ---------------------------------------------------------------------
-- hold_seats: a short exclusive claim while the traveller decides
-- ---------------------------------------------------------------------
create or replace function public.hold_seats(p_trip_id int, p_date date, p_seat_ids text[])
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user    uuid := auth.uid();
  v_minutes int  := coalesce((select (value #>> '{}')::int from public.platform_settings
                              where key = 'seat_hold_minutes'), 15);
  v_expires timestamptz := now() + make_interval(mins => v_minutes);
  v_clash   text;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if coalesce(array_length(p_seat_ids, 1), 0) = 0 then
    raise exception 'INVALID_SEAT_COUNT';
  end if;

  -- One writer per journey at a time.
  perform pg_advisory_xact_lock(hashtext(p_trip_id::text || ':' || p_date::text));
  delete from public.seat_holds where expires_at <= now();

  select u.seat_id into v_clash
  from public.unavailable_seats(p_trip_id, p_date) u
  where u.seat_id = any (p_seat_ids)
  limit 1;

  if v_clash is not null then
    raise exception 'SEAT_UNAVAILABLE: %', v_clash;
  end if;

  -- Replace, don't accumulate: re-entering the seat map must not leave the
  -- traveller's earlier picks locked behind them.
  delete from public.seat_holds
   where trip_id = p_trip_id and travel_date = p_date and user_id = v_user
     and payment_intent_id is null;

  insert into public.seat_holds (trip_id, travel_date, seat_id, user_id, expires_at)
  select p_trip_id, p_date, s, v_user, v_expires from unnest(p_seat_ids) s
  on conflict (trip_id, travel_date, seat_id)
    do update set expires_at = excluded.expires_at
    where public.seat_holds.user_id = v_user;

  return v_expires;
end;
$$;

-- ---------------------------------------------------------------------
-- initiate_payment
--
-- Parks the whole booking on a payment_intent and takes the seat hold with it.
-- In production the STK push to the wallet is sent by an edge function reading
-- this row; the app then polls `payment_intent_status` until the provider's
-- callback flips it.
-- ---------------------------------------------------------------------
create or replace function public.initiate_payment(
  p_trip_id           int,
  p_date              date,
  p_seats             jsonb,
  p_boarding_point_id int,
  p_dropping_point_id int,
  p_contact_phone     text,
  p_contact_email     text,
  p_wallet            text,
  p_payer_phone       text,
  p_buyer_name        text default null
)
returns public.payment_intents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user      uuid := auth.uid();
  v_trip      public.trips%rowtype;
  v_seat_ids  text[];
  v_clash     text;
  v_quote     jsonb;
  v_max       int := coalesce((select (value #>> '{}')::int from public.platform_settings
                               where key = 'max_seats_per_booking'), 6);
  v_minutes   int := coalesce((select (value #>> '{}')::int from public.platform_settings
                               where key = 'seat_hold_minutes'), 15);
  v_expires   timestamptz := now() + make_interval(mins => v_minutes);
  v_intent    public.payment_intents;
  v_cross     boolean;
  v_seat      jsonb;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_trip from public.trips where id = p_trip_id and active;
  if not found then
    raise exception 'TRIP_NOT_FOUND';
  end if;
  if not exists (
    select 1 from public.buses b join public.operators o on o.id = b.operator_id
    where b.id = v_trip.bus_id and o.status = 'APPROVED'
  ) then
    raise exception 'OPERATOR_UNAVAILABLE';
  end if;
  if public.journey_departure(p_trip_id, p_date) <= now() then
    raise exception 'ALREADY_DEPARTED';
  end if;

  select array_agg(s ->> 'seat_id') into v_seat_ids from jsonb_array_elements(p_seats) s;
  if coalesce(array_length(v_seat_ids, 1), 0) not between 1 and v_max then
    raise exception 'INVALID_SEAT_COUNT';
  end if;
  if (select count(distinct x) from unnest(v_seat_ids) x) <> array_length(v_seat_ids, 1) then
    raise exception 'DUPLICATE_SEAT';
  end if;

  if not exists (select 1 from public.boarding_points where id = p_boarding_point_id and trip_id = p_trip_id)
     or not exists (select 1 from public.dropping_points where id = p_dropping_point_id and trip_id = p_trip_id) then
    raise exception 'INVALID_POINT';
  end if;

  -- Cross-border journeys need an identity document per traveller. Enforced
  -- here rather than in the client so the manifest is always complete.
  v_cross := public.trip_is_cross_border(p_trip_id);
  if v_cross then
    for v_seat in select * from jsonb_array_elements(p_seats) loop
      if coalesce(v_seat ->> 'id_document_number', '') = '' then
        raise exception 'ID_DOCUMENT_REQUIRED: %', v_seat ->> 'seat_id';
      end if;
    end loop;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_trip_id::text || ':' || p_date::text));
  delete from public.seat_holds where expires_at <= now();

  select u.seat_id into v_clash
  from public.unavailable_seats(p_trip_id, p_date) u
  where u.seat_id = any (v_seat_ids)
  limit 1;
  if v_clash is not null then
    raise exception 'SEAT_UNAVAILABLE: %', v_clash;
  end if;

  v_quote := public.quote_fare(p_trip_id, v_seat_ids);

  insert into public.payment_intents (
    user_id, trip_id, travel_date, seat_ids, amount, currency, wallet, payer_phone,
    passengers, boarding_point_id, dropping_point_id, contact_phone, contact_email,
    buyer_name, counter_code, expires_at, status
  ) values (
    v_user, p_trip_id, p_date, v_seat_ids, (v_quote ->> 'total')::numeric, v_trip.currency,
    p_wallet, p_payer_phone, p_seats, p_boarding_point_id, p_dropping_point_id,
    p_contact_phone, nullif(p_contact_email, ''), nullif(p_buyer_name, ''),
    -- Six digits, readable over a noisy counter.
    lpad((floor(random() * 900000) + 100000)::text, 6, '0'),
    v_expires,
    -- Cash at a counter has nothing to push; a wallet sale is pushed at once.
    (case when p_wallet = 'CASH_COUNTER' then 'PENDING' else 'PUSHED' end)::public.payment_status
  ) returning * into v_intent;

  -- The hold now belongs to the intent, so expiry releases both together.
  delete from public.seat_holds
   where trip_id = p_trip_id and travel_date = p_date and user_id = v_user;
  insert into public.seat_holds (trip_id, travel_date, seat_id, user_id, expires_at, payment_intent_id)
  select p_trip_id, p_date, s, v_user, v_expires, v_intent.id from unnest(v_seat_ids) s;

  return v_intent;
end;
$$;

-- ---------------------------------------------------------------------
-- confirm_payment
--
-- The money landed. Turn the intent into a booking, atomically.
--
-- Idempotent on `p_provider_ref`: a mobile-money provider will replay a
-- callback after a timeout, and replaying this must return the booking that
-- already exists rather than sell the seats twice.
-- ---------------------------------------------------------------------
create or replace function public.confirm_payment(p_intent_id uuid, p_provider_ref text)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_intent    public.payment_intents;
  v_trip      public.trips%rowtype;
  v_layout    jsonb;
  v_operator  public.operators%rowtype;
  v_quote     jsonb;
  v_booking   public.bookings;
  v_seat      jsonb;
  v_clash     text;
  v_from_cc   char(2);
  v_to_cc     char(2);
  v_commission numeric;
begin
  select * into v_intent from public.payment_intents where id = p_intent_id for update;
  if not found then
    raise exception 'INTENT_NOT_FOUND';
  end if;

  -- Only the traveller who started it, or a trusted server-side caller
  -- (service_role, which has a null auth.uid()), may confirm it.
  if auth.uid() is not null and v_intent.user_id <> auth.uid() and not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

  -- Replay: hand back what we already created.
  if v_intent.status = 'CONFIRMED' and v_intent.booking_id is not null then
    select * into v_booking from public.bookings where id = v_intent.booking_id;
    return v_booking;
  end if;
  if v_intent.status in ('FAILED', 'EXPIRED') then
    raise exception 'INTENT_CLOSED: %', v_intent.status;
  end if;
  if v_intent.expires_at <= now() then
    update public.payment_intents set status = 'EXPIRED' where id = p_intent_id;
    raise exception 'HOLD_EXPIRED';
  end if;

  select * into v_trip from public.trips where id = v_intent.trip_id;
  select layout into v_layout from public.buses where id = v_trip.bus_id;
  select o.* into v_operator from public.operators o
    join public.buses b on b.operator_id = o.id where b.id = v_trip.bus_id;
  select country_code into v_from_cc from public.cities where id = v_trip.from_city_id;
  select country_code into v_to_cc   from public.cities where id = v_trip.to_city_id;

  perform pg_advisory_xact_lock(hashtext(v_intent.trip_id::text || ':' || v_intent.travel_date::text));

  -- The seats were held for this intent, but a hold is not a guarantee against
  -- a sale that slipped through another path. Check once more before writing.
  select bs.seat_id into v_clash
  from public.booking_seats bs
  where bs.trip_id = v_intent.trip_id and bs.travel_date = v_intent.travel_date
    and bs.active and bs.seat_id = any (v_intent.seat_ids)
  limit 1;
  if v_clash is not null then
    update public.payment_intents
       set status = 'FAILED', failure_reason = 'SEAT_UNAVAILABLE:' || v_clash
     where id = p_intent_id;
    raise exception 'SEAT_UNAVAILABLE: %', v_clash;
  end if;

  -- Price is recomputed, never read back from the intent's stored total: if a
  -- fare changed between initiation and confirmation we want to know.
  v_quote := public.quote_fare(v_intent.trip_id, v_intent.seat_ids);
  v_commission := public.round_money(
    (v_quote ->> 'fare')::numeric * coalesce(v_operator.commission_rate, 0) / 100.0, v_trip.currency);

  insert into public.bookings (
    pnr, user_id, trip_id, travel_date, boarding_point_id, dropping_point_id,
    contact_phone, contact_email, base_fare, convenience_fee, tax, total_fare,
    payment_method, operator_id, currency, country_code, commission_rate, commission_amount,
    payment_status, payment_wallet, payment_phone, payment_reference, channel,
    buyer_name, is_cross_border
  ) values (
    'TKX' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 7)),
    v_intent.user_id, v_intent.trip_id, v_intent.travel_date,
    v_intent.boarding_point_id, v_intent.dropping_point_id,
    v_intent.contact_phone, coalesce(v_intent.contact_email, ''),
    (v_quote ->> 'fare')::numeric, (v_quote ->> 'booking_fee')::numeric,
    (v_quote ->> 'tax')::numeric, (v_quote ->> 'total')::numeric,
    v_intent.wallet, v_operator.id, v_trip.currency, v_from_cc,
    coalesce(v_operator.commission_rate, 0), v_commission,
    'CONFIRMED', v_intent.wallet, v_intent.payer_phone, p_provider_ref,
    (case when v_intent.wallet = 'CASH_COUNTER' then 'COUNTER' else 'APP' end)::public.sales_channel,
    v_intent.buyer_name, v_from_cc is distinct from v_to_cc
  ) returning * into v_booking;

  begin
    for v_seat in select * from jsonb_array_elements(v_intent.passengers) loop
      insert into public.booking_seats (
        booking_id, trip_id, travel_date, seat_id, passenger_name, age, gender, fare,
        id_document_type, id_document_number
      ) values (
        v_booking.id, v_intent.trip_id, v_intent.travel_date, v_seat ->> 'seat_id',
        v_seat ->> 'name', (v_seat ->> 'age')::int, v_seat ->> 'gender',
        public.seat_fare(v_trip.base_fare, v_trip.sleeper_multiplier,
                         public.seat_kind(v_layout, v_seat ->> 'seat_id'), v_trip.currency),
        nullif(v_seat ->> 'id_document_type', '')::public.id_document_type,
        nullif(v_seat ->> 'id_document_number', '')
      );
    end loop;
  exception when unique_violation then
    -- The partial unique index caught a race the advisory lock did not.
    raise exception 'SEAT_UNAVAILABLE';
  end;

  -- Credit the operator and take tikmax's commission, both as ledger entries
  -- so a weekly settlement can be reproduced from history alone.
  insert into public.operator_ledger (operator_id, booking_id, entry_type, amount, currency, note)
  values
    (v_operator.id, v_booking.id, 'SALE', (v_quote ->> 'fare')::numeric, v_trip.currency, v_booking.pnr),
    (v_operator.id, v_booking.id, 'COMMISSION', -v_commission, v_trip.currency,
     'commission ' || coalesce(v_operator.commission_rate, 0) || '%');

  update public.payment_intents
     set status = 'CONFIRMED', provider_ref = coalesce(p_provider_ref, provider_ref),
         booking_id = v_booking.id, confirmed_at = now()
   where id = p_intent_id;

  delete from public.seat_holds where payment_intent_id = p_intent_id;

  return v_booking;
end;
$$;

-- ---------------------------------------------------------------------
-- fail_payment: the traveller declined, mistyped a PIN, or ran out of balance
-- ---------------------------------------------------------------------
create or replace function public.fail_payment(p_intent_id uuid, p_reason text default null)
returns public.payment_intents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_intent public.payment_intents;
begin
  select * into v_intent from public.payment_intents where id = p_intent_id for update;
  if not found then
    raise exception 'INTENT_NOT_FOUND';
  end if;
  if auth.uid() is not null and v_intent.user_id <> auth.uid() and not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if v_intent.status = 'CONFIRMED' then
    raise exception 'INTENT_CLOSED: CONFIRMED';
  end if;

  update public.payment_intents
     set status = 'FAILED', failure_reason = p_reason
   where id = p_intent_id
   returning * into v_intent;

  -- Release the seats immediately: an abandoned checkout should not cost the
  -- operator a sale for the next quarter of an hour.
  delete from public.seat_holds where payment_intent_id = p_intent_id;
  return v_intent;
end;
$$;

-- ---------------------------------------------------------------------
-- expire_stale_intents: maintenance, safe to run from pg_cron every minute
-- ---------------------------------------------------------------------
create or replace function public.expire_stale_intents()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  with expired as (
    update public.payment_intents
       set status = 'EXPIRED'
     where status in ('PENDING', 'PUSHED') and expires_at <= now()
     returning id
  )
  select count(*)::int into v_count from expired;

  delete from public.seat_holds where expires_at <= now();
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- cancel_booking
--   >= 48h: 90%   24–48h: 75%   12–24h: 50%   < 12h: nothing
-- Refund is on the seat fare only. Mirrored in src/lib/refund.ts.
-- ---------------------------------------------------------------------
create or replace function public.refund_percent(p_hours_left numeric)
returns int
language sql
immutable
as $$
  select case
    when p_hours_left >= 48 then 90
    when p_hours_left >= 24 then 75
    when p_hours_left >= 12 then 50
    else 0
  end;
$$;

create or replace function public.cancel_booking(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user    uuid := auth.uid();
  v_booking public.bookings;
  v_hours   numeric;
  v_pct     int;
  v_refund  numeric;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_booking from public.bookings
   where id = p_booking_id and (user_id = v_user or public.is_admin())
   for update;
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;
  if v_booking.status = 'CANCELLED' then
    raise exception 'ALREADY_CANCELLED';
  end if;

  v_hours := extract(epoch from (
    public.journey_departure(v_booking.trip_id, v_booking.travel_date) - now())) / 3600;
  if v_hours <= 0 then
    raise exception 'ALREADY_DEPARTED';
  end if;

  v_pct := public.refund_percent(v_hours);
  v_refund := public.round_money(v_booking.base_fare * v_pct / 100.0, v_booking.currency);

  update public.bookings
     set status = 'CANCELLED',
         cancelled_at = now(),
         refund_amount = v_refund,
         payment_status = case when v_refund > 0 then 'REFUNDED'::public.payment_status
                               else payment_status end
   where id = p_booking_id
   returning * into v_booking;

  update public.booking_seats set active = false where booking_id = p_booking_id;

  -- Claw the refunded share back off the operator's balance.
  if v_refund > 0 and v_booking.operator_id is not null then
    insert into public.operator_ledger (operator_id, booking_id, entry_type, amount, currency, note)
    values (v_booking.operator_id, v_booking.id, 'REFUND', -v_refund, v_booking.currency,
            v_booking.pnr || ' (' || v_pct || '%)');
  end if;

  perform public.log_audit('booking.cancel', 'booking', p_booking_id::text,
    jsonb_build_object('pnr', v_booking.pnr, 'refund', v_refund, 'percent', v_pct));

  return v_booking;
end;
$$;
