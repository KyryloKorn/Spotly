-- The invented demo venue. Positions use the units of the zone's map.

insert into public.zones (name, position, map_width, map_height) values
  ('Café', 1, 1000, 600),
  ('Coworking', 2, 1000, 600);

insert into public.spots
  (zone_id, type, name, seats, price_type, price_cents, min_minutes, max_minutes, shape, x, y, width, height)
select
  (select id from public.zones where name = 'Café'),
  'table', 'Table ' || number, seats, 'fixed', 1000, 90, 180, shape::public.spot_shape, x, y, width, height
from (values
  (1, 2, 'round', 80, 60, 80, 80),
  (2, 2, 'round', 250, 60, 80, 80),
  (3, 2, 'round', 420, 60, 80, 80),
  (4, 2, 'round', 590, 60, 80, 80),
  (5, 4, 'rect', 80, 230, 120, 90),
  (6, 4, 'rect', 270, 230, 120, 90),
  (7, 4, 'rect', 460, 230, 120, 90),
  (8, 4, 'rect', 80, 410, 120, 90),
  (9, 4, 'rect', 270, 410, 120, 90),
  (10, 6, 'rect', 460, 410, 180, 90),
  (11, 6, 'rect', 720, 230, 180, 90),
  (12, 8, 'rect', 720, 410, 220, 100)
) as t (number, seats, shape, x, y, width, height);

insert into public.spots
  (zone_id, type, name, seats, price_type, price_cents, min_minutes, max_minutes, x, y, width, height)
select
  (select id from public.zones where name = 'Coworking'),
  'workspace', 'Desk ' || number, 1, 'hourly', 400, 60, 480, x, y, 100, 60
from (values
  (1, 60, 60), (2, 180, 60), (3, 300, 60), (4, 420, 60),
  (5, 60, 140), (6, 180, 140), (7, 300, 140), (8, 420, 140),
  (9, 60, 340), (10, 180, 340), (11, 300, 340),
  (12, 60, 420), (13, 180, 420), (14, 300, 420)
) as t (number, x, y);

insert into public.spots
  (zone_id, type, name, seats, price_type, price_cents, min_minutes, max_minutes, x, y, width, height)
values
  ((select id from public.zones where name = 'Coworking'),
   'room', 'Meeting room', 8, 'hourly', 1500, 60, 480, 640, 60, 300, 240);

-- What each place offers.
update public.spots set features = demo.features::public.spot_feature[]
from (values
  ('Table 1', '{window,power,quiet}'), ('Table 2', '{window,power}'), ('Table 3', '{window}'), ('Table 4', '{window}'),
  ('Table 5', '{power,quiet}'), ('Table 6', '{power}'), ('Table 8', '{quiet}'), ('Table 10', '{power}'), ('Table 12', '{power}'),
  ('Desk 1', '{window,power}'), ('Desk 2', '{window,power}'), ('Desk 3', '{window,power}'), ('Desk 4', '{window,power}'),
  ('Desk 5', '{power}'), ('Desk 6', '{power}'), ('Desk 7', '{power}'), ('Desk 8', '{power}'),
  ('Desk 9', '{power,quiet}'), ('Desk 10', '{power,quiet}'), ('Desk 11', '{power}'),
  ('Desk 12', '{power,quiet}'), ('Desk 13', '{power,quiet}'), ('Desk 14', '{power}'),
  ('Meeting room', '{power,quiet}')
) as demo (name, features)
where spots.name = demo.name;
