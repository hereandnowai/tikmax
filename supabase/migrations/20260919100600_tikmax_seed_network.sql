-- =====================================================================
-- tikmax — the launch network
--
-- Cities and corridors across Francophone Africa, then a pilot network of
-- routes on the corridors the market research identifies: the Abidjan hub, the
-- Dakar hub, Ouagadougou–Abidjan, Dakar–Bamako, and the Moroccan and
-- Cameroonian domestic markets.
--
-- ⚠ OPERATORS BELOW ARE FICTIONAL PLACEHOLDERS. They exist so the product can
--   be demonstrated end to end before a single real company is signed. Before
--   launch, the client must replace them with their actual partner operators
--   and confirm that no placeholder name collides with a real business in that
--   market. Fares and durations are realistic order-of-magnitude figures, not
--   quoted prices.
--
-- Safe to re-run: every insert is guarded.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Retire the single-market catalogue this project started from.
--    Those rows have no country, which the geography migration left null.
-- ---------------------------------------------------------------------
delete from public.booking_seats bs
 using public.bookings b, public.trips t, public.cities c
 where bs.booking_id = b.id and b.trip_id = t.id and t.from_city_id = c.id and c.country_code is null;

delete from public.bookings b
 using public.trips t, public.cities c
 where b.trip_id = t.id and t.from_city_id = c.id and c.country_code is null;

delete from public.seat_holds h
 using public.trips t, public.cities c
 where h.trip_id = t.id and t.from_city_id = c.id and c.country_code is null;

delete from public.trips t
 using public.cities c
 where (t.from_city_id = c.id or t.to_city_id = c.id) and c.country_code is null;

delete from public.buses where operator_id in (select id from public.operators where country_code is null);
delete from public.operators where country_code is null;
delete from public.cities where country_code is null;

-- Now that every remaining city belongs to a country, make it a rule.
alter table public.cities alter column country_code set not null;

