-- =====================================================================
-- tikmax — three-sided marketplace: roles, operator tenancy, audit
--
-- tikmax has three kinds of account:
--   PASSENGER  books and cancels tickets. The default for every sign-up.
--   OPERATOR   a coach company. Applies to join, is vetted by an admin, then
--              manages its own fleet, routes and passenger manifests. Sees
--              nothing belonging to another operator.
--   ADMIN      tikmax staff. Approves, rejects and suspends operators, sets
--              commission, and reads the whole network.
--
-- The authority for a role is `profiles.role`, which no client can write: the
-- column is revoked from `authenticated` and only the SECURITY DEFINER
-- functions in the operations migration may change it. That is the single most
-- important line in this file — a self-service role column is a privilege
-- escalation waiting to happen.
-- =====================================================================

create type public.user_role as enum ('PASSENGER', 'OPERATOR', 'ADMIN');
create type public.operator_status as enum ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED');
create type public.operator_member_role as enum ('OWNER', 'MANAGER', 'AGENT');

-- ---------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------
alter table public.profiles
  add column role public.user_role not null default 'PASSENGER',
  add column country_code char(2) references public.countries (code),
  add column preferred_language text not null default 'fr' check (preferred_language in ('fr', 'en')),
  -- Phone is stored as national digits; the country supplies the dial code.
  add column phone_country char(2) references public.countries (code),
  add column is_active boolean not null default true,
  add column last_seen_at timestamptz,
  add column updated_at timestamptz not null default now();

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

create index profiles_role_idx on public.profiles (role) where role <> 'PASSENGER';

-- Sign-up carries the chosen country and language through from the app.
-- `role` is deliberately NOT read from user metadata: a client controls that
-- payload, so honouring it would let anyone mint themselves an admin account.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, avatar_url, country_code, preferred_language, phone_country)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.email,
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'),
    nullif(upper(new.raw_user_meta_data ->> 'country_code'), ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'language', ''), 'fr'),
    nullif(upper(new.raw_user_meta_data ->> 'country_code'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- operators: from a flat catalogue row to a vetted tenant
-- ---------------------------------------------------------------------
alter table public.operators
  add column slug text,
  add column owner_id uuid references public.profiles (id) on delete set null,
  add column country_code char(2) references public.countries (code),
  add column status public.operator_status not null default 'APPROVED',

  -- Vetting file. These are the documents an administrator checks before the
  -- company is allowed to sell a seat.
  add column legal_name text,
  add column registration_number text,   -- RCCM in UEMOA, ICE in Morocco
  add column tax_id text,
  add column transport_licence text,     -- agrément de transport
  add column contact_name text,
  add column contact_phone text,
  add column contact_email text,
  add column head_office_city_id int references public.cities (id),

  -- Where tikmax sends this operator's share of the takings.
  add column payout_wallet text,
  add column payout_number text,

  -- tikmax's cut of every sale, as a percentage of the seat fare.
  add column commission_rate numeric(5,2) not null default 8.00
    check (commission_rate >= 0 and commission_rate <= 50),

  add column reviewed_at timestamptz,
  add column reviewed_by uuid references public.profiles (id),
  add column review_note text,
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();

create trigger operators_touch before update on public.operators
  for each row execute function public.touch_updated_at();

-- One pending or approved application per owner: an operator who already has a
-- company cannot quietly open a second one to escape a suspension.
create unique index operators_owner_active_key on public.operators (owner_id)
  where owner_id is not null and status in ('DRAFT', 'PENDING', 'APPROVED');
create unique index operators_slug_key on public.operators (slug) where slug is not null;
create index operators_status_idx on public.operators (status, country_code);

-- ---------------------------------------------------------------------
-- operator_members: a company is a team, not a single login
-- ---------------------------------------------------------------------
create table public.operator_members (
  operator_id int  not null references public.operators (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  member_role public.operator_member_role not null default 'AGENT',
  created_at  timestamptz not null default now(),
  primary key (operator_id, user_id)
);
create index operator_members_user_idx on public.operator_members (user_id);

-- ---------------------------------------------------------------------
-- audit_log: who did what, to which record, and when
--
-- Every privileged action — approving an operator, changing a commission rate,
-- granting a role — writes a row here. Append-only: no update or delete policy
-- exists for anyone, including admins.
-- ---------------------------------------------------------------------
create table public.audit_log (
  id          bigserial primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  actor_email text,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  -- Before/after or the reason given. Never store secrets here.
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id, created_at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, created_at desc);

-- ---------------------------------------------------------------------
-- platform_settings: values an admin can change without a deploy
-- ---------------------------------------------------------------------
create table public.platform_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id)
);

insert into public.platform_settings (key, value, description) values
  ('default_commission_rate', '8.0'::jsonb,  'tikmax percentage of the seat fare on a new operator'),
  ('booking_fee_per_seat',    '250'::jsonb,  'Service fee per seat, in the minor-unit-free currency of the trip'),
  ('vat_rate',                '0.18'::jsonb, 'VAT applied to the seat fare (UEMOA standard rate)'),
  ('seat_hold_minutes',       '15'::jsonb,   'How long a seat is held while a traveller pays'),
  ('max_seats_per_booking',   '6'::jsonb,    'Seats one ticket may cover')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- role helpers, used by every policy and RPC below
--
-- All are SECURITY DEFINER and read profiles directly, so they work inside a
-- policy on profiles without recursing through that policy.
-- ---------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'ADMIN' and is_active
  );
$$;

/**
 * The operator the signed-in user works for, if any.
 * Owners and members both resolve; a user belongs to at most one company.
 */
create or replace function public.current_operator_id()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select o.id from public.operators o
      where o.owner_id = auth.uid() and o.status <> 'REJECTED'
      order by o.created_at limit 1),
    (select m.operator_id from public.operator_members m where m.user_id = auth.uid() limit 1)
  );
$$;

/** True when the signed-in user may act on this operator (or is an admin). */
create or replace function public.has_operator_access(p_operator_id int)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin() or p_operator_id = public.current_operator_id();
$$;

/** Append-only audit write. Called only from SECURITY DEFINER functions. */
create or replace function public.log_audit(
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.audit_log (actor_id, actor_email, action, entity_type, entity_id, metadata)
  select auth.uid(), p.email, p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb)
  from public.profiles p where p.id = auth.uid()
  union all
  select auth.uid(), null, p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb)
  where not exists (select 1 from public.profiles where id = auth.uid())
  limit 1;
$$;
