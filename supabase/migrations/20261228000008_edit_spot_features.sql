drop function public.update_spot(uuid, integer, text, integer, integer, boolean);

create function public.update_spot(
  p_admin_id uuid, p_spot_id integer, p_name text, p_seats integer, p_price_cents integer, p_active boolean,
  p_features public.spot_feature[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before public.spots;
  after public.spots;
  -- Always in the same order, so ticking the same boxes again is not a change.
  wanted public.spot_feature[] := array(select distinct feature from unnest(p_features) as feature order by feature);
begin
  perform private.require_admin(p_admin_id);
  select * into before from public.spots where id = p_spot_id for no key update;
  if not found then
    raise exception 'spot_not_found';
  end if;

  update public.spots
  set name = trim(p_name), seats = p_seats, price_cents = p_price_cents, active = p_active, features = wanted
  where id = p_spot_id
    and (name, seats, price_cents, active, features)
      is distinct from (trim(p_name), p_seats, p_price_cents, p_active, wanted)
  returning * into after;
  if found then
    insert into public.activity_log (actor_id, action, entity, entity_id, details)
    values (p_admin_id, 'spot_changed', 'spot', p_spot_id,
      jsonb_build_object('name', after.name, 'changes', private.changes(to_jsonb(before), to_jsonb(after))));
  end if;
exception
  when unique_violation then
    raise exception 'name_taken';
  when check_violation or not_null_violation then
    raise exception 'bad_request';
end;
$$;

revoke all on function public.update_spot(uuid, integer, text, integer, integer, boolean, public.spot_feature[])
  from public, anon, authenticated;
grant execute on function public.update_spot(uuid, integer, text, integer, integer, boolean, public.spot_feature[])
  to service_role;
