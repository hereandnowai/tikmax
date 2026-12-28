-- =====================================================================
-- redBus clone — schema
-- Migration 1 of 5.
-- =====================================================================

create type public.bus_type as enum (
  'AC_SEATER', 'NON_AC_SEATER', 'AC_SLEEPER', 'NON_AC_SLEEPER', 'AC_SEMI_SLEEPER'
);

create type public.booking_status as enum ('CONFIRMED', 'CANCELLED');

-- ---------------------------------------------------------------------
-- profiles: one row per auth user, filled by trigger on sign-up
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  email       text,
  phone       text,
  avatar_url  text,
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.email,
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- catalog
-- ---------------------------------------------------------------------
create table public.cities (
  id     serial primary key,
  name   text not null,
  state  text not null,
  slug   text not null unique
);

create table public.operators (
  id           serial primary key,
  name         text not null,
  rating       numeric(2,1) not null default 4.0,
  brand_color  text not null default '#D84E55',
  amenities    text[] not null default '{}'
);

-- layout jsonb shape:
-- { "decks": [ { "key": "lower"|"upper", "rows": n, "cols": n,
--                "seats": [ { "id": "L1", "row": 0, "col": 0,
--                             "kind": "seater"|"sleeper", "rowSpan": 1|2, "ladies": false } ] } ],
--   "aisleCols": [2] }
create table public.buses (
  id           serial primary key,
  operator_id  int not null references public.operators (id),
  name         text not null,
  bus_type     public.bus_type not null,
  layout       jsonb not null,
  total_seats  int not null,
  amenities    text[] not null default '{}'
);

-- A trip runs every day. A concrete journey is (trip_id, travel_date).
create table public.trips (
  id                  serial primary key,
  bus_id              int not null references public.buses (id),
  from_city_id        int not null references public.cities (id),
  to_city_id          int not null references public.cities (id),
  departure_time      time not null,
  duration_minutes    int not null,
  base_fare           numeric(8,2) not null,
  sleeper_multiplier  numeric(3,2) not null default 1.35,
  active              boolean not null default true,
  check (from_city_id <> to_city_id)
);
create index trips_route_idx on public.trips (from_city_id, to_city_id) where active;

create table public.boarding_points (
  id              serial primary key,
  trip_id         int not null references public.trips (id) on delete cascade,
  name            text not null,
  address         text not null,
  offset_minutes  int not null default 0
);

create table public.dropping_points (
  id              serial primary key,
  trip_id         int not null references public.trips (id) on delete cascade,
  name            text not null,
  address         text not null,
  offset_minutes  int not null default 0
);

-- ---------------------------------------------------------------------
-- bookings
-- ---------------------------------------------------------------------
create table public.bookings (
  id                 uuid primary key default gen_random_uuid(),
  pnr                text not null unique,
  user_id            uuid not null references public.profiles (id),
  trip_id            int not null references public.trips (id),
  travel_date        date not null,
  boarding_point_id  int not null references public.boarding_points (id),
  dropping_point_id  int not null references public.dropping_points (id),
  contact_phone      text not null,
  contact_email      text not null,
  base_fare          numeric(10,2) not null,
  convenience_fee    numeric(10,2) not null,
  tax                numeric(10,2) not null,
  total_fare         numeric(10,2) not null,
  payment_method     text not null,
  status             public.booking_status not null default 'CONFIRMED',
  cancelled_at       timestamptz,
  refund_amount      numeric(10,2),
  created_at         timestamptz not null default now()
);
create index bookings_user_idx on public.bookings (user_id, travel_date desc);

create table public.booking_seats (
  id              serial primary key,
  booking_id      uuid not null references public.bookings (id) on delete cascade,
  trip_id         int not null references public.trips (id),
  travel_date     date not null,
  seat_id         text not null,
  passenger_name  text not null,
  age             int not null check (age between 1 and 120),
  gender          text not null check (gender in ('M', 'F', 'O')),
  fare            numeric(10,2) not null,
  active          boolean not null default true
);

-- The database-level guarantee against double booking: while a seat is
-- active for a given journey, nobody else can insert the same seat.
create unique index booking_seats_unique_active
  on public.booking_seats (trip_id, travel_date, seat_id)
  where active;

-- Short-lived holds while a user is on the payment screen.
create table public.seat_holds (
  id           serial primary key,
  trip_id      int not null references public.trips (id),
  travel_date  date not null,
  seat_id      text not null,
  user_id      uuid not null references public.profiles (id),
  expires_at   timestamptz not null,
  unique (trip_id, travel_date, seat_id)
);
