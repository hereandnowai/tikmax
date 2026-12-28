# Database

Postgres on Supabase. Every table, function, policy and grant is in
`supabase/migrations/`, applied in filename order by the Supabase GitHub
integration on push to `main`.

**Never edit an applied migration. Add a new one.**

## The migration series

| File | What it does |
|---|---|
| `20260914120000_schema.sql` | Original single-market schema: profiles, cities, operators, buses, trips, points, bookings, seat holds |
| `20260914120100_policies.sql` | First pass at RLS |
| `20260914120200_functions.sql` | First pass at the booking RPCs |
| `20260914120300_seed_catalog.sql` | Original catalogue (retired by the tikmax seed) |
| `20260914120400_grants.sql` | Data API grants |
| `20260914130000_fictional_operators.sql` | Renamed seeded operators |
| **`20260919100000_tikmax_geography.sql`** | `countries`; cities scoped to a country; currency, VAT and booking fee per market; rest stops; arrival windows |
| **`20260919100100_tikmax_roles.sql`** | `user_role`, operator tenancy and vetting, `operator_members`, `audit_log`, `platform_settings`, the authority helpers |
| **`20260919100200_tikmax_payments.sql`** | `payment_intents`, `operator_ledger`, manifest columns, commission columns |
| **`20260919100300_tikmax_functions.sql`** | The booking engine: quoting, availability, holds, intents, confirmation, cancellation |
| **`20260919100400_tikmax_operations.sql`** | Operator and administrator RPCs, seat-layout generation |
| **`20260919100500_tikmax_policies.sql`** | RLS and grants for everything above |
| **`20260919100600_tikmax_seed_network.sql`** | 184 cities across 23 countries, placeholder operators, pilot routes |
| **`20260923100000_tikmax_marketplace_schema.sql`** | Promo codes and redemptions, reviews, crew and departure assignments, notifications and broadcasts, per-operator cancellation policy, refund lifecycle columns on bookings |
| **`20260923100100_tikmax_marketplace_engine.sql`** | Redefines `initiate_payment` (promo code, traveller validation, ladies-only seats), `confirm_payment` (discount, frozen policy, notification) and `cancel_booking` (policy tiers, refund as a pending obligation); traveller RPCs for offers, reviews, crew and the inbox |
| **`20260923100200_tikmax_marketplace_backoffice.sql`** | Operator RPCs for crew, codes, policy, reviews and reports; admin RPCs for bookings, payments, refunds, trips, cities, countries, settings, moderation, broadcasts and reports; every grant for the above |

## The security model in one paragraph

Clients have `SELECT` on catalogue and on rows they own, and no `INSERT`,
`UPDATE` or `DELETE` on anything that matters. Every write goes through a
`SECURITY DEFINER` function that checks authority on its first line. RLS is the
second wall, not the only one.

The single most important statement in the whole series is in the policies
migration:

```sql
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_url, preferred_language, country_code, phone_country)
  on public.profiles to authenticated;
```

`role` is absent by design. With RLS alone,
`update profiles set role = 'ADMIN' where id = auth.uid()` would have been a
valid statement for any signed-in user.

`audit_log` has no insert, update or delete policy for any API role. It is
written by `log_audit()` as the definer and read by administrators, so an
administrator cannot edit their own trail.

**Supabase grants EXECUTE on every new function to `anon` and
`authenticated` by default.** A migration that adds functions must therefore
re-apply the default-deny and revoke its internal helpers explicitly — the
marketplace back-office migration does both, and also revokes `log_audit`,
`notify`, `quote_fare` and the other internals that earlier migrations relied
on the default to leave unexposed. Functions that RLS policies call
(`is_admin`, `has_operator_access`, …) must stay granted to `authenticated`.

## Concurrency

The product's core claim is that a seat cannot be sold twice. Three mechanisms,
in order:

1. **Advisory lock.** Every write to a journey takes
   `pg_advisory_xact_lock(hashtext(trip || ':' || date))`, so two sales of the
   same seat serialise.
2. **Partial unique index.**
   `booking_seats_unique_active on (trip_id, travel_date, seat_id) where active`
   is the backstop if the lock is ever bypassed. `confirm_payment` catches the
   `unique_violation` and turns it into `SEAT_UNAVAILABLE`.
3. **Idempotency.** `confirm_payment` is keyed on the provider's own reference.
   A replayed webhook returns the booking that already exists.

## Money

Currency, VAT rate and booking fee are columns on `public.countries`, not
constants. `currency_minor_units()` and `round_money()` know that XOF and XAF
have no minor unit and TND has three; `src/lib/money.ts` mirrors them, and
`__tests__/fare.test.ts` pins the two together with values taken from running
the SQL.

