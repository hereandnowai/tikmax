-- =====================================================================
-- tikmax — row level security and grants
--
-- The model in one paragraph: clients have SELECT on catalogue and on rows
-- they own, and no INSERT, UPDATE or DELETE on anything that matters. Every
-- write goes through a SECURITY DEFINER function that checks authority first.
-- RLS is the second wall, not the only one — if a function is ever called with
-- the wrong arguments, these policies still stop the read.
--
-- The single most important statement in this file is the column-level UPDATE
-- grant on `profiles`: it omits `role`, so a traveller with a valid JWT cannot
-- write themselves into the administration console.
-- =====================================================================

alter table public.countries         enable row level security;
alter table public.rest_stops        enable row level security;
alter table public.operator_members  enable row level security;
alter table public.operator_ledger   enable row level security;
alter table public.payment_intents   enable row level security;
alter table public.audit_log         enable row level security;
alter table public.platform_settings enable row level security;

-- ---------------------------------------------------------------------
-- catalogue: readable by any signed-in user
-- ---------------------------------------------------------------------
create policy "countries: read" on public.countries
  for select to authenticated using (active);

create policy "rest_stops: read" on public.rest_stops
  for select to authenticated using (true);

-- Replace the blanket catalogue reads with ones that respect vetting: an
-- unapproved or suspended company's fleet and routes are invisible to
-- travellers, visible to the company itself, and visible to admins.
drop policy if exists "operators: read" on public.operators;
create policy "operators: read approved" on public.operators
  for select to authenticated
  using (
    status = 'APPROVED'
    or owner_id = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.operator_members m
                where m.operator_id = id and m.user_id = auth.uid())
  );

drop policy if exists "buses: read" on public.buses;
create policy "buses: read" on public.buses
  for select to authenticated
  using (
    public.has_operator_access(operator_id)
    or exists (select 1 from public.operators o where o.id = operator_id and o.status = 'APPROVED')
  );

drop policy if exists "trips: read" on public.trips;
create policy "trips: read" on public.trips
  for select to authenticated
  using (
    exists (
      select 1 from public.buses b join public.operators o on o.id = b.operator_id
      where b.id = bus_id and (o.status = 'APPROVED' or public.has_operator_access(o.id))
    )
  );

-- ---------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------
drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- The USING and WITH CHECK clauses keep a traveller on their own row; the
-- column grant below is what stops them editing their role on it.
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------
-- bookings: mine, or my company's departures, or everything if admin
-- ---------------------------------------------------------------------
drop policy if exists "bookings: read own" on public.bookings;
create policy "bookings: read own or operator" on public.bookings
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or (operator_id is not null and operator_id = public.current_operator_id())
  );

drop policy if exists "booking_seats: read own" on public.booking_seats;
create policy "booking_seats: read own or operator" on public.booking_seats
  for select to authenticated
  using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_id
        and (b.user_id = auth.uid()
             or public.is_admin()
             or (b.operator_id is not null and b.operator_id = public.current_operator_id()))
    )
  );

-- ---------------------------------------------------------------------
-- holds and payment intents: strictly the traveller's own
-- ---------------------------------------------------------------------
drop policy if exists "seat_holds: read own" on public.seat_holds;
create policy "seat_holds: read own" on public.seat_holds
  for select to authenticated using (user_id = auth.uid());

create policy "payment_intents: read own" on public.payment_intents
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------
-- operator back office
-- ---------------------------------------------------------------------
create policy "operator_members: read own company" on public.operator_members
  for select to authenticated
  using (user_id = auth.uid() or public.has_operator_access(operator_id));

create policy "operator_ledger: read own company" on public.operator_ledger
  for select to authenticated using (public.has_operator_access(operator_id));

-- ---------------------------------------------------------------------
-- audit log: admins read, nobody writes through the API
--
-- There is deliberately no INSERT, UPDATE or DELETE policy on this table for
-- any role. `log_audit()` writes to it as the definer; an administrator can
-- read the log but cannot edit their own trail.
-- ---------------------------------------------------------------------
create policy "audit_log: admin read" on public.audit_log
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- platform settings: everyone reads, only an RPC writes
-- ---------------------------------------------------------------------
create policy "platform_settings: read" on public.platform_settings
  for select to authenticated using (true);

-- =====================================================================
-- GRANTS
-- =====================================================================

grant usage on schema public to anon, authenticated;

grant select on
  public.countries, public.cities, public.operators, public.buses, public.trips,
  public.boarding_points, public.dropping_points, public.rest_stops,
  public.platform_settings
to authenticated;

grant select on
  public.bookings, public.booking_seats, public.seat_holds,
  public.payment_intents, public.operator_members, public.operator_ledger,
  public.audit_log
to authenticated;

grant select on public.profiles to authenticated;

-- The crux. Revoke the table-wide UPDATE inherited from the original schema
-- and re-grant only the columns a person may edit about themselves. `role`,
-- `is_active` and `id` are absent by design: with RLS alone, `update profiles
-- set role = 'ADMIN' where id = auth.uid()` would have been a valid statement
-- for any signed-in user.
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_url, preferred_language, country_code, phone_country)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- function execution
--
-- Default-deny: nothing in public is callable by anon, and only the listed
-- functions are callable by a signed-in user. The internal helpers
-- (log_audit, quote_fare, unavailable_seats, expire_stale_intents) are not
-- granted — they run as part of the functions above, not on their own.
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;

grant execute on function
  public.search_trips(int, int, date),
  public.get_trip_seats(int, date),
  public.hold_seats(int, date, text[]),
  public.initiate_payment(int, date, jsonb, int, int, text, text, text, text, text),
  public.confirm_payment(uuid, text),
  public.fail_payment(uuid, text),
  public.cancel_booking(uuid)
to authenticated;

grant execute on function
  public.operator_apply(jsonb),
  public.operator_me(),
  public.operator_dashboard(),
  public.operator_buses(),
  public.operator_upsert_bus(int, text, public.bus_type, text, int, int, text[]),
  public.operator_delete_bus(int),
  public.operator_trips(),
  public.operator_upsert_trip(int, int, int, int, time, int, numeric, jsonb, numeric, int, boolean),
  public.operator_set_trip_active(int, boolean),
  public.operator_manifest(int, date),
  public.operator_check_in(int, boolean)
to authenticated;

grant execute on function
  public.admin_dashboard(),
  public.admin_list_operators(public.operator_status, text),
  public.admin_review_operator(int, text, text),
  public.admin_set_commission(int, numeric),
  public.admin_list_users(text, public.user_role),
  public.admin_set_user_role(uuid, public.user_role),
  public.admin_audit(int)
to authenticated;

-- Read-only helpers the client uses for display.
grant execute on function
  public.refund_percent(numeric),
  public.currency_minor_units(char),
  public.round_money(numeric, char),
  public.journey_departure(int, date),
  public.trip_is_cross_border(int),
  public.current_user_role(),
  public.is_admin(),
  public.current_operator_id()
to authenticated;

-- Maintenance: called by pg_cron or an edge function running as the service
-- role, never by a client.
revoke execute on function public.expire_stale_intents() from public, anon, authenticated;
