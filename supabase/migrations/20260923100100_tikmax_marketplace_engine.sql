-- =====================================================================
-- tikmax — marketplace features: the booking engine
--
-- Promo codes, per-operator cancellation policies, refund tracking and
-- notifications all touch the money path, so this file redefines the three
-- functions that move money — initiate_payment, confirm_payment and
-- cancel_booking — rather than bolting logic around them.
--
-- The rules that do not change: price is always recomputed on the server, the
-- advisory lock per journey still serialises every sale, and a booking still
-- exists only once money is confirmed.
-- =====================================================================

-- ---------------------------------------------------------------------
-- cancellation policy
-- Mirrored in src/lib/refund.ts (preview only). __tests__/refund.test.ts
-- pins the two together.
-- ---------------------------------------------------------------------

create or replace function public.default_refund_tiers()
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select value from public.platform_settings where key = 'refund_tiers'),
    '[{"hours":48,"percent":90},{"hours":24,"percent":75},{"hours":12,"percent":50}]'::jsonb
  );
$$;

/**
 * Checks a policy and returns it normalised: integers, most notice first.
 *
 * Rules: one to five tiers; hours between 1 and 720 and all different;
 * percent between 0 and 100; and less notice never earns a larger refund —
 * a policy that paid 90% at 12 hours but 50% at 48 would reward cancelling
 * late, which is exactly backwards for the operator trying to resell the seat.
 */
create or replace function public.validate_refund_tiers(p_tiers jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_prev_hours numeric;
  v_prev_pct   numeric := 101;
  r            record;
begin
  if p_tiers is null or jsonb_typeof(p_tiers) <> 'array'
     or jsonb_array_length(p_tiers) not between 1 and 5 then
    raise exception 'INVALID_REFUND_POLICY';
  end if;

  begin
    for r in
      select (e ->> 'hours')::numeric as h, (e ->> 'percent')::numeric as p
      from jsonb_array_elements(p_tiers) e
      order by (e ->> 'hours')::numeric desc
    loop
      if r.h is null or r.p is null or r.h <> trunc(r.h) or r.p <> trunc(r.p)
         or r.h not between 1 and 720 or r.p not between 0 and 100
         or r.h = v_prev_hours or r.p > v_prev_pct then
        raise exception 'INVALID_REFUND_POLICY';
      end if;
      v_prev_hours := r.h;
      v_prev_pct := r.p;
    end loop;
  exception when invalid_text_representation then
    raise exception 'INVALID_REFUND_POLICY';
  end;

  return (
    select jsonb_agg(jsonb_build_object('hours', (e ->> 'hours')::int, 'percent', (e ->> 'percent')::int)
                     order by (e ->> 'hours')::int desc)
    from jsonb_array_elements(p_tiers) e
  );
end;
$$;

/** The refund percentage a policy grants with this many hours of notice. */
create or replace function public.refund_percent_for(p_tiers jsonb, p_hours_left numeric)
returns int
language sql
stable
set search_path = public
as $$
  select coalesce((
    select (e ->> 'percent')::int
    from jsonb_array_elements(coalesce(p_tiers, public.default_refund_tiers())) e
    where p_hours_left >= (e ->> 'hours')::numeric
    order by (e ->> 'hours')::numeric desc
    limit 1
  ), 0);
$$;

/** The policy an operator sells under right now. */
create or replace function public.operator_refund_tiers(p_operator_id int)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select refund_tiers from public.operators where id = p_operator_id),
    public.default_refund_tiers()
  );
$$;

-- ---------------------------------------------------------------------
-- seats set aside for women
-- The layout has always carried `ladies`; until now only the app honoured it.
-- ---------------------------------------------------------------------
create or replace function public.seat_is_ladies(p_layout jsonb, p_seat_id text)
returns boolean
language sql
immutable
as $$
  select coalesce((
    select (s ->> 'ladies')::boolean
    from jsonb_array_elements(p_layout -> 'decks') d,
         jsonb_array_elements(d -> 'seats') s
    where s ->> 'id' = p_seat_id
    limit 1
  ), false);
