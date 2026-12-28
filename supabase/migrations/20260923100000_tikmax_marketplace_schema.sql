-- =====================================================================
-- tikmax — marketplace features: schema
--
-- The pieces a full coach marketplace has that the first release did not:
--
--   * promo codes, funded either by tikmax or by one operator;
--   * reviews of a completed journey, which drive the operator's rating;
--   * a cancellation policy per operator, frozen onto each ticket at sale;
--   * refunds as a tracked obligation rather than a flag set at cancel time;
--   * the crew (drivers, conductors) assigned to each departure;
--   * an in-app notification inbox, and admin broadcasts into it.
--
-- Tables and columns only. The functions that use them are in the next file,
-- the back-office RPCs and every grant in the one after.
-- =====================================================================

create type public.discount_type  as enum ('PERCENT', 'FLAT');
create type public.review_status  as enum ('PUBLISHED', 'HIDDEN');
create type public.refund_status  as enum ('PENDING', 'PROCESSED', 'FAILED');
create type public.crew_role      as enum ('DRIVER', 'CO_DRIVER', 'CONDUCTOR');

-- ---------------------------------------------------------------------
-- cancellation policy
--
-- A policy is an ordered list of tiers, most notice first:
--   [{"hours": 48, "percent": 90}, {"hours": 24, "percent": 75}, ...]
-- A cancellation with at least `hours` to go gets `percent` of the seat fare
-- back; below the last tier, nothing. Null on an operator means "use the
-- platform default", which lives in platform_settings.
--
-- The policy in force at the moment of sale is copied onto the booking. An
-- operator tightening its terms next month must not change what a traveller
-- who already paid was promised — the same reason commission is frozen.
-- ---------------------------------------------------------------------
alter table public.operators
  add column refund_tiers jsonb,
  -- Published reviews only. The rating itself is recomputed from them.
  add column review_count int not null default 0;

insert into public.platform_settings (key, value, description) values
  ('refund_tiers',
   '[{"hours":48,"percent":90},{"hours":24,"percent":75},{"hours":12,"percent":50}]'::jsonb,
   'Default cancellation policy for operators that have not set their own')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- offers: promo codes
--
-- `operator_id` null means tikmax funds the discount and it applies on every
-- operator's trips; set, it applies only to that company's trips and comes out
-- of that company's share. Every offer is in one currency, because a cap of
-- "2 000" means nothing until you know whether it is francs or dirhams.
-- ---------------------------------------------------------------------
create table public.offers (
  id              serial primary key,
  code            text not null check (code ~ '^[A-Z0-9]{3,20}$'),
  operator_id     int references public.operators (id) on delete cascade,
  currency        char(3) not null,
  title           text not null check (length(trim(title)) between 2 and 80),
  description     text check (description is null or length(description) <= 300),
  discount_type   public.discount_type not null,
  -- PERCENT: 1–90. FLAT: an amount in `currency`.
  discount_value  numeric(12,3) not null check (discount_value > 0),
  -- Cap on a PERCENT discount, in `currency`. Ignored for FLAT.
  max_discount    numeric(12,3) check (max_discount is null or max_discount > 0),
  -- Seat fare (before fee and tax) the basket must reach.
  min_fare        numeric(12,3) not null default 0 check (min_fare >= 0),
  starts_at       timestamptz not null default now(),
  ends_at         timestamptz,
  -- Total redemptions across everyone. Null is unlimited.
  usage_limit     int check (usage_limit is null or usage_limit > 0),
  per_user_limit  int not null default 1 check (per_user_limit between 1 and 100),
  active          boolean not null default true,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (discount_type <> 'PERCENT' or discount_value <= 90),
  check (ends_at is null or ends_at > starts_at)
);
-- Codes are unique across the whole network: a traveller types one string and
-- it must mean one thing.
create unique index offers_code_key on public.offers (code);
create index offers_operator_idx on public.offers (operator_id) where active;

create trigger offers_touch before update on public.offers
  for each row execute function public.touch_updated_at();

