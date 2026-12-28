-- =====================================================================
-- redBus clone — RPC functions
-- Migration 3 of 5. All functions run as the definer so they can
-- write to bookings/seat_holds even though clients have no insert policy.
-- All times are treated as India Standard Time.
-- =====================================================================

-- Departure instant for a journey, in IST.
create or replace function public.journey_departure(p_trip_id int, p_date date)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select ((p_date + t.departure_time) at time zone 'Asia/Kolkata')
  from public.trips t where t.id = p_trip_id;
$$;

-- Look up a seat's kind ("seater"/"sleeper") inside a bus layout.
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

-- Per-seat fare rule, shared by book_seats. Mirrored in src/lib/fare.ts.
create or replace function public.seat_fare(p_base numeric, p_multiplier numeric, p_kind text)
returns numeric
language sql
immutable
as $$
  select case when p_kind = 'sleeper' then round(p_base * p_multiplier) else round(p_base) end;
$$;

-- ---------------------------------------------------------------------
-- search_trips: list of buses for a route and date, with live availability
-- ---------------------------------------------------------------------
create or replace function public.search_trips(p_from int, p_to int, p_date date)
returns table (
  trip_id            int,
  operator_name      text,
  rating             numeric,
  bus_name           text,
  bus_type           public.bus_type,
  amenities          text[],
  departure_time     time,
  arrival_time       timestamptz,
  duration_minutes   int,
  base_fare          numeric,
  sleeper_multiplier numeric,
  seats_available    int,
  total_seats        int
)
language sql
stable
security definer
set search_path = public
as $$
  select
    t.id,
    o.name,
    o.rating,
    b.name,
    b.bus_type,
    b.amenities,
    t.departure_time,
    public.journey_departure(t.id, p_date) + make_interval(mins => t.duration_minutes),
    t.duration_minutes,
    t.base_fare,
    t.sleeper_multiplier,
    b.total_seats
      - (select count(*)::int from public.booking_seats bs
          where bs.trip_id = t.id and bs.travel_date = p_date and bs.active)
      - (select count(*)::int from public.seat_holds h
          where h.trip_id = t.id and h.travel_date = p_date
            and h.expires_at > now() and h.user_id is distinct from auth.uid()),
    b.total_seats
  from public.trips t
  join public.buses b on b.id = t.bus_id
  join public.operators o on o.id = b.operator_id
  where t.active
    and t.from_city_id = p_from
    and t.to_city_id = p_to
  order by t.departure_time;
$$;

-- ---------------------------------------------------------------------
-- get_trip_seats: everything the seat picker screen needs in one call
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
      'base_fare', t.base_fare,
      'sleeper_multiplier', t.sleeper_multiplier,
      'bus_name', b.name,
      'bus_type', b.bus_type,
      'operator_name', o.name,
      'rating', o.rating,
      'amenities', b.amenities,
      'from_city', (select name from public.cities where id = t.from_city_id),
      'to_city',   (select name from public.cities where id = t.to_city_id)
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
      from public.dropping_points dp where dp.trip_id = t.id), '[]'::jsonb)
  )
  from public.trips t
  join public.buses b on b.id = t.bus_id
  join public.operators o on o.id = b.operator_id
  where t.id = p_trip_id;
$$;

-- ---------------------------------------------------------------------
-- hold_seats: reserve seats for 10 minutes while the user pays
-- ---------------------------------------------------------------------
create or replace function public.hold_seats(p_trip_id int, p_date date, p_seat_ids text[])
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user     uuid := auth.uid();
  v_expires  timestamptz := now() + interval '10 minutes';
  v_clash    text;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  -- One writer per journey at a time.
  perform pg_advisory_xact_lock(hashtext(p_trip_id::text || ':' || p_date::text));

  delete from public.seat_holds where expires_at <= now();

  select seat_id into v_clash
  from (
    select bs.seat_id from public.booking_seats bs
      where bs.trip_id = p_trip_id and bs.travel_date = p_date and bs.active
        and bs.seat_id = any (p_seat_ids)
    union all
    select h.seat_id from public.seat_holds h
      where h.trip_id = p_trip_id and h.travel_date = p_date
        and h.user_id <> v_user and h.seat_id = any (p_seat_ids)
  ) x
  limit 1;

  if v_clash is not null then
    raise exception 'SEAT_UNAVAILABLE: %', v_clash;
  end if;

  -- Drop any previous holds this user had on this journey, then hold the new set.
  delete from public.seat_holds where trip_id = p_trip_id and travel_date = p_date and user_id = v_user;

  insert into public.seat_holds (trip_id, travel_date, seat_id, user_id, expires_at)
  select p_trip_id, p_date, s, v_user, v_expires from unnest(p_seat_ids) s;

  return v_expires;
end;
$$;

