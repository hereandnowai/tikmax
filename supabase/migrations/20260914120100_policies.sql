-- =====================================================================
-- redBus clone — row level security
-- Migration 2 of 5.
-- =====================================================================

alter table public.profiles        enable row level security;
alter table public.cities          enable row level security;
alter table public.operators       enable row level security;
alter table public.buses           enable row level security;
alter table public.trips           enable row level security;
alter table public.boarding_points enable row level security;
alter table public.dropping_points enable row level security;
alter table public.bookings        enable row level security;
alter table public.booking_seats   enable row level security;
alter table public.seat_holds      enable row level security;

-- profiles: read and update your own row only
create policy "profiles: read own"   on public.profiles for select to authenticated using (id = auth.uid());
create policy "profiles: update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- catalog: readable by any signed-in user
create policy "cities: read"          on public.cities          for select to authenticated using (true);
create policy "operators: read"       on public.operators       for select to authenticated using (true);
create policy "buses: read"           on public.buses           for select to authenticated using (true);
create policy "trips: read"           on public.trips           for select to authenticated using (true);
create policy "boarding_points: read" on public.boarding_points for select to authenticated using (true);
create policy "dropping_points: read" on public.dropping_points for select to authenticated using (true);

-- bookings: read your own. No insert/update policy on purpose:
-- writes happen only through the SECURITY DEFINER functions in 03_functions.sql.
create policy "bookings: read own" on public.bookings
  for select to authenticated using (user_id = auth.uid());

create policy "booking_seats: read own" on public.booking_seats
  for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id and b.user_id = auth.uid()));

create policy "seat_holds: read own" on public.seat_holds
  for select to authenticated using (user_id = auth.uid());
