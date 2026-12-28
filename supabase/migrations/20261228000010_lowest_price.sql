-- Stripe refuses very small payments. Its limit is EUR 0.50, or a little more when the account uses
-- another currency, so EUR 1 is always safe. The cheapest visit is the shortest one of a member.
create function private.check_lowest_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  discount integer;
  changed_spot integer := case when tg_table_name = 'spots' then (to_jsonb(new) ->> 'id')::integer end;
begin
  -- Locked, so a new price and a new discount saved at the same moment see each other.
  select member_discount_percent into strict discount from public.settings for share;
  if exists (
    select 1
    from public.spots as s
      cross join lateral (
        select case s.price_type when 'fixed' then s.price_cents else round(s.price_cents * s.min_minutes / 60.0) end as cents
      ) as shortest
    where (changed_spot is null or s.id = changed_spot)
      and shortest.cents - case s.type when 'table' then 0 else round(shortest.cents * discount / 100.0) end < 100
  ) then
    raise exception 'price_too_low';
  end if;
  return null;
end;
$$;

create trigger check_lowest_price
  after insert or update of price_cents, price_type, min_minutes, type on public.spots
  for each row execute function private.check_lowest_price();
create trigger check_lowest_price
  after update of member_discount_percent on public.settings
  for each row execute function private.check_lowest_price();
