-- =====================================================================
-- redBus clone — catalog data (cities, operators, buses, trips, points)
-- Shipped as a migration so every environment, including production, gets it.
-- Idempotent: safe if re-applied.
-- =====================================================================

-- ---------------------------------------------------------------------
-- cities
-- ---------------------------------------------------------------------
insert into public.cities (name, state, slug) values
  ('Bengaluru',  'Karnataka',      'bengaluru'),
  ('Chennai',    'Tamil Nadu',     'chennai'),
  ('Hyderabad',  'Telangana',      'hyderabad'),
  ('Mumbai',     'Maharashtra',    'mumbai'),
  ('Pune',       'Maharashtra',    'pune'),
  ('Delhi',      'Delhi',          'delhi'),
  ('Jaipur',     'Rajasthan',      'jaipur'),
  ('Ahmedabad',  'Gujarat',        'ahmedabad'),
  ('Kochi',      'Kerala',         'kochi'),
  ('Coimbatore', 'Tamil Nadu',     'coimbatore'),
  ('Madurai',    'Tamil Nadu',     'madurai'),
  ('Goa',        'Goa',            'goa'),
  ('Mysuru',     'Karnataka',      'mysuru'),
  ('Vijayawada', 'Andhra Pradesh', 'vijayawada'),
  ('Tirupati',   'Andhra Pradesh', 'tirupati')
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- operators
-- ---------------------------------------------------------------------
insert into public.operators (name, rating, brand_color, amenities)
select * from (values
  ('VRL Travels',          4.3, '#C62828', array['Charging Point','Water Bottle','Blanket']),
  ('SRS Travels',          4.1, '#1565C0', array['Charging Point','Reading Light']),
  ('KPN Travels',          4.4, '#2E7D32', array['Charging Point','Water Bottle','WiFi']),
  ('Orange Tours',         4.2, '#EF6C00', array['Charging Point','Blanket','Movie']),
  ('IntrCity SmartBus',    4.6, '#6A1B9A', array['WiFi','Charging Point','Washroom','Live Tracking']),
  ('Zingbus',              4.5, '#00838F', array['Charging Point','Live Tracking','Water Bottle']),
  ('Parveen Travels',      4.0, '#4E342E', array['Charging Point','Blanket']),
  ('Kallada Travels',      4.2, '#AD1457', array['Charging Point','Water Bottle','Blanket']),
  ('Neeta Tours',          3.9, '#37474F', array['Charging Point']),
  ('SRM Transports',       4.1, '#0277BD', array['Charging Point','Reading Light','Water Bottle'])
) v(name, rating, brand_color, amenities)
where not exists (select 1 from public.operators o where o.name = v.name);

-- ---------------------------------------------------------------------
-- layout generators (temporary helpers, dropped at the end of this file)
-- Seat ids: L<n> on the lower deck, U<n> on the upper deck.
-- ---------------------------------------------------------------------

-- 2+2 seater: cols 0,1 | aisle 2 | cols 3,4
create or replace function pg_temp.layout_seater_2x2(p_rows int)
returns jsonb language plpgsql as $$
declare seats jsonb := '[]'; n int := 0; r int; c int;
begin
  for r in 0 .. p_rows - 1 loop
    foreach c in array array[0,1,3,4] loop
      n := n + 1;
      seats := seats || jsonb_build_object('id', 'L' || n, 'row', r, 'col', c,
                 'kind', 'seater', 'rowSpan', 1, 'ladies', (r < 2 and c in (0,1)));
    end loop;
  end loop;
  return jsonb_build_object('aisleCols', jsonb_build_array(2),
           'decks', jsonb_build_array(jsonb_build_object('key','lower','rows',p_rows,'cols',5,'seats',seats)));
end $$;

