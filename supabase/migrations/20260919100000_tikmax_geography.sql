-- =====================================================================
-- tikmax — geography
--
-- Turns the single-country catalogue into a multi-country one. A city now
-- belongs to a country; a country carries the currency, the dialling plan, the
-- timezone and the mobile-money wallets that actually exist in that market.
--
-- Legacy rows (the single-market catalogue this project started from) are left
-- with a null country_code here and purged by the seed migration, which then
-- makes the column NOT NULL.
-- =====================================================================

-- ---------------------------------------------------------------------
-- shared: updated_at bookkeeping
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- countries
-- ---------------------------------------------------------------------
create type public.economic_bloc as enum ('UEMOA', 'CEMAC', 'MAGHREB', 'EAC', 'OTHER');

create table public.countries (
  -- ISO 3166-1 alpha-2, upper case. Natural key: stable, readable in logs.
  code           char(2) primary key check (code = upper(code)),
  name_fr        text        not null,
  name_en        text        not null,
  flag           text        not null,
  -- ISO 4217. Minor units live in the app (src/lib/money.ts) and in fare rounding below.
  currency       char(3)     not null,
  dial_code      text        not null,
  phone_digits   int         not null check (phone_digits between 6 and 12),
  -- IANA zone. Departure times are wall-clock local to the country of origin.
  timezone       text        not null,
  bloc           public.economic_bloc not null default 'OTHER',
  -- Ordered strongest-first; the checkout sheet renders them in this order.
  wallets        text[]      not null default '{}',

  -- Fiscal parameters. Both are per country because both genuinely differ:
  -- VAT is 18% across UEMOA but 20% in Morocco and 19.25% in Cameroon, and a
  -- service fee of 300 XOF (~0.50 USD) would be absurd expressed in dirhams.
  -- NOTE FOR THE CLIENT: passenger road transport is zero-rated or exempt in
  -- several of these countries. These are the standard rates; confirm each one
  -- with the operator's accountant before going live in that market.
  vat_rate       numeric(5,4) not null default 0.18 check (vat_rate >= 0 and vat_rate < 1),
  booking_fee_per_seat numeric(12,3) not null default 300 check (booking_fee_per_seat >= 0),

  active         boolean     not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger countries_touch before update on public.countries
  for each row execute function public.touch_updated_at();

insert into public.countries (code, name_fr, name_en, flag, currency, dial_code, phone_digits, timezone, bloc, vat_rate, booking_fee_per_seat, wallets) values
  -- UEMOA: eight states, one currency, one regulator (BCEAO)
  ('CI', 'Côte d''Ivoire', 'Côte d''Ivoire', '🇨🇮', 'XOF', '+225', 10, 'Africa/Abidjan',      'UEMOA', 0.1800, 300, array['ORANGE_MONEY','WAVE','MTN_MOMO','MOOV_MONEY','CASH_COUNTER']),
  ('SN', 'Sénégal',        'Senegal',        '🇸🇳', 'XOF', '+221',  9, 'Africa/Dakar',        'UEMOA', 0.1800, 300, array['WAVE','ORANGE_MONEY','FREE_MONEY','WIZALL','CASH_COUNTER']),
  ('BF', 'Burkina Faso',   'Burkina Faso',   '🇧🇫', 'XOF', '+226',  8, 'Africa/Ouagadougou',  'UEMOA', 0.1800, 300, array['ORANGE_MONEY','MOOV_MONEY','WAVE','CASH_COUNTER']),
  ('ML', 'Mali',           'Mali',           '🇲🇱', 'XOF', '+223',  8, 'Africa/Bamako',       'UEMOA', 0.1800, 300, array['ORANGE_MONEY','MOOV_MONEY','SAMA_MONEY','WAVE','CASH_COUNTER']),
  ('TG', 'Togo',           'Togo',           '🇹🇬', 'XOF', '+228',  8, 'Africa/Lome',         'UEMOA', 0.1800, 300, array['MOOV_MONEY','MTN_MOMO','CASH_COUNTER']),
  ('BJ', 'Bénin',          'Benin',          '🇧🇯', 'XOF', '+229', 10, 'Africa/Porto-Novo',   'UEMOA', 0.1800, 300, array['MTN_MOMO','MOOV_MONEY','CASH_COUNTER']),
  ('NE', 'Niger',          'Niger',          '🇳🇪', 'XOF', '+227',  8, 'Africa/Niamey',       'UEMOA', 0.1900, 300, array['AIRTEL_MONEY','MOOV_MONEY','ORANGE_MONEY','CASH_COUNTER']),
  ('GW', 'Guinée-Bissau',  'Guinea-Bissau',  '🇬🇼', 'XOF', '+245',  9, 'Africa/Bissau',       'UEMOA', 0.1500, 300, array['ORANGE_MONEY','MTN_MOMO','CASH_COUNTER']),
  -- CEMAC
  ('CM', 'Cameroun',       'Cameroon',       '🇨🇲', 'XAF', '+237',  9, 'Africa/Douala',       'CEMAC', 0.1925, 300, array['MTN_MOMO','ORANGE_MONEY','CASH_COUNTER']),
  ('GA', 'Gabon',          'Gabon',          '🇬🇦', 'XAF', '+241',  8, 'Africa/Libreville',   'CEMAC', 0.1800, 300, array['AIRTEL_MONEY','MOOV_MONEY','CASH_COUNTER']),
  ('CG', 'Congo',          'Republic of the Congo', '🇨🇬', 'XAF', '+242', 9, 'Africa/Brazzaville', 'CEMAC', 0.1800, 300, array['AIRTEL_MONEY','MTN_MOMO','CASH_COUNTER']),
  ('TD', 'Tchad',          'Chad',           '🇹🇩', 'XAF', '+235',  8, 'Africa/Ndjamena',     'CEMAC', 0.1800, 300, array['AIRTEL_MONEY','MOOV_MONEY','CASH_COUNTER']),
  ('CF', 'Centrafrique',   'Central African Republic', '🇨🇫', 'XAF', '+236', 8, 'Africa/Bangui', 'CEMAC', 0.1900, 300, array['ORANGE_MONEY','MOOV_MONEY','CASH_COUNTER']),
  -- Maghreb
  ('MA', 'Maroc',          'Morocco',        '🇲🇦', 'MAD', '+212',  9, 'Africa/Casablanca',   'MAGHREB', 0.2000, 5, array['ORANGE_MONEY','INWI_MONEY','MT_CASH','CIH_PAY','CARD','CASH_COUNTER']),
  ('DZ', 'Algérie',        'Algeria',        '🇩🇿', 'DZD', '+213',  9, 'Africa/Algiers',      'MAGHREB', 0.1900, 60, array['BARIDIMOB','CARD','CASH_COUNTER']),
  ('TN', 'Tunisie',        'Tunisia',        '🇹🇳', 'TND', '+216',  8, 'Africa/Tunis',        'MAGHREB', 0.1900, 1.5, array['D17','FLOUCI','CARD','CASH_COUNTER']),
  ('MR', 'Mauritanie',     'Mauritania',     '🇲🇷', 'MRU', '+222',  8, 'Africa/Nouakchott',   'OTHER',   0.1600, 20, array['MOOV_MONEY','CASH_COUNTER']),
  -- Rest of Francophone Africa
  ('GN', 'Guinée',         'Guinea',         '🇬🇳', 'GNF', '+224',  9, 'Africa/Conakry',      'OTHER', 0.1800, 4000, array['ORANGE_MONEY','MTN_MOMO','CASH_COUNTER']),
  ('CD', 'RD Congo',       'DR Congo',       '🇨🇩', 'CDF', '+243',  9, 'Africa/Kinshasa',     'OTHER', 0.1600, 1300, array['MPESA','ORANGE_MONEY','AIRTEL_MONEY','CASH_COUNTER']),
  ('MG', 'Madagascar',     'Madagascar',     '🇲🇬', 'MGA', '+261',  9, 'Indian/Antananarivo', 'OTHER', 0.2000, 2000, array['MPESA','ORANGE_MONEY','AIRTEL_MONEY','CASH_COUNTER']),
  ('RW', 'Rwanda',         'Rwanda',         '🇷🇼', 'RWF', '+250',  9, 'Africa/Kigali',       'EAC',   0.1800, 600, array['MTN_MOMO','AIRTEL_MONEY','CASH_COUNTER']),
  ('BI', 'Burundi',        'Burundi',        '🇧🇮', 'BIF', '+257',  8, 'Africa/Bujumbura',    'EAC',   0.1800, 1400, array['AIRTEL_MONEY','CASH_COUNTER']),
  ('DJ', 'Djibouti',       'Djibouti',       '🇩🇯', 'DJF', '+253',  8, 'Africa/Djibouti',     'OTHER', 0.1000, 90, array['CASH_COUNTER','CARD'])
on conflict (code) do nothing;

-- ---------------------------------------------------------------------
-- cities: now scoped to a country
-- ---------------------------------------------------------------------
alter table public.cities rename column state to region;

alter table public.cities
  add column country_code char(2) references public.countries (code),
  -- Used to sort a country's cities by importance rather than alphabetically:
  -- the gare routière of the capital should be the first thing a traveller sees.
  add column rank int not null default 100,
  add column latitude  numeric(9,6),
  add column longitude numeric(9,6),
  add column active boolean not null default true,
  add column created_at timestamptz not null default now();

-- Slugs only need to be unique inside a country: there is a Kayes in Mali and a
-- Kaya in Burkina Faso, and both countries have a "centre".
alter table public.cities drop constraint cities_slug_key;
create unique index cities_country_slug_key on public.cities (country_code, slug);
create index cities_country_rank_idx on public.cities (country_code, rank, name) where active;

-- ---------------------------------------------------------------------
-- bus types
--
-- The 14-seat minibus is the workhorse of thin regional routes and had no
-- enum value. `ALTER TYPE ... ADD VALUE` cannot be used in the same
-- transaction that adds it, and each migration file is one transaction — so
-- the value is added here and first used in the seed migration, several files
-- later. Moving this line into that file would fail at deploy time.
-- ---------------------------------------------------------------------
alter type public.bus_type add value if not exists 'MINIBUS';

-- ---------------------------------------------------------------------
-- trips: currency, arrival window, cross-border flag
-- ---------------------------------------------------------------------
alter table public.trips
  -- Priced in the currency of the country of departure.
  add column currency char(3) not null default 'XOF',
  -- The research is explicit: an exact arrival timestamp reads as a lie the
  -- first time it slips. Arrival is presented as a window of this many minutes.
  add column arrival_window_minutes int not null default 45 check (arrival_window_minutes between 0 and 240),
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();

create trigger trips_touch before update on public.trips
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- rest stops: named waypoints shown on the route, not just endpoints
-- ---------------------------------------------------------------------
create table public.rest_stops (
  id             serial primary key,
  trip_id        int  not null references public.trips (id) on delete cascade,
  name           text not null,
  -- 'PRAYER', 'MEAL', 'BORDER', 'FUEL' — rendered with an icon and a label.
  kind           text not null default 'MEAL' check (kind in ('PRAYER', 'MEAL', 'BORDER', 'FUEL', 'REST')),
  offset_minutes int  not null check (offset_minutes >= 0),
  duration_minutes int not null default 20 check (duration_minutes between 0 and 240)
);
create index rest_stops_trip_idx on public.rest_stops (trip_id, offset_minutes);

-- ---------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------

-- The country a city sits in. Used by the timezone and manifest rules.
create or replace function public.city_country(p_city_id int)
returns char(2)
language sql
stable
set search_path = public
as $$
  select country_code from public.cities where id = p_city_id;
$$;

-- A journey between two countries needs an ECOWAS/WARSO passenger manifest.
create or replace function public.trip_is_cross_border(p_trip_id int)
returns boolean
language sql
stable
set search_path = public
as $$
  select public.city_country(t.from_city_id) is distinct from public.city_country(t.to_city_id)
  from public.trips t where t.id = p_trip_id;
$$;
