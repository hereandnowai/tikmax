-- =====================================================================
-- tikmax — bookings, mobile money and the passenger manifest
--
-- Three things change from a card-first booking model:
--
--  1. Mobile money is asynchronous. A traveller is sent a push, walks to find
--     signal, enters a PIN, and the confirmation arrives seconds or minutes
--     later. So the seat is held by a `payment_intent` first and the booking
--     row is only written once money is confirmed. A booking in this schema is
--     always paid — there is no such thing as a half-booked seat.
--
--  2. The provider calls us back, sometimes more than once. `payments` is a
--     ledger keyed on the provider's own reference, so a webhook replay is a
--     no-op rather than a double charge.
--
--  3. Cross-border journeys need a passenger manifest with an identity
--     document (ECOWAS/WARSO). Those columns live on booking_seats because the
--     obligation is per traveller, not per ticket.
-- =====================================================================

create type public.payment_status as enum (
  'PENDING',    -- intent created, nothing sent yet
  'PUSHED',     -- request delivered to the traveller's handset
  'CONFIRMED',  -- provider confirmed the debit
  'FAILED',     -- declined, wrong PIN, insufficient balance
  'EXPIRED',    -- traveller never answered, hold released
  'REFUNDED'
);

create type public.sales_channel as enum ('APP', 'COUNTER');
create type public.id_document_type as enum ('CNI', 'PASSPORT', 'RESIDENCE_PERMIT');

-- ---------------------------------------------------------------------
-- bookings
-- ---------------------------------------------------------------------
alter table public.bookings
  -- Denormalised from the trip so a ticket stays readable even if a route is
  -- later withdrawn, and so an operator can be billed without a five-table join.
  add column operator_id int references public.operators (id),
  add column currency char(3) not null default 'XOF',
  add column country_code char(2) references public.countries (code),

  -- tikmax's cut, computed server-side at sale time from the operator's rate.
  -- Frozen on the row: changing the rate later must not rewrite history.
  add column commission_rate numeric(5,2) not null default 0,
  add column commission_amount numeric(12,3) not null default 0,

  add column payment_status public.payment_status not null default 'CONFIRMED',
  add column payment_wallet text,
  -- Wallet number that paid. Kept for reconciliation and refunds.
  add column payment_phone text,
  add column payment_reference text,

  add column channel public.sales_channel not null default 'APP',
  -- Set when a counter clerk sold the ticket, so cash sales are attributable.
  add column sold_by uuid references public.profiles (id),

  -- "Payer pour autrui": the person paying is routinely not the person
  -- travelling. Both identities are captured from the first booking screen.
  add column buyer_name text,
  add column is_cross_border boolean not null default false,

  add column updated_at timestamptz not null default now();

create trigger bookings_touch before update on public.bookings
  for each row execute function public.touch_updated_at();

create index bookings_operator_idx on public.bookings (operator_id, travel_date desc);
create index bookings_trip_date_idx on public.bookings (trip_id, travel_date) where status = 'CONFIRMED';
create unique index bookings_payment_reference_key on public.bookings (payment_reference)
  where payment_reference is not null;

-- ---------------------------------------------------------------------
-- booking_seats: per-traveller manifest fields
-- ---------------------------------------------------------------------
alter table public.booking_seats
  add column id_document_type public.id_document_type,
  add column id_document_number text,
  -- Boarding check-in, done by the operator at the gare routière.
  add column boarded_at timestamptz,
  add column boarded_by uuid references public.profiles (id);

-- ---------------------------------------------------------------------
-- payment_intents: the asynchronous half of a mobile-money sale
--
-- One row per attempt to collect. It owns the seat hold for its lifetime; when
-- it is confirmed it becomes a booking, and when it expires the hold goes with
-- it. `provider_ref` is unique so a replayed callback cannot create a second.
-- ---------------------------------------------------------------------
create table public.payment_intents (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  trip_id        int  not null references public.trips (id),
  travel_date    date not null,
  seat_ids       text[] not null check (array_length(seat_ids, 1) between 1 and 6),
  amount         numeric(12,3) not null check (amount >= 0),
  currency       char(3) not null,
  wallet         text not null,
  -- National digits of the wallet being debited.
  payer_phone    text not null,

  -- The whole booking, parked until the money lands. Holding it here rather
  -- than in the client means a traveller who loses signal mid-payment gets the
  -- ticket they paid for when the callback finally arrives, without the app
  -- having to be open. Shape:
  --   [{ "seat_id": "12", "name": "...", "age": 34, "gender": "F",
  --      "id_document_type": "CNI", "id_document_number": "..." }, ...]
  passengers     jsonb not null default '[]'::jsonb,
  boarding_point_id int not null references public.boarding_points (id),
  dropping_point_id int not null references public.dropping_points (id),
  contact_phone  text not null,
  contact_email  text,
  -- Set when the person paying is not the person travelling.
  buyer_name     text,
  status         public.payment_status not null default 'PENDING',
  -- The provider's own transaction id. Unique, so a replayed webhook is a no-op.
  provider_ref   text,
  -- Short human code a traveller reads out at a counter to pay in cash.
  counter_code   text,
  failure_reason text,
  -- Everything the provider sent us, for reconciliation and dispute handling.
  provider_payload jsonb not null default '{}'::jsonb,
  booking_id     uuid references public.bookings (id) on delete set null,
  expires_at     timestamptz not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  confirmed_at   timestamptz
);

create trigger payment_intents_touch before update on public.payment_intents
  for each row execute function public.touch_updated_at();

create unique index payment_intents_provider_ref_key on public.payment_intents (provider_ref)
  where provider_ref is not null;
create unique index payment_intents_counter_code_key on public.payment_intents (counter_code)
  where counter_code is not null and status in ('PENDING', 'PUSHED');
create index payment_intents_user_idx on public.payment_intents (user_id, created_at desc);
create index payment_intents_open_idx on public.payment_intents (expires_at)
  where status in ('PENDING', 'PUSHED');

-- ---------------------------------------------------------------------
-- payouts: what tikmax owes each operator
--
-- A confirmed booking credits the operator with the seat fare less commission;
-- a cancellation debits the refunded share back. The ledger is append-only so
-- a weekly settlement run can be reproduced exactly.
-- ---------------------------------------------------------------------
create table public.operator_ledger (
  id          bigserial primary key,
  operator_id int  not null references public.operators (id) on delete cascade,
  booking_id  uuid references public.bookings (id) on delete set null,
  -- 'SALE' credits the operator, 'REFUND' and 'COMMISSION' debit.
  entry_type  text not null check (entry_type in ('SALE', 'REFUND', 'COMMISSION', 'PAYOUT', 'ADJUSTMENT')),
  amount      numeric(12,3) not null,
  currency    char(3) not null,
  note        text,
  created_at  timestamptz not null default now()
);
create index operator_ledger_operator_idx on public.operator_ledger (operator_id, created_at desc);

-- ---------------------------------------------------------------------
-- seat_holds gain a link to the intent that owns them
-- ---------------------------------------------------------------------
alter table public.seat_holds
  add column payment_intent_id uuid references public.payment_intents (id) on delete cascade,
  add column created_at timestamptz not null default now();

create index seat_holds_expiry_idx on public.seat_holds (expires_at);
