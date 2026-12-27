-- The refund rule of a booking is the one that was shown when it was made. A later change of the
-- settings applies only to new bookings.
alter table public.bookings add column cancel_hours integer;
update public.bookings set cancel_hours = (select cancel_hours from public.settings);
alter table public.bookings alter column cancel_hours set not null;
alter table public.bookings alter column cancel_hours set default 0;

create function private.keep_refund_rule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.cancel_hours := (select cancel_hours from public.settings);
  return new;
end;
$$;

create trigger keep_refund_rule
  before insert on public.bookings
  for each row execute function private.keep_refund_rule();

-- Set when a refund failed in Stripe and the money was returned in another way.
alter table public.refunds add column settled_at timestamptz;
alter table public.refunds add check (settled_at is null or status = 'failed');
-- Whether this money is no longer ours. Every report uses this one rule.
alter table public.refunds add column is_returned boolean not null
  generated always as (status <> 'failed' or settled_at is not null) stored;

create or replace function public.cancel_booking(p_user_id uuid, p_booking_id uuid, p_expect_refund boolean)
returns table (refunded boolean, refund_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings;
  payment public.payments;
  in_time boolean;
begin
  select * into booking from public.bookings
  where id = p_booking_id and user_id = p_user_id for update;
  if not found then
    raise exception 'booking_not_found';
  end if;

  if booking.status = 'confirmed' then
    if lower(booking.period) <= clock_timestamp() then
      raise exception 'already_started';
    end if;
    in_time := lower(booking.period) - make_interval(hours => booking.cancel_hours) >= clock_timestamp();
    if in_time is distinct from p_expect_refund then
      raise exception 'refund_rule_changed';
    end if;

    update public.bookings
    set status = 'cancelled', cancelled_at = now(), cancelled_by = p_user_id, attendance = null
    where id = booking.id;

    if in_time then
      select * into strict payment from public.payments where booking_id = booking.id;
      insert into public.refunds (payment_id, amount_cents, reason)
      values (payment.id, payment.amount_cents, 'customer_cancelled');
    end if;
    insert into public.activity_log (actor_id, action, entity, entity_id, details)
    values (p_user_id, 'booking_cancelled', 'booking', booking.id, jsonb_build_object('refund', in_time));
  elsif booking.status <> 'cancelled' then
    raise exception 'not_confirmed';
  end if;

  return query
    select r.id is not null, case when r.status = 'requested' and r.stripe_refund_id is null then r.id end
    from public.bookings as b
      left join public.payments as p on p.booking_id = b.id
      left join public.refunds as r on r.payment_id = p.id
    where b.id = booking.id;
end;
$$;

-- Every function below asks this first, so a mistake on the website cannot give rights to others.
create function private.require_admin(p_admin_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where id = p_admin_id and role = 'admin') then
    raise exception 'admins_only';
  end if;
end;
$$;

-- An administrator always returns the whole amount. A repeated call changes nothing and returns
-- the refund that still has to be sent to Stripe.
create function public.admin_cancel_booking(p_admin_id uuid, p_booking_id uuid)
returns table (refunded boolean, refund_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings;
  payment public.payments;
begin
  perform private.require_admin(p_admin_id);
  select * into booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'booking_not_found';
  end if;

  if booking.status = 'confirmed' then
    if upper(booking.period) <= clock_timestamp() then
      raise exception 'already_over';
    end if;
    select * into strict payment from public.payments where booking_id = booking.id;

    update public.bookings
    set status = 'cancelled', cancelled_at = now(), cancelled_by = p_admin_id, attendance = null
    where id = booking.id;
    insert into public.refunds (payment_id, amount_cents, reason)
    values (payment.id, payment.amount_cents, 'admin_cancelled');
    insert into public.activity_log (actor_id, action, entity, entity_id, details)
    values (p_admin_id, 'booking_cancelled', 'booking', booking.id, jsonb_build_object('refund', true));
  elsif booking.status <> 'cancelled' then
    raise exception 'not_confirmed';
  end if;

  return query
    select r.id is not null, case when r.status = 'requested' and r.stripe_refund_id is null then r.id end
    from public.bookings as b
      left join public.payments as p on p.booking_id = b.id
      left join public.refunds as r on r.payment_id = p.id
    where b.id = booking.id;
end;
$$;

-- Null takes the mark back. Someone can come a little early, but nobody is late before the start.
create function public.set_attendance(p_admin_id uuid, p_booking_id uuid, p_attendance public.attendance)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings;
begin
  perform private.require_admin(p_admin_id);
  select * into booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'booking_not_found';
  end if;
  if booking.status <> 'confirmed' then
    raise exception 'not_confirmed';
  end if;
  if (p_attendance = 'arrived' and lower(booking.period) > now() + interval '1 hour')
    or (p_attendance = 'no_show' and lower(booking.period) > now()) then
    raise exception 'too_early';
  end if;
  if booking.attendance is not distinct from p_attendance then
    return;
  end if;

  update public.bookings set attendance = p_attendance where id = booking.id;
  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (p_admin_id, 'attendance_changed', 'booking', booking.id,
    jsonb_build_object('from', booking.attendance, 'to', p_attendance));
end;
$$;

create function public.settle_refund(p_admin_id uuid, p_refund_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  refund public.refunds;
begin
  perform private.require_admin(p_admin_id);
  select * into refund from public.refunds where id = p_refund_id for update;
  if not found or refund.status <> 'failed' then
    raise exception 'refund_not_failed';
  end if;
  if refund.settled_at is not null then
    return;
  end if;

  update public.refunds set settled_at = now(), updated_at = now() where id = refund.id;
  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  select p_admin_id, 'refund_settled', 'booking', booking_id, jsonb_build_object('amount_cents', refund.amount_cents)
  from public.payments where id = refund.payment_id;
end;
$$;

-- Only the changed values, each as [old, new].
create function private.changes(p_old jsonb, p_new jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(key, jsonb_build_array(p_old -> key, value)), '{}')
  from jsonb_each(p_new) where value is distinct from p_old -> key;
$$;

create function public.update_spot(
  p_admin_id uuid, p_spot_id integer, p_name text, p_seats integer, p_price_cents integer, p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before public.spots;
  after public.spots;
begin
  perform private.require_admin(p_admin_id);
  select * into before from public.spots where id = p_spot_id for no key update;
  if not found then
    raise exception 'spot_not_found';
  end if;

  update public.spots
  set name = trim(p_name), seats = p_seats, price_cents = p_price_cents, active = p_active
  where id = p_spot_id and (name, seats, price_cents, active) is distinct from (trim(p_name), p_seats, p_price_cents, p_active)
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

create function public.update_settings(
  p_admin_id uuid, p_booking_window_days integer, p_member_window_days integer,
  p_member_discount_percent integer, p_cancel_hours integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before public.settings;
  after public.settings;
begin
  perform private.require_admin(p_admin_id);
  if p_member_window_days < p_booking_window_days then
    raise exception 'member_window_too_short';
  end if;
  select * into strict before from public.settings for update;

  update public.settings
  set booking_window_days = p_booking_window_days, member_window_days = p_member_window_days,
    member_discount_percent = p_member_discount_percent, cancel_hours = p_cancel_hours
  where (booking_window_days, member_window_days, member_discount_percent, cancel_hours)
    is distinct from (p_booking_window_days, p_member_window_days, p_member_discount_percent, p_cancel_hours)
  returning * into after;
  if found then
    insert into public.activity_log (actor_id, action, entity, details)
    values (p_admin_id, 'settings_changed', 'settings',
      jsonb_build_object('changes', private.changes(to_jsonb(before), to_jsonb(after))));
  end if;
exception
  when check_violation or not_null_violation then
    raise exception 'bad_request';
end;
$$;

create function private.week()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(weekday, to_char(opens, 'HH24:MI') || '–' || to_char(closes, 'HH24:MI')), '{}')
  from public.opening_hours;
$$;

-- Takes the whole week as [{"weekday": 1, "opens": "08:00", "closes": "22:00"}]. Days that are
-- missing are closed.
create function public.update_opening_hours(p_admin_id uuid, p_hours jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before jsonb;
  after jsonb;
begin
  perform private.require_admin(p_admin_id);
  if jsonb_typeof(p_hours) is distinct from 'array' then
    raise exception 'bad_request';
  end if;
  -- Two administrators saving at once would mix their weeks.
  perform 1 from public.settings for update;
  before := private.week();

  delete from public.opening_hours as saved
  where not exists (
    select 1 from jsonb_to_recordset(p_hours) as wanted (weekday integer) where wanted.weekday = saved.weekday
  );
  insert into public.opening_hours (weekday, opens, closes)
  select weekday, opens, closes from jsonb_to_recordset(p_hours) as wanted (weekday integer, opens time, closes time)
  on conflict (weekday) do update set opens = excluded.opens, closes = excluded.closes;

  after := private.week();
  if before <> after then
    insert into public.activity_log (actor_id, action, entity, details)
    select p_admin_id, 'hours_changed', 'settings', jsonb_build_object('changes', jsonb_object_agg(
      day, jsonb_build_array(before -> day::text, after -> day::text)
    ))
    from generate_series(1, 7) as day
    where before -> day::text is distinct from after -> day::text;
  end if;
exception
  when check_violation or not_null_violation or cardinality_violation or data_exception then
    raise exception 'bad_request';
end;
$$;

create function public.set_closed_day(p_admin_id uuid, p_day date, p_closed boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin(p_admin_id);
  if p_closed then
    if p_day < (select (now() at time zone time_zone)::date from public.settings) then
      raise exception 'in_the_past';
    end if;
    insert into public.closed_days (day, reason) values (p_day, nullif(trim(p_reason), ''))
    on conflict (day) do nothing;
  else
    delete from public.closed_days where day = p_day;
  end if;
  if found then
    insert into public.activity_log (actor_id, action, entity, entity_id, details)
    values (p_admin_id, case when p_closed then 'day_closed' else 'day_opened' end, 'day', p_day,
      jsonb_strip_nulls(jsonb_build_object('reason', case when p_closed then nullif(trim(p_reason), '') end)));
  end if;
exception
  when check_violation or not_null_violation then
    raise exception 'bad_request';
end;
$$;

-- Keeps the result of a comparison with Stripe. The daily check has no person behind it.
create function public.record_stripe_check(p_admin_id uuid, p_result jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_admin_id is not null then
    perform private.require_admin(p_admin_id);
  end if;
  insert into public.activity_log (actor_id, action, entity, details)
  values (p_admin_id, 'stripe_checked', 'payments', p_result);
end;
$$;

do $$
declare
  name text;
begin
  foreach name in array array[
    'admin_cancel_booking(uuid, uuid)', 'set_attendance(uuid, uuid, public.attendance)', 'settle_refund(uuid, uuid)',
    'update_spot(uuid, integer, text, integer, integer, boolean)',
    'update_settings(uuid, integer, integer, integer, integer)', 'update_opening_hours(uuid, jsonb)',
    'set_closed_day(uuid, date, boolean, text)', 'record_stripe_check(uuid, jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', name);
    execute format('grant execute on function public.%s to service_role', name);
  end loop;
end;
$$;