-- ---------------------------------------------------------------------
-- 2. Cities
--    `rank` orders a country's list by how often people actually travel
--    there — the capital's gare routière first, not "Abengourou".
--    Latitude and longitude are deliberately left null: they are for a future
--    map view and should be loaded from an authoritative gazetteer rather than
--    typed from memory.
-- ---------------------------------------------------------------------
insert into public.cities (country_code, name, region, slug, rank) values
  -- Côte d'Ivoire
  ('CI', 'Abidjan',        'Abidjan',             'abidjan',        1),
  ('CI', 'Yamoussoukro',   'Yamoussoukro',        'yamoussoukro',   2),
  ('CI', 'Bouaké',         'Vallée du Bandama',   'bouake',         3),
  ('CI', 'San-Pédro',      'Bas-Sassandra',       'san-pedro',      4),
  ('CI', 'Korhogo',        'Savanes',             'korhogo',        5),
  ('CI', 'Daloa',          'Sassandra-Marahoué',  'daloa',          6),
  ('CI', 'Man',            'Montagnes',           'man',            7),
  ('CI', 'Gagnoa',         'Gôh-Djiboua',         'gagnoa',         8),
  ('CI', 'Abengourou',     'Comoé',               'abengourou',     9),
  ('CI', 'Odienné',        'Denguélé',            'odienne',       10),
  ('CI', 'Ferkessédougou', 'Savanes',             'ferkessedougou',11),
  ('CI', 'Grand-Bassam',   'Comoé',               'grand-bassam',  12),
  ('CI', 'Soubré',         'Nawa',                'soubre',        13),
  ('CI', 'Divo',           'Gôh-Djiboua',         'divo',          14),
  ('CI', 'Bondoukou',      'Gontougo',            'bondoukou',     15),

  -- Sénégal
  ('SN', 'Dakar',          'Dakar',               'dakar',          1),
  ('SN', 'Thiès',          'Thiès',               'thies',          2),
  ('SN', 'Touba',          'Diourbel',            'touba',          3),
  ('SN', 'Saint-Louis',    'Saint-Louis',         'saint-louis',    4),
  ('SN', 'Kaolack',        'Kaolack',             'kaolack',        5),
  ('SN', 'Ziguinchor',     'Ziguinchor',          'ziguinchor',     6),
  ('SN', 'Mbour',          'Thiès',               'mbour',          7),
  ('SN', 'Diourbel',       'Diourbel',            'diourbel',       8),
  ('SN', 'Tambacounda',    'Tambacounda',         'tambacounda',    9),
  ('SN', 'Louga',          'Louga',               'louga',         10),
  ('SN', 'Kolda',          'Kolda',               'kolda',         11),
  ('SN', 'Matam',          'Matam',               'matam',         12),
  ('SN', 'Richard-Toll',   'Saint-Louis',         'richard-toll',  13),
  ('SN', 'Fatick',         'Fatick',              'fatick',        14),
  ('SN', 'Kédougou',       'Kédougou',            'kedougou',      15),

  -- Burkina Faso
  ('BF', 'Ouagadougou',    'Centre',              'ouagadougou',    1),
  ('BF', 'Bobo-Dioulasso', 'Hauts-Bassins',       'bobo-dioulasso', 2),
  ('BF', 'Koudougou',      'Centre-Ouest',        'koudougou',      3),
  ('BF', 'Ouahigouya',     'Nord',                'ouahigouya',     4),
  ('BF', 'Banfora',        'Cascades',            'banfora',        5),
  ('BF', 'Kaya',           'Centre-Nord',         'kaya',           6),
  ('BF', 'Fada N''Gourma', 'Est',                 'fada-ngourma',   7),
  ('BF', 'Tenkodogo',      'Centre-Est',          'tenkodogo',      8),
  ('BF', 'Dédougou',       'Boucle du Mouhoun',   'dedougou',       9),
  ('BF', 'Gaoua',          'Sud-Ouest',           'gaoua',         10),

  -- Mali
  ('ML', 'Bamako',         'Bamako',              'bamako',         1),
  ('ML', 'Sikasso',        'Sikasso',             'sikasso',        2),
  ('ML', 'Ségou',          'Ségou',               'segou',          3),
  ('ML', 'Mopti',          'Mopti',               'mopti',          4),
  ('ML', 'Kayes',          'Kayes',               'kayes',          5),
  ('ML', 'Koutiala',       'Sikasso',             'koutiala',       6),
  ('ML', 'Koulikoro',      'Koulikoro',           'koulikoro',      7),
  ('ML', 'San',            'Ségou',               'san',            8),
  ('ML', 'Gao',            'Gao',                 'gao',            9),
  ('ML', 'Tombouctou',     'Tombouctou',          'tombouctou',    10),

  -- Togo
  ('TG', 'Lomé',           'Maritime',            'lome',           1),
  ('TG', 'Sokodé',         'Centrale',            'sokode',         2),
  ('TG', 'Kara',           'Kara',                'kara',           3),
  ('TG', 'Kpalimé',        'Plateaux',            'kpalime',        4),
  ('TG', 'Atakpamé',       'Plateaux',            'atakpame',       5),
  ('TG', 'Dapaong',        'Savanes',             'dapaong',        6),
  ('TG', 'Tsévié',         'Maritime',            'tsevie',         7),
  ('TG', 'Aného',          'Maritime',            'aneho',          8),

  -- Bénin
  ('BJ', 'Cotonou',        'Littoral',            'cotonou',        1),
  ('BJ', 'Porto-Novo',     'Ouémé',               'porto-novo',     2),
  ('BJ', 'Parakou',        'Borgou',              'parakou',        3),
  ('BJ', 'Bohicon',        'Zou',                 'bohicon',        4),
  ('BJ', 'Abomey',         'Zou',                 'abomey',         5),
  ('BJ', 'Natitingou',     'Atacora',             'natitingou',     6),
  ('BJ', 'Djougou',        'Donga',               'djougou',        7),
  ('BJ', 'Kandi',          'Alibori',             'kandi',          8),
  ('BJ', 'Ouidah',         'Atlantique',          'ouidah',         9),

  -- Niger
  ('NE', 'Niamey',         'Niamey',              'niamey',         1),
  ('NE', 'Zinder',         'Zinder',              'zinder',         2),
  ('NE', 'Maradi',         'Maradi',              'maradi',         3),
  ('NE', 'Tahoua',         'Tahoua',              'tahoua',         4),
  ('NE', 'Agadez',         'Agadez',              'agadez',         5),
  ('NE', 'Dosso',          'Dosso',               'dosso',          6),
  ('NE', 'Birni N''Konni', 'Tahoua',              'birni-nkonni',   7),
  ('NE', 'Arlit',          'Agadez',              'arlit',          8),

  -- Guinée-Bissau
  ('GW', 'Bissau',         'Bissau',              'bissau',         1),
  ('GW', 'Bafatá',         'Bafatá',              'bafata',         2),
  ('GW', 'Gabú',           'Gabú',                'gabu',           3),
  ('GW', 'Canchungo',      'Cacheu',              'canchungo',      4),

  -- Cameroun
  ('CM', 'Douala',         'Littoral',            'douala',         1),
  ('CM', 'Yaoundé',        'Centre',              'yaounde',        2),
  ('CM', 'Bafoussam',      'Ouest',               'bafoussam',      3),
  ('CM', 'Bamenda',        'Nord-Ouest',          'bamenda',        4),
  ('CM', 'Garoua',         'Nord',                'garoua',         5),
  ('CM', 'Maroua',         'Extrême-Nord',        'maroua',         6),
  ('CM', 'Ngaoundéré',     'Adamaoua',            'ngaoundere',     7),
  ('CM', 'Bertoua',        'Est',                 'bertoua',        8),
  ('CM', 'Kribi',          'Sud',                 'kribi',          9),
  ('CM', 'Limbe',          'Sud-Ouest',           'limbe',         10),
  ('CM', 'Buéa',           'Sud-Ouest',           'buea',          11),
  ('CM', 'Ebolowa',        'Sud',                 'ebolowa',       12),

  -- Maroc
  ('MA', 'Casablanca',     'Casablanca-Settat',   'casablanca',     1),
  ('MA', 'Rabat',          'Rabat-Salé-Kénitra',  'rabat',          2),
  ('MA', 'Marrakech',      'Marrakech-Safi',      'marrakech',      3),
  ('MA', 'Fès',            'Fès-Meknès',          'fes',            4),
  ('MA', 'Tanger',         'Tanger-Tétouan',      'tanger',         5),
  ('MA', 'Agadir',         'Souss-Massa',         'agadir',         6),
  ('MA', 'Meknès',         'Fès-Meknès',          'meknes',         7),
  ('MA', 'Oujda',          'Oriental',            'oujda',          8),
  ('MA', 'Kénitra',        'Rabat-Salé-Kénitra',  'kenitra',        9),
  ('MA', 'Tétouan',        'Tanger-Tétouan',      'tetouan',       10),
  ('MA', 'Essaouira',      'Marrakech-Safi',      'essaouira',     11),
  ('MA', 'Ouarzazate',     'Drâa-Tafilalet',      'ouarzazate',    12),
  ('MA', 'Nador',          'Oriental',            'nador',         13),
  ('MA', 'Chefchaouen',    'Tanger-Tétouan',      'chefchaouen',   14),
  ('MA', 'Laâyoune',       'Laâyoune-Sakia',      'laayoune',      15),

  -- Guinée
  ('GN', 'Conakry',        'Conakry',             'conakry',        1),
  ('GN', 'Kankan',         'Kankan',              'kankan',         2),
  ('GN', 'Nzérékoré',      'Nzérékoré',           'nzerekore',      3),
  ('GN', 'Kindia',         'Kindia',              'kindia',         4),
  ('GN', 'Labé',           'Labé',                'labe',           5),
  ('GN', 'Boké',           'Boké',                'boke',           6),
  ('GN', 'Mamou',          'Mamou',               'mamou',          7),
  ('GN', 'Siguiri',        'Kankan',              'siguiri',        8),

  -- Sénégal's neighbours and the rest of the francophone map
  ('MR', 'Nouakchott',     'Nouakchott',          'nouakchott',     1),
  ('MR', 'Nouadhibou',     'Dakhlet Nouadhibou',  'nouadhibou',     2),
  ('MR', 'Rosso',          'Trarza',              'rosso',          3),
  ('MR', 'Kiffa',          'Assaba',              'kiffa',          4),
  ('MR', 'Atar',           'Adrar',               'atar',           5),

  ('GA', 'Libreville',     'Estuaire',            'libreville',     1),
  ('GA', 'Port-Gentil',    'Ogooué-Maritime',     'port-gentil',    2),
  ('GA', 'Franceville',    'Haut-Ogooué',         'franceville',    3),
  ('GA', 'Oyem',           'Woleu-Ntem',          'oyem',           4),
  ('GA', 'Lambaréné',      'Moyen-Ogooué',        'lambarene',      5),

  ('CG', 'Brazzaville',    'Brazzaville',         'brazzaville',    1),
  ('CG', 'Pointe-Noire',   'Pointe-Noire',        'pointe-noire',   2),
  ('CG', 'Dolisie',        'Niari',               'dolisie',        3),
  ('CG', 'Ouesso',         'Sangha',              'ouesso',         4),

  ('CD', 'Kinshasa',       'Kinshasa',            'kinshasa',       1),
  ('CD', 'Lubumbashi',     'Haut-Katanga',        'lubumbashi',     2),
  ('CD', 'Goma',           'Nord-Kivu',           'goma',           3),
  ('CD', 'Bukavu',         'Sud-Kivu',            'bukavu',         4),
  ('CD', 'Kisangani',      'Tshopo',              'kisangani',      5),
  ('CD', 'Matadi',         'Kongo-Central',       'matadi',         6),
  ('CD', 'Kananga',        'Kasaï-Central',       'kananga',        7),
  ('CD', 'Mbuji-Mayi',     'Kasaï-Oriental',      'mbuji-mayi',     8),

  ('TD', 'N''Djaména',     'N''Djaména',          'ndjamena',       1),
  ('TD', 'Moundou',        'Logone Occidental',   'moundou',        2),
  ('TD', 'Sarh',           'Moyen-Chari',         'sarh',           3),
  ('TD', 'Abéché',         'Ouaddaï',             'abeche',         4),

  ('CF', 'Bangui',         'Bangui',              'bangui',         1),
  ('CF', 'Berbérati',      'Mambéré-Kadéï',       'berberati',      2),
  ('CF', 'Bambari',        'Ouaka',               'bambari',        3),
  ('CF', 'Bouar',          'Nana-Mambéré',        'bouar',          4),

  ('DZ', 'Alger',          'Alger',               'alger',          1),
  ('DZ', 'Oran',           'Oran',                'oran',           2),
  ('DZ', 'Constantine',    'Constantine',         'constantine',    3),
  ('DZ', 'Annaba',         'Annaba',              'annaba',         4),
  ('DZ', 'Sétif',          'Sétif',               'setif',          5),
  ('DZ', 'Batna',          'Batna',               'batna',          6),
  ('DZ', 'Blida',          'Blida',               'blida',          7),
  ('DZ', 'Tlemcen',        'Tlemcen',             'tlemcen',        8),
  ('DZ', 'Béjaïa',         'Béjaïa',              'bejaia',         9),
  ('DZ', 'Ghardaïa',       'Ghardaïa',            'ghardaia',      10),

  ('TN', 'Tunis',          'Tunis',               'tunis',          1),
  ('TN', 'Sfax',           'Sfax',                'sfax',           2),
  ('TN', 'Sousse',         'Sousse',              'sousse',         3),
  ('TN', 'Kairouan',       'Kairouan',            'kairouan',       4),
  ('TN', 'Bizerte',        'Bizerte',             'bizerte',        5),
  ('TN', 'Gabès',          'Gabès',               'gabes',          6),
  ('TN', 'Monastir',       'Monastir',            'monastir',       7),
  ('TN', 'Nabeul',         'Nabeul',              'nabeul',         8),
  ('TN', 'Tozeur',         'Tozeur',              'tozeur',         9),
  ('TN', 'Djerba',         'Médenine',            'djerba',        10),

  ('MG', 'Antananarivo',   'Analamanga',          'antananarivo',   1),
  ('MG', 'Toamasina',      'Atsinanana',          'toamasina',      2),
  ('MG', 'Antsirabe',      'Vakinankaratra',      'antsirabe',      3),
  ('MG', 'Fianarantsoa',   'Haute Matsiatra',     'fianarantsoa',   4),
  ('MG', 'Mahajanga',      'Boeny',               'mahajanga',      5),
  ('MG', 'Toliara',        'Atsimo-Andrefana',    'toliara',        6),
  ('MG', 'Antsiranana',    'Diana',               'antsiranana',    7),

  ('RW', 'Kigali',         'Kigali',              'kigali',         1),
  ('RW', 'Huye',           'Sud',                 'huye',           2),
  ('RW', 'Rubavu',         'Ouest',               'rubavu',         3),
  ('RW', 'Musanze',        'Nord',                'musanze',        4),
  ('RW', 'Rusizi',         'Ouest',               'rusizi',         5),

  ('BI', 'Bujumbura',      'Bujumbura',           'bujumbura',      1),
  ('BI', 'Gitega',         'Gitega',              'gitega',         2),
  ('BI', 'Ngozi',          'Ngozi',               'ngozi',          3),
  ('BI', 'Rumonge',        'Rumonge',             'rumonge',        4),

  ('DJ', 'Djibouti',       'Djibouti',            'djibouti',       1),
  ('DJ', 'Ali Sabieh',     'Ali Sabieh',          'ali-sabieh',     2),
  ('DJ', 'Tadjourah',      'Tadjourah',           'tadjourah',      3),
  ('DJ', 'Dikhil',         'Dikhil',              'dikhil',         4)
