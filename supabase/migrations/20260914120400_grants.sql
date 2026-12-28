-- =====================================================================
-- redBus clone — explicit Data API grants
-- Migration 5 of 5. Makes the app work even when the Supabase project was
-- created with "Automatically expose new tables" turned OFF.
-- Row level security (migration 2) still decides which rows each user sees.
-- =====================================================================

grant usage on schema public to anon, authenticated;

-- catalog: read-only for signed-in users
grant select on public.cities, public.operators, public.buses, public.trips,
                public.boarding_points, public.dropping_points
  to authenticated;

-- own profile: read and edit name/phone
grant select, update on public.profiles to authenticated;

-- own bookings and holds: read only (writes go through SECURITY DEFINER functions)
grant select on public.bookings, public.booking_seats, public.seat_holds to authenticated;