create table public.offer_redemptions (
  id          bigserial primary key,
  offer_id    int  not null references public.offers (id) on delete cascade,
  booking_id  uuid not null unique references public.bookings (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  discount    numeric(12,3) not null,
  currency    char(3) not null,
  created_at  timestamptz not null default now()
);
create index offer_redemptions_offer_idx on public.offer_redemptions (offer_id, user_id);

-- ---------------------------------------------------------------------
-- bookings and intents: discount, frozen policy, refund lifecycle
-- ---------------------------------------------------------------------
alter table public.payment_intents
  add column offer_id int references public.offers (id) on delete set null,
  add column discount_amount numeric(12,3) not null default 0;

alter table public.bookings
  add column offer_id int references public.offers (id) on delete set null,
  -- Taken off the seat fare. `base_fare` stays the gross seat fare so reports
  -- can show what a promotion cost.
  add column discount_amount numeric(12,3) not null default 0,
  -- The part of the discount the operator paid for: all of it on the
  -- operator's own code, none of it on a tikmax code. Frozen here so the
  -- ledger can be settled even after the offer itself is edited or removed.
  add column operator_discount numeric(12,3) not null default 0,
  add column refund_tiers jsonb,
  add column refund_percent int,
  -- Null when nothing is owed. A cancellation with money to return starts
  -- PENDING and becomes PROCESSED only when the wallet transfer is confirmed.
  add column refund_status public.refund_status,
  add column refund_reference text,
  add column refunded_at timestamptz;

-- Tickets sold before this migration were sold under the original slab.
update public.bookings
   set refund_tiers = '[{"hours":48,"percent":90},{"hours":24,"percent":75},{"hours":12,"percent":50}]'::jsonb
 where refund_tiers is null;

-- Their refunds were recorded as paid at cancel time; keep that true.
update public.bookings
   set refund_status = 'PROCESSED', refunded_at = coalesce(cancelled_at, now())
 where status = 'CANCELLED' and coalesce(refund_amount, 0) > 0 and refund_status is null;

create index bookings_refund_idx on public.bookings (refund_status, cancelled_at desc)
  where refund_status is not null;

-- ---------------------------------------------------------------------
-- reviews
-- ---------------------------------------------------------------------
create table public.reviews (
  id               serial primary key,
  booking_id       uuid not null unique references public.bookings (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  operator_id      int  not null references public.operators (id) on delete cascade,
  trip_id          int  not null references public.trips (id) on delete cascade,
  rating           smallint not null check (rating between 1 and 5),
  comment          text check (comment is null or length(comment) <= 1000),
  status           public.review_status not null default 'PUBLISHED',
  moderation_note  text,
  moderated_by     uuid references public.profiles (id) on delete set null,
  moderated_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index reviews_operator_idx on public.reviews (operator_id, created_at desc) where status = 'PUBLISHED';
create index reviews_status_idx on public.reviews (status, created_at desc);

create trigger reviews_touch before update on public.reviews
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- crew: the people who drive and staff a departure
--
-- Not app accounts: a driver does not need a login to be named on a manifest.
-- ---------------------------------------------------------------------
create table public.crew_members (
  id                  serial primary key,
  operator_id         int  not null references public.operators (id) on delete cascade,
  full_name           text not null check (length(trim(full_name)) >= 2),
  phone               text,
  role                public.crew_role not null default 'DRIVER',
  -- Permis de conduire. A departure cannot be given a driver whose licence
  -- has lapsed by the travel date.
  licence_number      text,
  licence_expires_on  date,
  active              boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index crew_members_operator_idx on public.crew_members (operator_id, active);

create trigger crew_members_touch before update on public.crew_members
  for each row execute function public.touch_updated_at();

create table public.departure_crew (
  trip_id      int  not null references public.trips (id) on delete cascade,
  travel_date  date not null,
  crew_id      int  not null references public.crew_members (id) on delete cascade,
  assigned_by  uuid references public.profiles (id) on delete set null,
  assigned_at  timestamptz not null default now(),
  primary key (trip_id, travel_date, crew_id)
);
create index departure_crew_member_idx on public.departure_crew (crew_id, travel_date);

-- ---------------------------------------------------------------------
-- notifications
--
-- System notifications carry a `kind` and `data` and no text: the app renders
-- them in the reader's language. Broadcasts carry literal text, because an
-- administrator writes those in whatever language their audience reads.
-- ---------------------------------------------------------------------
create table public.notifications (
  id          bigserial primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in (
                'BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'REFUND_PROCESSED', 'REFUND_FAILED',
                'OPERATOR_APPROVED', 'OPERATOR_REJECTED', 'OPERATOR_SUSPENDED', 'OPERATOR_REINSTATED',
                'REVIEW_HIDDEN', 'BROADCAST')),
  title       text,
  body        text,
  data        jsonb not null default '{}'::jsonb,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.broadcasts (
  id          serial primary key,
  title       text not null,
  body        text not null,
  -- {"role": "PASSENGER"|null, "country_code": "CI"|null}
  audience    jsonb not null default '{}'::jsonb,
  recipients  int not null default 0,
  sent_by     uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- row level security
--
-- Same model as before: SELECT on what you own or run, no direct writes.
-- ---------------------------------------------------------------------
alter table public.offers            enable row level security;
alter table public.offer_redemptions enable row level security;
alter table public.reviews           enable row level security;
alter table public.crew_members      enable row level security;
alter table public.departure_crew    enable row level security;
alter table public.notifications     enable row level security;
alter table public.broadcasts        enable row level security;

create policy "offers: company or admin" on public.offers
  for select to authenticated
  using (public.is_admin() or (operator_id is not null and public.has_operator_access(operator_id)));

create policy "offer_redemptions: own or admin" on public.offer_redemptions
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "reviews: own, company or admin" on public.reviews
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin() or public.has_operator_access(operator_id));

create policy "crew_members: company" on public.crew_members
  for select to authenticated
  using (public.has_operator_access(operator_id));

create policy "departure_crew: company" on public.departure_crew
  for select to authenticated
  using (exists (select 1 from public.crew_members m
                  where m.id = crew_id and public.has_operator_access(m.operator_id)));

create policy "notifications: own" on public.notifications
  for select to authenticated using (user_id = auth.uid());

create policy "broadcasts: admin" on public.broadcasts
  for select to authenticated using (public.is_admin());

grant select on
  public.offers, public.offer_redemptions, public.reviews, public.crew_members,
  public.departure_crew, public.notifications, public.broadcasts
to authenticated;