on conflict (country_code, slug) do nothing;

-- ---------------------------------------------------------------------
-- 3. Seeding helpers (temporary: dropped with the session)
-- ---------------------------------------------------------------------
create function pg_temp.city_id(p_country char(2), p_slug text)
returns int language sql stable as $$
  select id from public.cities where country_code = p_country and slug = p_slug;
$$;

create function pg_temp.seed_operator(
  p_name text, p_country char(2), p_rating numeric, p_commission numeric, p_amenities text[]
) returns int language plpgsql as $$
declare v_id int;
begin
  select id into v_id from public.operators where name = p_name;
  if v_id is not null then return v_id; end if;

  insert into public.operators (
    name, slug, country_code, status, rating, brand_color, amenities,
    commission_rate, legal_name, contact_email, head_office_city_id
  ) values (
    p_name,
    regexp_replace(lower(public.unaccent_fallback(p_name)), '[^a-z0-9]+', '-', 'g'),
    p_country, 'APPROVED', p_rating, '#0A78D0', p_amenities, p_commission,
    p_name || ' SARL',
    'contact@' || regexp_replace(lower(public.unaccent_fallback(p_name)), '[^a-z0-9]+', '', 'g') || '.example',
    (select id from public.cities where country_code = p_country order by rank limit 1)
  ) returning id into v_id;
  return v_id;