-- 2+1 semi-sleeper seater: cols 0,1 | aisle 2 | col 3
create or replace function pg_temp.layout_seater_2x1(p_rows int)
returns jsonb language plpgsql as $$
declare seats jsonb := '[]'; n int := 0; r int; c int;
begin
  for r in 0 .. p_rows - 1 loop
    foreach c in array array[0,1,3] loop
      n := n + 1;
      seats := seats || jsonb_build_object('id', 'L' || n, 'row', r, 'col', c,
                 'kind', 'seater', 'rowSpan', 1, 'ladies', (r < 2 and c = 3));
    end loop;
  end loop;
  return jsonb_build_object('aisleCols', jsonb_build_array(2),
           'decks', jsonb_build_array(jsonb_build_object('key','lower','rows',p_rows,'cols',4,'seats',seats)));
end $$;

-- 2+1 sleeper, two decks: cols 0,1 | aisle 2 | col 3; each berth spans 2 rows
create or replace function pg_temp.layout_sleeper_2x1(p_berth_rows int)
returns jsonb language plpgsql as $$
declare lower_seats jsonb := '[]'; upper_seats jsonb := '[]'; n int := 0; r int; c int;
begin
  for r in 0 .. p_berth_rows - 1 loop
    foreach c in array array[0,1,3] loop
      n := n + 1;
      lower_seats := lower_seats || jsonb_build_object('id', 'L' || n, 'row', r * 2, 'col', c,
                       'kind', 'sleeper', 'rowSpan', 2, 'ladies', (r = 0 and c = 3));
      upper_seats := upper_seats || jsonb_build_object('id', 'U' || n, 'row', r * 2, 'col', c,
                       'kind', 'sleeper', 'rowSpan', 2, 'ladies', (r = 0 and c = 3));
    end loop;
  end loop;
  return jsonb_build_object('aisleCols', jsonb_build_array(2),
           'decks', jsonb_build_array(
             jsonb_build_object('key','lower','rows',p_berth_rows*2,'cols',4,'seats',lower_seats),
             jsonb_build_object('key','upper','rows',p_berth_rows*2,'cols',4,'seats',upper_seats)));
end $$;

-- ---------------------------------------------------------------------
-- buses (12)
-- ---------------------------------------------------------------------
insert into public.buses (operator_id, name, bus_type, layout, total_seats, amenities)
select o.id, v.name, v.bus_type::public.bus_type, v.layout, v.total_seats, v.amenities
from (values
  ('VRL Travels',       'Volvo Multi-Axle A/C Sleeper',        'AC_SLEEPER',      pg_temp.layout_sleeper_2x1(5), 30, array['Charging Point','Blanket','Water Bottle']),
  ('VRL Travels',       'Volvo A/C Seater',                    'AC_SEATER',       pg_temp.layout_seater_2x2(10), 40, array['Charging Point','Water Bottle']),
  ('SRS Travels',       'Bharat Benz A/C Semi Sleeper',        'AC_SEMI_SLEEPER', pg_temp.layout_seater_2x1(12), 36, array['Charging Point','Reading Light']),
  ('KPN Travels',       'Scania Multi-Axle A/C Sleeper',       'AC_SLEEPER',      pg_temp.layout_sleeper_2x1(5), 30, array['Charging Point','WiFi','Water Bottle']),
  ('Orange Tours',      'Volvo B11R A/C Sleeper',              'AC_SLEEPER',      pg_temp.layout_sleeper_2x1(5), 30, array['Charging Point','Blanket','Movie']),
  ('IntrCity SmartBus', 'Volvo 9600 A/C Sleeper (Washroom)',   'AC_SLEEPER',      pg_temp.layout_sleeper_2x1(5), 30, array['WiFi','Charging Point','Washroom','Live Tracking']),
  ('Zingbus',           'A/C Seater / Sleeper',                'AC_SEMI_SLEEPER', pg_temp.layout_seater_2x1(12), 36, array['Charging Point','Live Tracking']),
  ('Parveen Travels',   'Non A/C Seater 2+2',                  'NON_AC_SEATER',   pg_temp.layout_seater_2x2(10), 40, array['Charging Point']),
  ('Kallada Travels',   'Volvo Multi-Axle A/C Sleeper',        'AC_SLEEPER',      pg_temp.layout_sleeper_2x1(5), 30, array['Charging Point','Water Bottle','Blanket']),
  ('Neeta Tours',       'Non A/C Sleeper 2+1',                 'NON_AC_SLEEPER',  pg_temp.layout_sleeper_2x1(5), 30, array['Charging Point']),
  ('SRM Transports',    'A/C Semi Sleeper 2+1',                'AC_SEMI_SLEEPER', pg_temp.layout_seater_2x1(12), 36, array['Charging Point','Reading Light']),
  ('KPN Travels',       'A/C Seater 2+2 Executive',            'AC_SEATER',       pg_temp.layout_seater_2x2(10), 40, array['Charging Point','Water Bottle','WiFi'])
) v(operator_name, name, bus_type, layout, total_seats, amenities)
join public.operators o on o.name = v.operator_name
where not exists (select 1 from public.buses b where b.name = v.name and b.operator_id = o.id);