-- ---------------------------------------------------------------------
-- book_seats: atomic booking. Fares are computed here, never trusted from the client.
-- p_seats = [{ "seat_id": "L1", "name": "Asha", "age": 29, "gender": "F" }, ...]
-- ---------------------------------------------------------------------
create or replace function public.book_seats(
  p_trip_id           int,
  p_date              date,
  p_seats             jsonb,
  p_boarding_point_id int,
  p_dropping_point_id int,
  p_contact_phone     text,
  p_contact_email     text,
  p_payment_method    text
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user        uuid := auth.uid();
  v_trip        public.trips%rowtype;
  v_layout      jsonb;
  v_seat_ids    text[];
  v_clash       text;
  v_booking     public.bookings;
  v_seat        jsonb;
  v_seat_fare   numeric;
  v_base        numeric := 0;
  v_count       int;
  v_fee         numeric;
  v_tax         numeric;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_trip from public.trips where id = p_trip_id and active;
  if not found then
    raise exception 'TRIP_NOT_FOUND';
  end if;
  if p_date < current_date then
    raise exception 'DATE_IN_PAST';
  end if;

  select layout into v_layout from public.buses where id = v_trip.bus_id;

  select array_agg(s ->> 'seat_id') into v_seat_ids from jsonb_array_elements(p_seats) s;
  v_count := coalesce(array_length(v_seat_ids, 1), 0);
  if v_count < 1 or v_count > 6 then
    raise exception 'INVALID_SEAT_COUNT';
  end if;

  if not exists (select 1 from public.boarding_points where id = p_boarding_point_id and trip_id = p_trip_id)
     or not exists (select 1 from public.dropping_points where id = p_dropping_point_id and trip_id = p_trip_id) then
    raise exception 'INVALID_POINT';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_trip_id::text || ':' || p_date::text));
  delete from public.seat_holds where expires_at <= now();

  select seat_id into v_clash
  from (
    select bs.seat_id from public.booking_seats bs
      where bs.trip_id = p_trip_id and bs.travel_date = p_date and bs.active and bs.seat_id = any (v_seat_ids)
    union all
    select h.seat_id from public.seat_holds h
      where h.trip_id = p_trip_id and h.travel_date = p_date and h.user_id <> v_user and h.seat_id = any (v_seat_ids)
  ) x limit 1;
  if v_clash is not null then
    raise exception 'SEAT_UNAVAILABLE: %', v_clash;
  end if;

  -- Server-side fare: sleeper berths cost base_fare × multiplier, seats cost base_fare.
  for v_seat in select * from jsonb_array_elements(p_seats) loop
    if public.seat_kind(v_layout, v_seat ->> 'seat_id') is null then
      raise exception 'UNKNOWN_SEAT: %', v_seat ->> 'seat_id';
    end if;
    v_base := v_base + public.seat_fare(v_trip.base_fare, v_trip.sleeper_multiplier,
                                        public.seat_kind(v_layout, v_seat ->> 'seat_id'));
  end loop;
  v_fee := 30 * v_count;
  v_tax := round(v_base * 0.05);

  insert into public.bookings (
    pnr, user_id, trip_id, travel_date, boarding_point_id, dropping_point_id,
    contact_phone, contact_email, base_fare, convenience_fee, tax, total_fare, payment_method
  ) values (
    'RB' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
    v_user, p_trip_id, p_date, p_boarding_point_id, p_dropping_point_id,
    p_contact_phone, p_contact_email, v_base, v_fee, v_tax, v_base + v_fee + v_tax, p_payment_method
  ) returning * into v_booking;

  begin
    for v_seat in select * from jsonb_array_elements(p_seats) loop
      v_seat_fare := public.seat_fare(v_trip.base_fare, v_trip.sleeper_multiplier,
                                      public.seat_kind(v_layout, v_seat ->> 'seat_id'));
      insert into public.booking_seats (booking_id, trip_id, travel_date, seat_id, passenger_name, age, gender, fare)
      values (v_booking.id, p_trip_id, p_date, v_seat ->> 'seat_id', v_seat ->> 'name',
              (v_seat ->> 'age')::int, v_seat ->> 'gender', v_seat_fare);
    end loop;
  exception when unique_violation then
    -- Belt and braces: the partial unique index caught a race the lock did not.
    raise exception 'SEAT_UNAVAILABLE';
  end;

  delete from public.seat_holds where trip_id = p_trip_id and travel_date = p_date and user_id = v_user;

  return v_booking;
end;
$$;

-- ---------------------------------------------------------------------
-- cancel_booking: refund slab by hours left to departure. Mirrored in src/lib/refund.ts.
--   >= 48h: 90%   24–48h: 75%   12–24h: 50%   < 12h: 0%
-- Refund applies to the seat fare only; convenience fee and tax are not refunded.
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
  v_user     uuid := auth.uid();
  v_booking  public.bookings;
  v_hours    numeric;
  v_pct      int;
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id and user_id = v_user for update;
  if not found then
    raise exception 'BOOKING_NOT_FOUND';
  end if;
  if v_booking.status = 'CANCELLED' then
    raise exception 'ALREADY_CANCELLED';
  end if;

  v_hours := extract(epoch from (public.journey_departure(v_booking.trip_id, v_booking.travel_date) - now())) / 3600;
  if v_hours <= 0 then
    raise exception 'ALREADY_DEPARTED';
  end if;
  v_pct := public.refund_percent(v_hours);

  update public.bookings
     set status = 'CANCELLED',
         cancelled_at = now(),
         refund_amount = round(base_fare * v_pct / 100.0)
   where id = p_booking_id
   returning * into v_booking;

  update public.booking_seats set active = false where booking_id = p_booking_id;

  return v_booking;
end;
$$;

-- ---------------------------------------------------------------------
-- grants: only signed-in users may call the RPCs
-- ---------------------------------------------------------------------
revoke execute on function public.search_trips(int, int, date)                 from public, anon;
revoke execute on function public.get_trip_seats(int, date)                    from public, anon;
revoke execute on function public.hold_seats(int, date, text[])                from public, anon;
revoke execute on function public.book_seats(int, date, jsonb, int, int, text, text, text) from public, anon;
revoke execute on function public.cancel_booking(uuid)                         from public, anon;
grant execute on function public.search_trips(int, int, date)                 to authenticated;
grant execute on function public.get_trip_seats(int, date)                    to authenticated;
grant execute on function public.hold_seats(int, date, text[])                to authenticated;
grant execute on function public.book_seats(int, date, jsonb, int, int, text, text, text) to authenticated;
grant execute on function public.cancel_booking(uuid)                         to authenticated;