end;
$$;

create function pg_temp.seed_bus(
  p_operator int, p_name text, p_type public.bus_type,
  p_template text, p_rows int, p_ladies int, p_amenities text[]
) returns int language plpgsql as $$
declare v_id int; v_layout jsonb;
begin
  select id into v_id from public.buses where operator_id = p_operator and name = p_name;
  if v_id is not null then return v_id; end if;

  v_layout := public.generate_layout(p_template, p_rows, p_ladies);
  insert into public.buses (operator_id, name, bus_type, layout, total_seats, amenities)
  values (p_operator, p_name, p_type, v_layout, public.layout_seat_count(v_layout), p_amenities)
  returning id into v_id;
  return v_id;
end;
$$;

/**
 * One route, with the pick-up and drop-off points a traveller actually uses.
 * Long runs get a named prayer-and-meal stop at the halfway mark: the research
 * is explicit that a journey shown as a bare departure-to-arrival pair reads as
 * incomplete on these corridors.
 */
create function pg_temp.seed_trip(
  p_bus int,
  p_from_cc char(2), p_from_slug text,
  p_to_cc char(2), p_to_slug text,
  p_departure time, p_duration int, p_fare numeric,
  p_rest_name text default null
) returns int language plpgsql as $$
declare
  v_from int := pg_temp.city_id(p_from_cc, p_from_slug);
  v_to   int := pg_temp.city_id(p_to_cc, p_to_slug);
  v_from_name text;
  v_to_name text;
  v_currency char(3);
  v_trip int;
  v_window int;
