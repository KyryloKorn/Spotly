-- The channel of the open maps becomes private: everyone may listen, only the database may write.
create policy "anyone listens to the venue" on realtime.messages for select to anon, authenticated
  using (realtime.topic() = 'venue' and extension = 'broadcast');

create or replace function private.announce_booking()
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
    'taken-times', 'venue', true
  );
  return null;
end;
$$;

create or replace function private.announce_venue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'venue-changed', 'venue', true);
  return null;
end;
$$;