`quote_fare()` is the authority on price. `confirm_payment` recomputes it at
confirmation rather than trusting the total stored on the intent — if a fare
changed between initiation and confirmation, we want to know.

### Promo codes

An offer is funded either by tikmax (`operator_id` null) or by one operator.
The discount comes off the seat fare; VAT is then charged on the discounted
fare; the booking fee is untouched (`quote_with_discount`). The ledger credits
the operator the seat fare **less the part of the discount it funded**, and
commission is taken on that same figure — a tikmax code costs the operator
nothing. `bookings.operator_discount` freezes that split so settlement never
depends on the offer row still existing.

Usage limits count confirmed redemptions *and* live payment intents, so the
last redemption of a code cannot be started by fifty people at once. A code
switched off while someone is paying is still honoured: they were debited the
discounted amount.

### Cancellation and refunds

Each operator may set its own policy (`operators.refund_tiers`, null means the
platform default in `platform_settings`). **The policy in force at the moment of
sale is copied onto the booking** and is what `cancel_booking` applies — an
operator tightening its terms cannot change what an existing ticket was sold
under. `src/lib/refund.ts` mirrors `refund_percent_for()` and
`validate_refund_tiers()` for previews, and `__tests__/refund.test.ts` pins them.

A refund is the ticket's percentage of what the traveller paid for the seats
(fare minus discount). The operator is debited the same percentage of what it
was credited. A cancellation now leaves `refund_status = 'PENDING'`; an
administrator records the wallet transfer's reference with
`admin_process_refund`, which is when `payment_status` becomes `REFUNDED` and
the traveller is notified. Tickets cancelled before this migration were
back-filled as `PROCESSED`.

## Testing a migration before you push

Nothing catches a broken migration like applying it. Against a throwaway
Postgres:

```bash
export PATH="/opt/homebrew/opt/postgresql@14/bin:$PATH"
SOCK=/tmp/tkx-pg; mkdir -p "$SOCK"
DD=$(mktemp -d)/pgdata
initdb -D "$DD" -U postgres --encoding=UTF8 --locale=C
pg_ctl -D "$DD" -o "-p 55432 -k $SOCK" -l "$DD/server.log" start
createdb -h "$SOCK" -p 55432 -U postgres tkx
```

Supabase provides an `auth` schema and three roles that a bare Postgres does
not, so stub them first:

```sql
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
```

Then apply everything in order:

```bash
for f in supabase/migrations/*.sql; do
  psql -h "$SOCK" -p 55432 -U postgres -d tkx -q -v ON_ERROR_STOP=1 -f "$f" \
    && echo "PASS $(basename $f)" || { echo "FAIL $(basename $f)"; break; }
done
```

To act as a signed-in user, set the claim the stub reads:

```sql
insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111','a@example.com');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select * from public.search_trips(
  (select id from public.cities where country_code='CI' and slug='abidjan'),
  (select id from public.cities where country_code='CI' and slug='yamoussoukro'),
  current_date + 1);
```

## Two traps

**`ALTER TYPE ... ADD VALUE` cannot be used in the transaction that adds it**,
and each migration file is one transaction. The `MINIBUS` bus type is therefore
added in the geography migration and first used in the seed migration, several
files later. Moving that line into the file that uses it fails at deploy time.

**A bare enum literal in a `CASE` resolves to `text`**, which is not implicitly
castable to an enum column. Write
`(case when … then 'PENDING' else 'PUSHED' end)::public.payment_status`.

## What the marketplace migrations were tested with

Applied as a series against a throwaway Postgres (recipe above), then driven
as a traveller, an operator and an administrator: 43 expected refusals
(ladies-only seat to a man, bad age, reused and exhausted codes, non-monotonic
refund policies, expired licences, a driver on two overlapping departures,
reviews before arrival or of a cancelled ticket, a traveller calling admin
RPCs, a signed-in user calling `log_audit` or `notify`, `anon` calling
anything) and the money paths checked to the franc — a tikmax code and an
operator code, each through sale, cancellation, refund and the settlement
report.

## Operational tasks

`expire_stale_intents()` releases seats behind abandoned checkouts. It is
revoked from every API role and is meant to run from `pg_cron` every minute:

```sql
select cron.schedule('tikmax-expire-intents', '* * * * *', 'select public.expire_stale_intents()');
```

Without it, expired holds are still filtered out of every availability query —
`unavailable_seats()` checks `expires_at > now()` — so nothing is ever sold
twice. The job only keeps the tables tidy.