begin
  if v_from is null or v_to is null then
    raise notice 'skipping trip: unknown city %/% or %/%', p_from_cc, p_from_slug, p_to_cc, p_to_slug;
    return null;
  end if;

  select name into v_from_name from public.cities where id = v_from;
  select name into v_to_name   from public.cities where id = v_to;
  select currency into v_currency from public.countries where code = p_from_cc;

  select id into v_trip from public.trips
   where bus_id = p_bus and from_city_id = v_from and to_city_id = v_to and departure_time = p_departure;
  if v_trip is not null then return v_trip; end if;

  -- The longer the run, the wider the honest arrival window.
  v_window := least(180, greatest(20, p_duration / 8));

  insert into public.trips (
    bus_id, from_city_id, to_city_id, departure_time, duration_minutes,
    base_fare, sleeper_multiplier, currency, arrival_window_minutes, active
  ) values (
    p_bus, v_from, v_to, p_departure, p_duration, p_fare, 1.35, v_currency, v_window, true
  ) returning id into v_trip;

  insert into public.boarding_points (trip_id, name, address, offset_minutes) values
    (v_trip, 'Gare routière de ' || v_from_name, 'Gare routière principale, ' || v_from_name, 0),
    (v_trip, 'Agence centre-ville',              'Agence ' || v_from_name || ' centre', 15);

  insert into public.dropping_points (trip_id, name, address, offset_minutes) values
    (v_trip, 'Gare routière de ' || v_to_name, 'Gare routière principale, ' || v_to_name, p_duration),
    (v_trip, 'Agence centre-ville',            'Agence ' || v_to_name || ' centre', p_duration + 20);

  if p_rest_name is not null then
    insert into public.rest_stops (trip_id, name, kind, offset_minutes, duration_minutes)
    values (v_trip, p_rest_name, 'PRAYER', p_duration / 2, 30);
  end if;

  -- A run that crosses a border stops at it, and that stop is long.
  if p_from_cc <> p_to_cc then
    insert into public.rest_stops (trip_id, name, kind, offset_minutes, duration_minutes)
    values (v_trip, 'Poste frontière', 'BORDER', (p_duration * 2) / 3, 60);
  end if;

  return v_trip;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Pilot operators and their fleets
--    Placeholder companies — see the warning at the top of this file.
-- ---------------------------------------------------------------------
do $$
declare
  o_lagune int; o_comoe int; o_teranga int; o_baobab int;
  o_faso int; o_djoliba int; o_golfe int; o_atacora int;
  o_atlas int; o_wouri int;
  b_lagune_std int; b_lagune_vip int; b_comoe_std int; b_comoe_mini int;
  b_teranga_std int; b_teranga_vip int; b_baobab_std int;
  b_faso_std int; b_faso_sleep int; b_djoliba_std int; b_djoliba_sleep int;
  b_golfe_std int; b_atacora_std int; b_atlas_std int; b_atlas_vip int; b_wouri_std int;
  a_basic text[] := array['amenity.ac','amenity.charging','amenity.water'];
  a_vip   text[] := array['amenity.ac','amenity.charging','amenity.water','amenity.wifi','amenity.reclining','amenity.tv'];
  a_night text[] := array['amenity.ac','amenity.charging','amenity.blanket','amenity.toilet','amenity.tracking'];
