-- =====================================================================
-- Use invented operator names and generic bus names.
-- The original seed used names of real bus companies and vehicle makers.
-- Safe to re-run: each update only matches the old names.
-- =====================================================================

update public.operators o
set name = m.new_name
from (values
  ('VRL Travels',       'Deccan Dart'),
  ('SRS Travels',       'Cauvery Cruiser'),
  ('KPN Travels',       'Nilgiri Nightline'),
  ('Orange Tours',      'Konkan Kite'),
  ('IntrCity SmartBus', 'Malabar Meteor'),
  ('Zingbus',           'Aravalli Arrow'),
  ('Parveen Travels',   'Godavari Glider'),
  ('Kallada Travels',   'Coastal Comet'),
  ('Neeta Tours',       'Vindhya Voyager'),
  ('SRM Transports',    'Ganga Glide')
) as m(old_name, new_name)
where o.name = m.old_name;

update public.buses b
set name = m.new_name
from (values
  ('Volvo Multi-Axle A/C Sleeper',      'Multi-Axle A/C Sleeper'),
  ('Volvo A/C Seater',                  'A/C Seater 2+2'),
  ('Bharat Benz A/C Semi Sleeper',      'A/C Semi Sleeper'),
  ('Scania Multi-Axle A/C Sleeper',     'Multi-Axle A/C Sleeper'),
  ('Volvo B11R A/C Sleeper',            'A/C Sleeper 2+1'),
  ('Volvo 9600 A/C Sleeper (Washroom)', 'A/C Sleeper with Washroom')
) as m(old_name, new_name)
where b.name = m.old_name;
