-- Tells open maps that something changed on a date, without saying what or by whom.
-- The browser then asks for the taken times again.

create function private.announce_booking()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tz text := (select time_zone from public.settings);
  dates date[];
begin
  if tg_op = 'UPDATE' and new.status = old.status and new.spot_id = old.spot_id and new.period = old.period then
    return null;
  end if;

  if tg_op <> 'INSERT' then
    dates := dates || (lower(old.period) at time zone tz)::date;
  end if;
  if tg_op <> 'DELETE' then
    dates := dates || (lower(new.period) at time zone tz)::date;
  end if;

  perform realtime.send(
    jsonb_build_object('dates', (select jsonb_agg(distinct day) from unnest(dates) as day)),
    'taken-times', 'venue', false
  );
  return null;
end;
$$;

create trigger announce_booking
  after insert or update or delete on public.bookings
  for each row execute function private.announce_booking();

create function private.announce_venue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'venue-changed', 'venue', false);
  return null;
end;
$$;

create trigger announce_venue after insert or update or delete on public.spots
  for each statement execute function private.announce_venue();
create trigger announce_venue after insert or update or delete on public.closed_days
  for each statement execute function private.announce_venue();
create trigger announce_venue after insert or update or delete on public.opening_hours
  for each statement execute function private.announce_venue();
create trigger announce_venue after update on public.settings
  for each statement execute function private.announce_venue();

-- Used by the make-admin script. Browsers cannot call it.
create function public.set_user_role(p_email text, p_role public.user_role)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  person uuid;
begin
  update public.profiles set role = p_role
  where id = (select id from auth.users where lower(email) = lower(trim(p_email)))
  returning id into person;
  if person is null then
    return false;
  end if;
  insert into public.activity_log (action, entity, entity_id, details)
  values ('role_changed', 'profile', person, jsonb_build_object('role', p_role));
  return true;
end;
$$;

revoke all on function public.set_user_role(text, public.user_role) from public, anon, authenticated;
grant execute on function public.set_user_role(text, public.user_role) to service_role;