begin
  -- Côte d'Ivoire — the pilot corridor
  o_lagune  := pg_temp.seed_operator('Lagune Transport',  'CI', 4.4, 8.0, a_vip);
  o_comoe   := pg_temp.seed_operator('Comoé Express',     'CI', 4.1, 9.0, a_basic);
  -- Sénégal
  o_teranga := pg_temp.seed_operator('Téranga Voyages',   'SN', 4.5, 8.0, a_vip);
  o_baobab  := pg_temp.seed_operator('Baobab Lignes',     'SN', 4.0, 9.0, a_basic);
  -- Burkina Faso
  o_faso    := pg_temp.seed_operator('Faso Horizon',      'BF', 4.2, 8.5, a_basic);
  -- Mali
  o_djoliba := pg_temp.seed_operator('Niger Doré',        'ML', 4.0, 9.0, a_basic);
  -- Togo / Bénin
  o_golfe   := pg_temp.seed_operator('Golfe Express',     'TG', 4.1, 9.0, a_basic);
  o_atacora := pg_temp.seed_operator('Atacora Voyages',   'BJ', 3.9, 9.5, a_basic);
  -- Maroc / Cameroun
  o_atlas   := pg_temp.seed_operator('Atlas Interurbain', 'MA', 4.6, 7.5, a_vip);
  o_wouri   := pg_temp.seed_operator('Wouri Lignes',      'CM', 4.2, 8.5, a_basic);

  -- Fleets. 3+2 is the regional workhorse (60 seats over 12 rows); 2+2 is the
  -- air-conditioned service; the 14-seat minibus covers thin routes.
  b_lagune_std   := pg_temp.seed_bus(o_lagune,  'Confort 2+2',        'AC_SEATER',       'SEATER_2X2',  12, 1, a_basic);
  b_lagune_vip   := pg_temp.seed_bus(o_lagune,  'VIP 2+1',            'AC_SEMI_SLEEPER', 'SEATER_2X1',  12, 0, a_vip);
  b_comoe_std    := pg_temp.seed_bus(o_comoe,   'Standard 3+2',       'NON_AC_SEATER',   'SEATER_3X2',  12, 2, a_basic);
  b_comoe_mini   := pg_temp.seed_bus(o_comoe,   'Minibus 14 places',  'MINIBUS',         'MINIBUS_3X1',  4, 0, array['amenity.charging']);
  b_teranga_std  := pg_temp.seed_bus(o_teranga, 'Confort 2+2',        'AC_SEATER',       'SEATER_2X2',  13, 1, a_basic);
  b_teranga_vip  := pg_temp.seed_bus(o_teranga, 'Grand Confort 2+1',  'AC_SEMI_SLEEPER', 'SEATER_2X1',  11, 0, a_vip);
  b_baobab_std   := pg_temp.seed_bus(o_baobab,  'Standard 3+2',       'NON_AC_SEATER',   'SEATER_3X2',  12, 2, a_basic);
  b_faso_std     := pg_temp.seed_bus(o_faso,    'Confort 2+2',        'AC_SEATER',       'SEATER_2X2',  12, 1, a_basic);
  b_faso_sleep   := pg_temp.seed_bus(o_faso,    'Couchette 2+1',      'AC_SLEEPER',      'SLEEPER_2X1',  6, 0, a_night);
  b_djoliba_std  := pg_temp.seed_bus(o_djoliba, 'Standard 3+2',       'NON_AC_SEATER',   'SEATER_3X2',  12, 2, a_basic);
  b_djoliba_sleep:= pg_temp.seed_bus(o_djoliba, 'Couchette 2+1',      'AC_SLEEPER',      'SLEEPER_2X1',  6, 0, a_night);
  b_golfe_std    := pg_temp.seed_bus(o_golfe,   'Confort 2+2',        'AC_SEATER',       'SEATER_2X2',  12, 1, a_basic);
  b_atacora_std  := pg_temp.seed_bus(o_atacora, 'Standard 3+2',       'NON_AC_SEATER',   'SEATER_3X2',  11, 2, a_basic);
  b_atlas_std    := pg_temp.seed_bus(o_atlas,   'Confort 2+2',        'AC_SEATER',       'SEATER_2X2',  13, 0, a_basic);
  b_atlas_vip    := pg_temp.seed_bus(o_atlas,   'Premium 2+1',        'AC_SEMI_SLEEPER', 'SEATER_2X1',  11, 0, a_vip);
  b_wouri_std    := pg_temp.seed_bus(o_wouri,   'Confort 2+2',        'AC_SEATER',       'SEATER_2X2',  12, 1, a_basic);

  -- ---------------------------------------------------------------
  -- Abidjan hub (XOF). Fares are realistic order-of-magnitude figures.
  -- ---------------------------------------------------------------
  perform pg_temp.seed_trip(b_lagune_std, 'CI','abidjan', 'CI','yamoussoukro', '06:00', 210,  5000);
  perform pg_temp.seed_trip(b_lagune_std, 'CI','abidjan', 'CI','yamoussoukro', '13:00', 210,  5000);
  perform pg_temp.seed_trip(b_lagune_vip, 'CI','abidjan', 'CI','yamoussoukro', '17:30', 195,  8000);
  perform pg_temp.seed_trip(b_lagune_std, 'CI','yamoussoukro', 'CI','abidjan', '07:00', 210,  5000);
  perform pg_temp.seed_trip(b_lagune_vip, 'CI','yamoussoukro', 'CI','abidjan', '16:00', 195,  8000);

  perform pg_temp.seed_trip(b_comoe_std,  'CI','abidjan', 'CI','bouake',   '06:30', 330,  7000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_lagune_vip, 'CI','abidjan', 'CI','bouake',   '14:00', 300, 11000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_comoe_std,  'CI','bouake',  'CI','abidjan',  '07:00', 330,  7000, 'Arrêt prière & restauration');

  perform pg_temp.seed_trip(b_comoe_std,  'CI','abidjan', 'CI','san-pedro','07:00', 360,  8000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_comoe_std,  'CI','san-pedro','CI','abidjan', '07:00', 360,  8000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_lagune_std, 'CI','abidjan', 'CI','korhogo',  '19:00', 570, 13000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_comoe_std,  'CI','abidjan', 'CI','daloa',    '08:00', 300,  7500, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_comoe_mini, 'CI','abidjan', 'CI','grand-bassam','09:00', 60, 2000);
  perform pg_temp.seed_trip(b_comoe_mini, 'CI','grand-bassam','CI','abidjan', '17:00', 60, 2000);
  perform pg_temp.seed_trip(b_comoe_std,  'CI','abidjan', 'CI','man',      '18:30', 480, 12000, 'Arrêt prière & restauration');

  -- ---------------------------------------------------------------
  -- Dakar hub (XOF)
  -- ---------------------------------------------------------------
  perform pg_temp.seed_trip(b_teranga_std, 'SN','dakar', 'SN','thies',       '07:00',  75, 1500);
  perform pg_temp.seed_trip(b_teranga_std, 'SN','dakar', 'SN','thies',       '15:00',  75, 1500);
  perform pg_temp.seed_trip(b_teranga_std, 'SN','thies', 'SN','dakar',       '08:30',  75, 1500);
  perform pg_temp.seed_trip(b_teranga_std, 'SN','dakar', 'SN','saint-louis', '06:30', 240, 5000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_teranga_vip, 'SN','dakar', 'SN','saint-louis', '14:30', 225, 8000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_teranga_std, 'SN','saint-louis','SN','dakar',  '07:00', 240, 5000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_baobab_std,  'SN','dakar', 'SN','touba',       '06:00', 195, 3500, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_baobab_std,  'SN','touba', 'SN','dakar',       '16:00', 195, 3500, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_baobab_std,  'SN','dakar', 'SN','kaolack',     '08:00', 195, 3500, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_teranga_vip, 'SN','dakar', 'SN','ziguinchor',  '20:00', 510, 9000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_baobab_std,  'SN','dakar', 'SN','tambacounda', '06:00', 450, 8000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_baobab_std,  'SN','dakar', 'SN','mbour',       '09:00',  90, 2000);

  -- ---------------------------------------------------------------
  -- Burkina Faso and Mali (XOF)
  -- ---------------------------------------------------------------
  perform pg_temp.seed_trip(b_faso_std,   'BF','ouagadougou','BF','bobo-dioulasso','07:00', 300, 7000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_faso_std,   'BF','bobo-dioulasso','BF','ouagadougou','07:00', 300, 7000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_faso_std,   'BF','ouagadougou','BF','koudougou',     '08:00',  90, 2500);
  perform pg_temp.seed_trip(b_faso_std,   'BF','ouagadougou','BF','ouahigouya',    '07:30', 195, 4500);
  perform pg_temp.seed_trip(b_djoliba_std,'ML','bamako','ML','segou',              '07:00', 210, 4000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_djoliba_std,'ML','bamako','ML','sikasso',            '06:30', 360, 7500, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_djoliba_std,'ML','segou', 'ML','bamako',             '15:00', 210, 4000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_djoliba_sleep,'ML','bamako','ML','mopti',            '19:00', 540, 12000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_djoliba_std,'ML','bamako','ML','kayes',              '06:00', 480, 11000, 'Arrêt prière & restauration');

  -- ---------------------------------------------------------------
  -- Togo and Bénin (XOF)
  -- ---------------------------------------------------------------
  perform pg_temp.seed_trip(b_golfe_std,   'TG','lome','TG','kara',        '06:30', 390, 7000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_golfe_std,   'TG','kara','TG','lome',        '06:30', 390, 7000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_golfe_std,   'TG','lome','TG','kpalime',     '08:00', 150, 3000);
  perform pg_temp.seed_trip(b_atacora_std, 'BJ','cotonou','BJ','parakou',  '07:00', 420, 8000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_atacora_std, 'BJ','parakou','BJ','cotonou',  '07:00', 420, 8000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_atacora_std, 'BJ','cotonou','BJ','bohicon',  '09:00', 150, 3000);

  -- ---------------------------------------------------------------
  -- The cross-border corridors the market research names.
  -- Every one of these carries a border stop and an ID requirement.
  -- ---------------------------------------------------------------
  perform pg_temp.seed_trip(b_faso_sleep,   'BF','ouagadougou','CI','abidjan',  '15:00', 1080, 25000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_lagune_vip,   'CI','abidjan','BF','ouagadougou',  '15:00', 1080, 25000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_teranga_vip,  'SN','dakar','ML','bamako',         '10:00', 1200, 30000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_djoliba_sleep,'ML','bamako','SN','dakar',         '10:00', 1200, 30000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_djoliba_std,  'ML','bamako','CI','abidjan',       '12:00', 1140, 27500, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_golfe_std,    'TG','lome','BF','ouagadougou',     '14:00',  960, 20000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_atacora_std,  'BJ','cotonou','NE','niamey',       '13:00', 1020, 22000, 'Arrêt prière & restauration');

  -- ---------------------------------------------------------------
  -- Maroc (MAD) — a different currency, VAT rate and fare scale.
  -- ---------------------------------------------------------------
  perform pg_temp.seed_trip(b_atlas_std, 'MA','casablanca','MA','rabat',     '07:00',  90,  40);
  perform pg_temp.seed_trip(b_atlas_std, 'MA','casablanca','MA','rabat',     '12:00',  90,  40);
  perform pg_temp.seed_trip(b_atlas_std, 'MA','rabat','MA','casablanca',     '17:00',  90,  40);
  perform pg_temp.seed_trip(b_atlas_std, 'MA','casablanca','MA','marrakech', '08:00', 210, 120);
  perform pg_temp.seed_trip(b_atlas_vip, 'MA','casablanca','MA','marrakech', '15:00', 195, 180);
  perform pg_temp.seed_trip(b_atlas_std, 'MA','marrakech','MA','casablanca', '08:00', 210, 120);
  perform pg_temp.seed_trip(b_atlas_std, 'MA','marrakech','MA','agadir',     '09:00', 240, 130);
  perform pg_temp.seed_trip(b_atlas_std, 'MA','casablanca','MA','fes',       '07:30', 270, 140);
  perform pg_temp.seed_trip(b_atlas_vip, 'MA','casablanca','MA','tanger',    '08:30', 300, 180);

  -- ---------------------------------------------------------------
  -- Cameroun (XAF)
  -- ---------------------------------------------------------------
  perform pg_temp.seed_trip(b_wouri_std, 'CM','douala','CM','yaounde',    '06:00', 240, 4000);
  perform pg_temp.seed_trip(b_wouri_std, 'CM','douala','CM','yaounde',    '14:00', 240, 4000);
  perform pg_temp.seed_trip(b_wouri_std, 'CM','yaounde','CM','douala',    '07:00', 240, 4000);
  perform pg_temp.seed_trip(b_wouri_std, 'CM','douala','CM','bafoussam',  '07:00', 300, 5000, 'Arrêt prière & restauration');
  perform pg_temp.seed_trip(b_wouri_std, 'CM','douala','CM','kribi',      '08:00', 180, 3500);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. First administrator
--
-- Roles cannot be self-assigned, which means the very first administrator has
-- to be made outside the app. Run this once from the Supabase SQL editor after
-- the person has signed up normally:
--
--     select public.bootstrap_admin('you@yourcompany.com');
--
-- It is revoked from every API role, so it can only be called with the service
-- key or from the dashboard — which is exactly the property we want.
-- ---------------------------------------------------------------------
create or replace function public.bootstrap_admin(p_email text)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
begin
  update public.profiles set role = 'ADMIN'
   where lower(email) = lower(trim(p_email))
   returning * into v_profile;

  if not found then
    raise exception 'NO_SUCH_USER: % — the person must sign up in the app first', p_email;
  end if;

  insert into public.audit_log (actor_id, actor_email, action, entity_type, entity_id, metadata)
  values (v_profile.id, v_profile.email, 'user.bootstrap_admin', 'profile', v_profile.id::text,
          jsonb_build_object('email', v_profile.email));

  return v_profile;
end;
$$;

revoke execute on function public.bootstrap_admin(text) from public, anon, authenticated;