-- ---------------------------------------------------------------------
-- trips: 10 popular pairs × 4 departures = 40 trips
-- ---------------------------------------------------------------------
create temp table seed_pairs (from_slug text, to_slug text, minutes int, fare numeric);
insert into seed_pairs values
  ('bengaluru','chennai',   390,  750),
  ('chennai',  'bengaluru', 390,  750),
  ('bengaluru','hyderabad', 540,  950),
  ('hyderabad','bengaluru', 540,  950),
  ('mumbai',   'pune',      210,  450),
  ('pune',     'mumbai',    210,  450),
  ('delhi',    'jaipur',    330,  650),
  ('jaipur',   'delhi',     330,  650),
  ('bengaluru','kochi',     600,  1100),
  ('chennai',  'madurai',   450,  700),
  ('hyderabad','vijayawada',360,  600),
  ('bengaluru','goa',       720,  1250),
  ('bengaluru','mysuru',    180,  350),
  ('chennai',  'tirupati',  240,  400),
  ('mumbai',   'ahmedabad', 540,  900),
  ('coimbatore','bengaluru',420,  800);

-- Four departures per pair, cycling through buses so every route has a mix of types.
insert into public.trips (bus_id, from_city_id, to_city_id, departure_time, duration_minutes, base_fare)
select
  (select id from public.buses order by id offset ((p.rn * 4 + d.i) % (select count(*) from public.buses)) limit 1),
  fc.id, tc.id,
  d.dep,
  p.minutes + (d.i * 15),
  p.fare + (d.i * 60)
from (select *, row_number() over () as rn from seed_pairs) p
join public.cities fc on fc.slug = p.from_slug
join public.cities tc on tc.slug = p.to_slug
cross join (values (0, time '06:30'), (1, time '14:00'), (2, time '21:00'), (3, time '23:15')) d(i, dep)
where not exists (
  select 1 from public.trips t where t.from_city_id = fc.id and t.to_city_id = tc.id
);

