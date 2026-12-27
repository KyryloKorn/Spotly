-- Errors are raised as short codes, for example 'spot_taken'. The website turns them into text.

create function private.is_member(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- One extra day, because Stripe collects a renewal shortly after the period ends.
  select exists (
    select 1 from public.memberships
    where user_id = p_user_id
      and status = 'active'
      and current_period_end + interval '1 day' > now()
  );
$$;

-- Checks every booking rule except "is it free" and calculates the price. Both the price
-- shown on the screen and the price that is charged come from here.
create function private.check_booking(
  p_user_id uuid,
  p_spot_id integer,
  p_start timestamptz,
  p_minutes integer,
  p_guests integer
)
returns table (price_cents integer, discount_cents integer, currency text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  cfg public.settings;
  spot public.spots;
  hours public.opening_hours;
  local_start timestamp;
  local_end timestamp;
  today date;
  member boolean;
begin
  if p_spot_id is null or p_start is null or p_minutes is null or p_guests is null
    or not isfinite(p_start) then
    raise exception 'bad_request';
  end if;

  select * into strict cfg from public.settings;
  select * into spot from public.spots where id = p_spot_id;

  if not found then
    raise exception 'spot_not_found';
  end if;
  if not spot.active then
    raise exception 'spot_unavailable';
  end if;
  if p_guests < 1 or p_guests > spot.seats then
    raise exception 'wrong_guests';
  end if;
  if p_minutes < spot.min_minutes or p_minutes > spot.max_minutes
    or p_minutes % cfg.slot_minutes <> 0 then
    raise exception 'wrong_length';
  end if;
  if p_start <= now() then
    raise exception 'in_the_past';
  end if;

  member := private.is_member(p_user_id);
  today := (now() at time zone cfg.time_zone)::date;
  local_start := p_start at time zone cfg.time_zone;
  local_end := (p_start + make_interval(mins => p_minutes)) at time zone cfg.time_zone;

  if local_start::date > today + (case when member then cfg.member_window_days else cfg.booking_window_days end) then
    raise exception 'too_far_ahead';
  end if;
  if date_trunc('minute', local_start) <> local_start
    or (extract(hour from local_start) * 60 + extract(minute from local_start))::integer % cfg.slot_minutes <> 0 then
    raise exception 'wrong_start_time';
  end if;

  if exists (select 1 from public.closed_days where day = local_start::date) then
    raise exception 'closed';
  end if;
  select * into hours from public.opening_hours where weekday = extract(isodow from local_start)::integer;
  if not found then
    raise exception 'closed';
  end if;
  if local_start < local_start::date + hours.opens or local_end > local_start::date + hours.closes then
    raise exception 'outside_hours';
  end if;

  price_cents := case spot.price_type
    when 'fixed' then spot.price_cents
    else round(spot.price_cents * p_minutes / 60.0)
  end;
  discount_cents := case
    when member and spot.type <> 'table' then round(price_cents * cfg.member_discount_percent / 100.0)
    else 0
  end;
  currency := cfg.currency;
  return next;
end;
$$;

create function public.get_availability(p_date date)
returns table (spot_id integer, starts_at timestamptz, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.spot_id, lower(b.period), upper(b.period)
  from public.bookings as b, public.settings as s
  where b.period && tstzrange(
      p_date::timestamp at time zone s.time_zone,
      (p_date + 1)::timestamp at time zone s.time_zone
    )
    and (b.status = 'confirmed' or (b.status = 'held' and b.hold_expires_at > now()))
  order by b.spot_id, lower(b.period);
$$;

create function public.quote_booking(p_spot_id integer, p_start timestamptz, p_minutes integer, p_guests integer)
returns table (price_cents integer, discount_cents integer, currency text)
language sql
stable
security definer
set search_path = ''
as $$
  select * from private.check_booking((select auth.uid()), p_spot_id, p_start, p_minutes, p_guests);
$$;

create function public.expire_holds()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  expired integer;
begin
  update public.bookings
  set status = 'expired'
  where id in (
    select id from public.bookings
    where status = 'held' and hold_expires_at <= clock_timestamp()
    for update skip locked
  );
  get diagnostics expired = row_count;
  return expired;
end;
$$;

-- Keeps a place for a customer while they pay. The person and the place are locked first, always
-- in this order, so requests for one place wait in a line instead of blocking each other. The
-- rule bookings_no_overlap stays the final guarantee. Asking again for the same booking returns
-- the first one, so a double click is harmless.
create function public.create_hold(
  p_user_id uuid,
  p_spot_id integer,
  p_start timestamptz,
  p_minutes integer,
  p_guests integer
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  person public.profiles;
  quote record;
  wanted tstzrange;
  booking public.bookings;
begin
  select * into person from public.profiles where id = p_user_id for no key update;
  if not found or person.role <> 'customer' then
    raise exception 'not_allowed';
  end if;
  perform 1 from public.spots where id = p_spot_id for no key update;

  select * into quote from private.check_booking(p_user_id, p_spot_id, p_start, p_minutes, p_guests);
  wanted := tstzrange(p_start, p_start + make_interval(mins => p_minutes), '[)');

  update public.bookings
  set status = 'expired'
  where status = 'held'
    and hold_expires_at <= clock_timestamp()
    and (user_id = p_user_id or (spot_id = p_spot_id and period && wanted));

  select * into booking from public.bookings where user_id = p_user_id and status = 'held';
  if found then
    if booking.spot_id = p_spot_id and booking.period = wanted and booking.guests = p_guests then
      return booking;
    end if;
    raise exception 'hold_exists';
  end if;

  insert into public.bookings
    (user_id, spot_id, period, guests, price_cents, discount_cents, currency, hold_expires_at)
  select p_user_id, p_spot_id, wanted, p_guests, quote.price_cents, quote.discount_cents, quote.currency,
    clock_timestamp() + make_interval(mins => settings.hold_minutes)
  from public.settings
  returning * into booking;
  return booking;
exception
  when exclusion_violation then
    raise exception 'spot_taken';
end;
$$;

create function public.release_hold(p_user_id uuid, p_booking_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bookings
  set status = 'cancelled', cancelled_at = now(), cancelled_by = p_user_id
  where id = p_booking_id and user_id = p_user_id and status = 'held';
  return found;
end;
$$;

revoke all on all functions in schema public from public, anon, authenticated, service_role;
revoke all on function private.is_member(uuid) from public;
revoke all on function private.check_booking(uuid, integer, timestamptz, integer, integer) from public;

grant execute on function public.get_availability(date) to anon, authenticated, service_role;
grant execute on function public.quote_booking(integer, timestamptz, integer, integer) to anon, authenticated, service_role;
grant execute on function public.expire_holds() to service_role;
grant execute on function public.create_hold(uuid, integer, timestamptz, integer, integer) to service_role;
grant execute on function public.release_hold(uuid, uuid) to service_role;

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('expire-holds', '* * * * *', 'select public.expire_holds()');
select cron.schedule(
  'clean-cron-history', '15 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