$$;

-- ---------------------------------------------------------------------
-- notifications (internal)
-- ---------------------------------------------------------------------
create or replace function public.notify(
  p_user_id uuid,
  p_kind    text,
  p_data    jsonb default '{}'::jsonb,
  p_title   text default null,
  p_body    text default null
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.notifications (user_id, kind, data, title, body)
  select p_user_id, p_kind, coalesce(p_data, '{}'::jsonb), p_title, p_body
  where p_user_id is not null;
$$;

create or replace function public.mark_notifications_read(p_ids bigint[] default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  update public.notifications
     set read_at = now()
   where user_id = auth.uid() and read_at is null
     and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- promo codes
-- Mirrored in src/lib/fare.ts (`offerDiscount`, `computeFare`).
-- ---------------------------------------------------------------------

/** The discount an offer gives on a seat fare. Never more than the fare. */
create or replace function public.offer_discount(p_offer public.offers, p_fare numeric)
returns numeric
language sql
immutable
set search_path = public
as $$
  select least(
    p_fare,
    case p_offer.discount_type
      when 'PERCENT' then least(
        public.round_money(p_fare * p_offer.discount_value / 100.0, p_offer.currency),
        coalesce(p_offer.max_discount, p_fare))
      else public.round_money(p_offer.discount_value, p_offer.currency)
    end
  );
$$;

/**
 * A quote from `quote_fare` with a discount taken off the seat fare.
 * VAT is charged on what the traveller actually pays for the seat, so it is
 * recomputed on the discounted fare; the booking fee is untouched.
 */
create or replace function public.quote_with_discount(p_quote jsonb, p_discount numeric)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select p_quote || jsonb_build_object(
    'discount', coalesce(p_discount, 0),
    'tax', t.tax,
    'total', (p_quote ->> 'fare')::numeric - coalesce(p_discount, 0)
             + (p_quote ->> 'booking_fee')::numeric + t.tax
  )
  from (
    select public.round_money(
      ((p_quote ->> 'fare')::numeric - coalesce(p_discount, 0)) * (p_quote ->> 'vat_rate')::numeric,
      (p_quote ->> 'currency')::char(3)
    ) as tax
  ) t;
$$;

/**
 * Finds an offer by code and checks it can be used on this trip, for this
 * much fare, by this traveller. Raises a stable code for every refusal so the
 * app can explain it.
 *
 * Usage counts include checkouts still waiting on the wallet, so fifty people
 * cannot all start paying with the last redemption of a code.
 */
create or replace function public.resolve_offer(
  p_code    text,
  p_trip_id int,
  p_fare    numeric,
  p_user_id uuid
)
returns public.offers
language plpgsql
stable
set search_path = public
as $$
declare
  v_offer    public.offers;
  v_currency char(3);
  v_operator int;
  v_used     int;
begin
  select * into v_offer from public.offers where code = upper(trim(coalesce(p_code, '')));
  if not found or not v_offer.active then
    raise exception 'OFFER_NOT_FOUND';
  end if;
  if v_offer.starts_at > now() or (v_offer.ends_at is not null and v_offer.ends_at <= now()) then
    raise exception 'OFFER_EXPIRED';
  end if;

  select t.currency, b.operator_id into v_currency, v_operator
  from public.trips t join public.buses b on b.id = t.bus_id
  where t.id = p_trip_id;

  if v_offer.currency <> v_currency
     or (v_offer.operator_id is not null and v_offer.operator_id <> v_operator) then
    raise exception 'OFFER_NOT_APPLICABLE';
  end if;
  if p_fare < v_offer.min_fare then
    raise exception 'OFFER_MIN_FARE: %', v_offer.min_fare;
  end if;

  if v_offer.usage_limit is not null then
    select
      (select count(*) from public.offer_redemptions r where r.offer_id = v_offer.id)
      + (select count(*) from public.payment_intents i
          where i.offer_id = v_offer.id and i.status in ('PENDING', 'PUSHED') and i.expires_at > now())
    into v_used;
    if v_used >= v_offer.usage_limit then
      raise exception 'OFFER_EXHAUSTED';
    end if;
  end if;

  select
    (select count(*) from public.offer_redemptions r where r.offer_id = v_offer.id and r.user_id = p_user_id)
    + (select count(*) from public.payment_intents i
        where i.offer_id = v_offer.id and i.user_id = p_user_id
          and i.status in ('PENDING', 'PUSHED') and i.expires_at > now())
  into v_used;
  if v_used >= v_offer.per_user_limit then
    raise exception 'OFFER_ALREADY_USED';
  end if;

  return v_offer;
end;
$$;

/** What a code would take off this basket. The app's "Apply" button. */
create or replace function public.preview_offer(p_code text, p_trip_id int, p_seat_ids text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_quote jsonb;
  v_offer public.offers;
  v_discount numeric;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  v_quote := public.quote_fare(p_trip_id, p_seat_ids);
  v_offer := public.resolve_offer(p_code, p_trip_id, (v_quote ->> 'fare')::numeric, auth.uid());
  v_discount := public.offer_discount(v_offer, (v_quote ->> 'fare')::numeric);

  return jsonb_build_object(
    'offer_id', v_offer.id,
    'code', v_offer.code,
    'title', v_offer.title,
    'discount_type', v_offer.discount_type,
    'discount_value', v_offer.discount_value,
    'max_discount', v_offer.max_discount,
    'currency', v_offer.currency,
    'discount', v_discount,
    'quote', public.quote_with_discount(v_quote, v_discount)
  );
end;
$$;

/**
 * Offers a traveller can use on this trip: tikmax's own in the trip's
 * currency, plus the operator's. With no trip, every live tikmax offer.
 */
create or replace function public.list_offers(p_trip_id int default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with trip as (
    select t.currency, b.operator_id
    from public.trips t join public.buses b on b.id = t.bus_id
    where t.id = p_trip_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id,
    'code', o.code,
    'title', o.title,
    'description', o.description,
    'discount_type', o.discount_type,
    'discount_value', o.discount_value,
    'max_discount', o.max_discount,
    'min_fare', o.min_fare,
    'currency', o.currency,
    'ends_at', o.ends_at,
    'funded_by', case when o.operator_id is null then 'TIKMAX' else 'OPERATOR' end,
    'operator_name', op.name
  ) order by o.ends_at nulls last, o.id), '[]'::jsonb)
  from public.offers o
  left join public.operators op on op.id = o.operator_id
  where o.active
    and o.starts_at <= now()
    and (o.ends_at is null or o.ends_at > now())
    and (o.usage_limit is null
         or (select count(*) from public.offer_redemptions r where r.offer_id = o.id) < o.usage_limit)
    and (o.operator_id is null or op.status = 'APPROVED')
    and (
      (p_trip_id is null and o.operator_id is null)
      or exists (select 1 from trip
                  where trip.currency = o.currency
                    and (o.operator_id is null or o.operator_id = trip.operator_id))
    );
$$;

-- ---------------------------------------------------------------------
-- get_trip_seats: now also carries the cancellation policy and the review
-- count, so the traveller sees the terms before paying.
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
      'review_count', o.review_count,
      'refund_tiers', public.operator_refund_tiers(o.id),
      'from_city', fc.name,
      'to_city', tc.name,
      'from_country', fc.country_code,
      'to_country', tc.country_code,
      'is_cross_border', fc.country_code is distinct from tc.country_code,
      'vat_rate', coalesce(ct.vat_rate, 0),
      'booking_fee_per_seat', coalesce(ct.booking_fee_per_seat, 0)
    ),
    'layout', b.layout,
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
-- initiate_payment: gains a promo code, and now validates each traveller
--
-- Travellers are checked here, before any money moves, rather than by the
-- table constraints at confirmation: a bad age discovered after the wallet
-- was debited leaves a traveller who paid and has no ticket.
-- ---------------------------------------------------------------------
drop function if exists public.initiate_payment(int, date, jsonb, int, int, text, text, text, text, text);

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
  p_buyer_name        text default null,
  p_offer_code        text default null
)
returns public.payment_intents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user      uuid := auth.uid();
  v_trip      public.trips%rowtype;
  v_layout    jsonb;
  v_seat_ids  text[];
  v_clash     text;
  v_quote     jsonb;
  v_offer     public.offers;
  v_discount  numeric := 0;
  v_max       int := coalesce((select (value #>> '{}')::int from public.platform_settings
                               where key = 'max_seats_per_booking'), 6);
  v_minutes   int := coalesce((select (value #>> '{}')::int from public.platform_settings
                               where key = 'seat_hold_minutes'), 15);
  v_expires   timestamptz := now() + make_interval(mins => v_minutes);
  v_intent    public.payment_intents;
  v_cross     boolean;
  v_seat      jsonb;
  v_age       int;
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
  select layout into v_layout from public.buses where id = v_trip.bus_id;

  select array_agg(s ->> 'seat_id') into v_seat_ids from jsonb_array_elements(p_seats) s;
  if coalesce(array_length(v_seat_ids, 1), 0) not between 1 and least(v_max, 6) then
    raise exception 'INVALID_SEAT_COUNT';
  end if;
  if (select count(distinct x) from unnest(v_seat_ids) x) <> array_length(v_seat_ids, 1) then
    raise exception 'DUPLICATE_SEAT';
  end if;

  if not exists (select 1 from public.boarding_points where id = p_boarding_point_id and trip_id = p_trip_id)
     or not exists (select 1 from public.dropping_points where id = p_dropping_point_id and trip_id = p_trip_id) then
    raise exception 'INVALID_POINT';
  end if;

  v_cross := public.trip_is_cross_border(p_trip_id);
  for v_seat in select * from jsonb_array_elements(p_seats) loop
    if length(trim(coalesce(v_seat ->> 'name', ''))) < 2
       or coalesce(v_seat ->> 'gender', '') not in ('M', 'F', 'O') then
      raise exception 'INVALID_PASSENGER: %', v_seat ->> 'seat_id';
    end if;
    begin
      v_age := (v_seat ->> 'age')::int;
    exception when others then
      v_age := null;
    end;
    if v_age is null or v_age not between 1 and 120 then
      raise exception 'INVALID_PASSENGER: %', v_seat ->> 'seat_id';
    end if;
    -- A seat set aside for women can only be sold to one.
    if public.seat_is_ladies(v_layout, v_seat ->> 'seat_id') and v_seat ->> 'gender' <> 'F' then
      raise exception 'LADIES_SEAT: %', v_seat ->> 'seat_id';
    end if;
    -- Cross-border journeys need an identity document per traveller.
    if v_cross and coalesce(v_seat ->> 'id_document_number', '') = '' then
      raise exception 'ID_DOCUMENT_REQUIRED: %', v_seat ->> 'seat_id';
    end if;
  end loop;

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
  if coalesce(trim(p_offer_code), '') <> '' then
    v_offer := public.resolve_offer(p_offer_code, p_trip_id, (v_quote ->> 'fare')::numeric, v_user);
    v_discount := public.offer_discount(v_offer, (v_quote ->> 'fare')::numeric);
  end if;
  v_quote := public.quote_with_discount(v_quote, v_discount);

  insert into public.payment_intents (
    user_id, trip_id, travel_date, seat_ids, amount, currency, wallet, payer_phone,
    passengers, boarding_point_id, dropping_point_id, contact_phone, contact_email,
    buyer_name, counter_code, expires_at, status, offer_id, discount_amount
  ) values (
    v_user, p_trip_id, p_date, v_seat_ids, (v_quote ->> 'total')::numeric, v_trip.currency,
    p_wallet, p_payer_phone, p_seats, p_boarding_point_id, p_dropping_point_id,
    p_contact_phone, nullif(p_contact_email, ''), nullif(p_buyer_name, ''),
    lpad((floor(random() * 900000) + 100000)::text, 6, '0'),
    v_expires,
    (case when p_wallet = 'CASH_COUNTER' then 'PENDING' else 'PUSHED' end)::public.payment_status,
    v_offer.id, v_discount
  ) returning * into v_intent;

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
-- Unchanged in shape. New: the discount is honoured as it was when the
-- traveller started paying (even if the offer was switched off in the
-- minutes since — they have already been debited that amount), the
-- operator's policy is frozen onto the ticket, and the traveller is told.
--
-- Ledger: the operator is credited the seat fare less whatever part of the
-- discount it funded, and commission is taken on that same figure. A tikmax
-- code costs the operator nothing.
-- ---------------------------------------------------------------------
create or replace function public.confirm_payment(p_intent_id uuid, p_provider_ref text)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_intent     public.payment_intents;
  v_trip       public.trips%rowtype;
  v_layout     jsonb;
  v_operator   public.operators%rowtype;
  v_offer      public.offers;
  v_quote      jsonb;
  v_booking    public.bookings;
  v_seat       jsonb;
  v_clash      text;
  v_from_cc    char(2);
  v_to_cc      char(2);
  v_discount   numeric := 0;
  v_op_discount numeric := 0;
  v_sale       numeric;
  v_commission numeric;
begin
  select * into v_intent from public.payment_intents where id = p_intent_id for update;
  if not found then
    raise exception 'INTENT_NOT_FOUND';
  end if;

  if auth.uid() is not null and v_intent.user_id <> auth.uid() and not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;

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

  v_quote := public.quote_fare(v_intent.trip_id, v_intent.seat_ids);
  if v_intent.offer_id is not null then
    select * into v_offer from public.offers where id = v_intent.offer_id;
    if found then
      v_discount := public.offer_discount(v_offer, (v_quote ->> 'fare')::numeric);
      v_op_discount := case when v_offer.operator_id is not null then v_discount else 0 end;
    else
      -- The offer was deleted mid-payment. The traveller was still quoted the
      -- discount, so honour the stored amount and treat it as tikmax's cost.
      v_discount := least(v_intent.discount_amount, (v_quote ->> 'fare')::numeric);
    end if;
  end if;
  v_quote := public.quote_with_discount(v_quote, v_discount);

  v_sale := (v_quote ->> 'fare')::numeric - v_op_discount;
  v_commission := public.round_money(v_sale * coalesce(v_operator.commission_rate, 0) / 100.0, v_trip.currency);

  insert into public.bookings (
    pnr, user_id, trip_id, travel_date, boarding_point_id, dropping_point_id,
    contact_phone, contact_email, base_fare, convenience_fee, tax, total_fare,
    payment_method, operator_id, currency, country_code, commission_rate, commission_amount,
    payment_status, payment_wallet, payment_phone, payment_reference, channel,
    buyer_name, is_cross_border, offer_id, discount_amount, operator_discount, refund_tiers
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
    v_intent.buyer_name, v_from_cc is distinct from v_to_cc,
    v_intent.offer_id, v_discount, v_op_discount, public.operator_refund_tiers(v_operator.id)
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
    raise exception 'SEAT_UNAVAILABLE';
  end;

  insert into public.operator_ledger (operator_id, booking_id, entry_type, amount, currency, note)
  values
    (v_operator.id, v_booking.id, 'SALE', v_sale, v_trip.currency, v_booking.pnr),
    (v_operator.id, v_booking.id, 'COMMISSION', -v_commission, v_trip.currency,
     'commission ' || coalesce(v_operator.commission_rate, 0) || '%');

  if v_intent.offer_id is not null and v_discount > 0 then
    insert into public.offer_redemptions (offer_id, booking_id, user_id, discount, currency)
    select v_intent.offer_id, v_booking.id, v_intent.user_id, v_discount, v_trip.currency
    where exists (select 1 from public.offers where id = v_intent.offer_id);
  end if;

  update public.payment_intents
     set status = 'CONFIRMED', provider_ref = coalesce(p_provider_ref, provider_ref),
         booking_id = v_booking.id, confirmed_at = now()
   where id = p_intent_id;

  delete from public.seat_holds where payment_intent_id = p_intent_id;

  perform public.notify(v_intent.user_id, 'BOOKING_CONFIRMED', jsonb_build_object(
    'booking_id', v_booking.id, 'pnr', v_booking.pnr, 'date', v_booking.travel_date,
    'from', (select name from public.cities where id = v_trip.from_city_id),
    'to',   (select name from public.cities where id = v_trip.to_city_id)));

  return v_booking;
end;
$$;

-- ---------------------------------------------------------------------
-- cancel_booking
--
-- Refund = the policy frozen on the ticket × what the traveller actually
-- paid for the seats (discount already off). The booking fee and VAT are
-- still not refunded.
--
-- The refund is now an obligation, not a fact: it starts PENDING and becomes
-- PROCESSED only when an administrator records the wallet transfer. Until
-- payments are live that transfer is manual, and a ticket saying "refunded"
-- before any money moved would be a lie.
-- ---------------------------------------------------------------------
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
  v_debit   numeric;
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

  v_pct := public.refund_percent_for(v_booking.refund_tiers, v_hours);
  v_refund := public.round_money(
    (v_booking.base_fare - v_booking.discount_amount) * v_pct / 100.0, v_booking.currency);
  -- The operator gives back the same share of what it was credited.
  v_debit := public.round_money(
    (v_booking.base_fare - v_booking.operator_discount) * v_pct / 100.0, v_booking.currency);

  update public.bookings
     set status = 'CANCELLED',
         cancelled_at = now(),
         refund_amount = v_refund,
         refund_percent = v_pct,
         refund_status = case when v_refund > 0 then 'PENDING'::public.refund_status end
   where id = p_booking_id
   returning * into v_booking;

  update public.booking_seats set active = false where booking_id = p_booking_id;

  if v_debit > 0 and v_booking.operator_id is not null then
    insert into public.operator_ledger (operator_id, booking_id, entry_type, amount, currency, note)
    values (v_booking.operator_id, v_booking.id, 'REFUND', -v_debit, v_booking.currency,
            v_booking.pnr || ' (' || v_pct || '%)');
  end if;

  perform public.log_audit('booking.cancel', 'booking', p_booking_id::text,
    jsonb_build_object('pnr', v_booking.pnr, 'refund', v_refund, 'percent', v_pct));

  perform public.notify(v_booking.user_id, 'BOOKING_CANCELLED', jsonb_build_object(
    'booking_id', v_booking.id, 'pnr', v_booking.pnr,
    'refund', v_refund, 'currency', v_booking.currency, 'percent', v_pct));

  return v_booking;
end;
$$;

-- ---------------------------------------------------------------------
-- reviews
-- ---------------------------------------------------------------------

/**
 * The operator's rating is the mean of its published reviews. Until it has
 * one, the rating it came in with stands — a new company should not start
 * at zero stars because nobody has travelled with it yet.
 */
create or replace function public.recompute_operator_rating(p_operator_id int)
returns void
language sql
security definer
set search_path = public
as $$
  update public.operators o
     set review_count = s.n,
         rating = case when s.n > 0 then round(s.mean, 1) else o.rating end
    from (select count(*)::int as n, avg(rating) as mean
            from public.reviews where operator_id = p_operator_id and status = 'PUBLISHED') s
   where o.id = p_operator_id;
$$;

/**
 * Rate a journey. Only the traveller who booked, only once the coach has
 * arrived, and once per ticket — a second call edits the first review unless
 * a moderator has hidden it.
 */
create or replace function public.submit_review(p_booking_id uuid, p_rating int, p_comment text default null)
returns public.reviews
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
  v_trip    public.trips%rowtype;
  v_op      int;
  v_review  public.reviews;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'INVALID_RATING';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id and user_id = auth.uid();
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;
  if v_booking.status <> 'CONFIRMED' then
    raise exception 'REVIEW_NOT_ALLOWED';
  end if;

  select * into v_trip from public.trips where id = v_booking.trip_id;
  if public.journey_departure(v_trip.id, v_booking.travel_date)
       + make_interval(mins => v_trip.duration_minutes) > now() then
    raise exception 'REVIEW_TOO_EARLY';
  end if;

  v_op := coalesce(v_booking.operator_id,
                   (select operator_id from public.buses where id = v_trip.bus_id));

  insert into public.reviews (booking_id, user_id, operator_id, trip_id, rating, comment)
  values (p_booking_id, auth.uid(), v_op, v_trip.id, p_rating, nullif(trim(coalesce(p_comment, '')), ''))
  on conflict (booking_id) do update
    set rating = excluded.rating, comment = excluded.comment
    where public.reviews.status = 'PUBLISHED'
  returning * into v_review;

  if v_review.id is null then
    raise exception 'REVIEW_LOCKED';
  end if;

  perform public.recompute_operator_rating(v_op);
  return v_review;
end;
$$;

/**
 * What travellers read about a company before booking. Authors are shown as
 * a first name and an initial: enough to feel real, not enough to find them.
 */
create or replace function public.operator_public_reviews(p_operator_id int, p_limit int default 30)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'operator_id', o.id,
    'operator_name', o.name,
    'rating', o.rating,
    'review_count', o.review_count,
    'distribution', (
      select jsonb_object_agg(s::text, (select count(*) from public.reviews r
                                          where r.operator_id = o.id and r.status = 'PUBLISHED'
                                            and r.rating = s))
      from generate_series(1, 5) s),
    'reviews', coalesce((
      select jsonb_agg(x order by x ->> 'created_at' desc) from (
        select jsonb_build_object(
          'id', r.id,
          'rating', r.rating,
          'comment', r.comment,
          'created_at', r.created_at,
          'route', fc.name || ' → ' || tc.name,
          'author', coalesce(
            nullif(split_part(trim(p.full_name), ' ', 1), '')
              || coalesce(' ' || left(nullif(split_part(trim(p.full_name), ' ', 2), ''), 1) || '.', ''),
            '—')
        ) as x
        from public.reviews r
        join public.trips t   on t.id = r.trip_id
        join public.cities fc on fc.id = t.from_city_id
        join public.cities tc on tc.id = t.to_city_id
        left join public.profiles p on p.id = r.user_id
        where r.operator_id = o.id and r.status = 'PUBLISHED'
        order by r.created_at desc
        limit least(greatest(p_limit, 1), 100)
      ) s), '[]'::jsonb)
  )
  from public.operators o
  where o.id = p_operator_id and o.status = 'APPROVED';
$$;

-- ---------------------------------------------------------------------
-- crew on a ticket
-- ---------------------------------------------------------------------

/** Who is driving this traveller's coach, once the operator has said. */
create or replace function public.booking_crew(p_booking_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', m.full_name, 'role', m.role, 'phone', m.phone
  ) order by m.role, m.full_name), '[]'::jsonb)
  from public.bookings bk
  join public.departure_crew dc on dc.trip_id = bk.trip_id and dc.travel_date = bk.travel_date
  join public.crew_members m on m.id = dc.crew_id
  where bk.id = p_booking_id
    and bk.status = 'CONFIRMED'
    and (bk.user_id = auth.uid() or public.is_admin()
         or (bk.operator_id is not null and public.has_operator_access(bk.operator_id)));
$$;