-- ---------------------------------------------------------------------
-- boarding / dropping points: three per city, attached to every trip
-- ---------------------------------------------------------------------
create temp table seed_points (slug text, name text, address text, offset_minutes int);
insert into seed_points values
  ('bengaluru','Majestic',         'Kempegowda Bus Station, Gate 3',         0),
  ('bengaluru','Silk Board',       'Near Silk Board Junction flyover',       30),
  ('bengaluru','Electronic City',  'Infosys Gate, Phase 1',                  50),
  ('chennai',  'Koyambedu',        'CMBT Omni Bus Stand',                    0),
  ('chennai',  'Guindy',           'Kathipara Junction, near Metro',         25),
  ('chennai',  'Tambaram',         'GST Road, Tambaram Sanatorium',          45),
  ('hyderabad','Miyapur',          'Miyapur Metro Station',                  0),
  ('hyderabad','Ameerpet',         'Ameerpet X Roads',                       25),
  ('hyderabad','LB Nagar',         'LB Nagar Ring Road',                     55),
  ('mumbai',   'Dadar',            'Dadar East, near Pritam Hotel',          0),
  ('mumbai',   'Sion',             'Sion Circle, Highway',                   15),
  ('mumbai',   'Vashi',            'Vashi Plaza, Sector 17',                 40),
  ('pune',     'Wakad',            'Wakad Bridge, Hinjewadi Road',           0),
  ('pune',     'Shivajinagar',     'Shivajinagar ST Stand',                  20),
  ('pune',     'Swargate',         'Swargate Bus Depot',                     35),
  ('delhi',    'Kashmere Gate',    'ISBT Kashmere Gate',                     0),
  ('delhi',    'Dhaula Kuan',      'Dhaula Kuan Metro',                      30),
  ('delhi',    'Gurugram',         'IFFCO Chowk',                            60),
  ('jaipur',   'Sindhi Camp',      'Sindhi Camp Bus Stand',                  0),
  ('jaipur',   'Narayan Singh Circle','Tonk Road',                           15),
  ('jaipur',   'Pratap Nagar',     'Sanganer, Tonk Road',                    30),
  ('ahmedabad','Paldi',            'Paldi Char Rasta',                       0),
  ('ahmedabad','Iskcon',           'Iskcon Cross Road, SG Highway',          20),
  ('ahmedabad','Narol',            'Narol Circle',                           40),
  ('kochi',    'Vytilla',          'Vytilla Mobility Hub',                   0),
  ('kochi',    'Edappally',        'Edappally Toll, near Lulu Mall',         20),
  ('kochi',    'Aluva',            'Aluva Metro Station',                    40),
  ('coimbatore','Gandhipuram',     'Gandhipuram Central Bus Stand',          0),
  ('coimbatore','Saravanampatti',  'Saravanampatti, Sathy Road',             20),
  ('coimbatore','Hope College',    'Hope College Junction, Avinashi Road',   30),
  ('madurai',  'Mattuthavani',     'MGR Integrated Bus Stand',               0),
  ('madurai',  'Periyar',          'Periyar Bus Stand',                      20),
  ('madurai',  'Kalavasal',        'Kalavasal Junction',                     30),
  ('goa',      'Panaji',           'Kadamba Bus Stand',                      0),
  ('goa',      'Mapusa',           'Mapusa Bus Stand',                       25),
  ('goa',      'Margao',           'Margao KTC Bus Stand',                   50),
  ('mysuru',   'Mysuru Bus Stand', 'KSRTC Central Bus Stand',                0),
  ('mysuru',   'Columbia Asia',    'Columbia Asia Hospital, Ring Road',      15),
  ('mysuru',   'Infosys Gate',     'Infosys Campus, Hebbal',                 25),
  ('vijayawada','Benz Circle',     'Benz Circle, MG Road',                   0),
  ('vijayawada','PNBS',            'Pandit Nehru Bus Station',               15),
  ('vijayawada','Gannavaram',      'Gannavaram Airport Road',                40),
  ('tirupati', 'Tirupati Bus Stand','Central Bus Station',                   0),
  ('tirupati', 'Alipiri',          'Alipiri Toll Gate',                      15),
  ('tirupati', 'Renigunta',        'Renigunta Junction',                     30);

insert into public.boarding_points (trip_id, name, address, offset_minutes)
select t.id, sp.name, sp.address, sp.offset_minutes
from public.trips t
join public.cities c on c.id = t.from_city_id
join seed_points sp on sp.slug = c.slug
where not exists (select 1 from public.boarding_points bp where bp.trip_id = t.id);

insert into public.dropping_points (trip_id, name, address, offset_minutes)
select t.id, sp.name, sp.address, t.duration_minutes - 60 + sp.offset_minutes
from public.trips t
join public.cities c on c.id = t.to_city_id
join seed_points sp on sp.slug = c.slug
where not exists (select 1 from public.dropping_points dp where dp.trip_id = t.id);

drop function if exists pg_temp.layout_seater_2x2(int);
drop function if exists pg_temp.layout_seater_2x1(int);
drop function if exists pg_temp.layout_sleeper_2x1(int);

drop table if exists seed_pairs;
drop table if exists seed_points;
