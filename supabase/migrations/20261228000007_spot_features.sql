-- What a place offers, for the filters on the first page.
create type public.spot_feature as enum ('window', 'power', 'quiet');
alter table public.spots add column features public.spot_feature[] not null default '{}';

-- The demo venue already exists in databases that were made before this change.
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
