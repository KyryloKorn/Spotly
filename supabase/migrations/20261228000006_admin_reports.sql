-- Reports for the admin side. They run with the rights of the person who asks, so the access
-- rules still decide what is counted: a customer would only ever find their own rows.

-- State: all (without attempts that were never paid), booked, waiting, cancelled, unpaid, arrived, no_show.
create function public.search_bookings(p_search text default '', p_state text default 'all')
returns setof public.bookings
language sql
stable
set search_path = ''
as $$
  select b.* from public.bookings as b
  where (
      coalesce(trim(p_search), '') = ''
      or strpos(b.code, upper(trim(p_search))) > 0
      or exists (
        select 1 from public.profiles as p
        where p.id = b.user_id and strpos(lower(p.name), lower(trim(p_search))) > 0
      )
    )
    and case p_state
      when 'booked' then b.status = 'confirmed'
      when 'waiting' then b.status = 'held'
      when 'arrived' then b.attendance = 'arrived'
      when 'no_show' then b.attendance = 'no_show'
      when 'cancelled' then b.status in ('cancelled', 'expired')
        and exists (select 1 from public.payments where booking_id = b.id)
      when 'unpaid' then b.status in ('cancelled', 'expired')
        and not exists (select 1 from public.payments where booking_id = b.id)
      else b.status in ('held', 'confirmed') or exists (select 1 from public.payments where booking_id = b.id)
    end;
$$;

-- Both dates are days in the time zone of the venue and are included.
create function public.search_payments(
  p_search text default '', p_kind public.payment_kind default null,
  p_from date default null, p_to date default null, p_refunded boolean default null
)
returns setof public.payments
language sql
stable
set search_path = ''
as $$
  select p.* from public.payments as p, public.settings as s
  where (p_kind is null or p.kind = p_kind)
    and (p_from is null or p.paid_at >= p_from::timestamp at time zone s.time_zone)
    and (p_to is null or p.paid_at < (p_to + 1)::timestamp at time zone s.time_zone)
    and (p_refunded is null or p_refunded = exists (select 1 from public.refunds where payment_id = p.id))
    and (
      coalesce(trim(p_search), '') = ''
      or exists (
        select 1 from public.bookings as b
        where b.id = p.booking_id and strpos(b.code, upper(trim(p_search))) > 0
      )
      or exists (
        select 1 from public.profiles as person
        where person.id = p.user_id and strpos(lower(person.name), lower(trim(p_search))) > 0
      )
    );
$$;

create function public.payment_totals(
  p_search text default '', p_kind public.payment_kind default null,
  p_from date default null, p_to date default null, p_refunded boolean default null
)
returns table (payments bigint, paid_cents bigint, refunded_cents bigint)
language sql
stable
set search_path = ''
as $$
  select count(*), coalesce(sum(p.amount_cents), 0), coalesce(sum(r.amount_cents), 0)
  from public.search_payments(p_search, p_kind, p_from, p_to, p_refunded) as p
    left join public.refunds as r on r.payment_id = p.id and r.is_returned;
$$;

-- Numbers of the first page. A refund is taken from the month in which its payment was made, so
-- a month here and the same month in the list of payments always show the same sum.
create function public.get_overview()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  cfg public.settings;
  today date;
begin
  if not private.is_staff() then
    raise exception 'not_allowed';
  end if;
  select * into strict cfg from public.settings;
  today := (now() at time zone cfg.time_zone)::date;

  return jsonb_build_object(
    'today', today,
    'members', (
      select count(distinct user_id) from public.memberships
      where status = 'active' and current_period_end + interval '1 day' > now()
    ),
    'months', (
      select jsonb_agg(jsonb_build_object(
        'month', to_char(month, 'YYYY-MM'), 'bookings', bookings, 'memberships', memberships, 'refunded', refunded
      ) order by month)
      from (
        select month,
          coalesce(sum(p.amount_cents - coalesce(r.amount_cents, 0)) filter (where p.kind = 'booking'), 0) as bookings,
          coalesce(sum(p.amount_cents - coalesce(r.amount_cents, 0)) filter (where p.kind = 'membership'), 0) as memberships,
          coalesce(sum(r.amount_cents), 0) as refunded
        from generate_series(date_trunc('month', today::timestamp) - interval '11 months', today, interval '1 month') as month
          left join public.payments as p
            on p.paid_at >= month at time zone cfg.time_zone
            and p.paid_at < (month + interval '1 month') at time zone cfg.time_zone
          left join public.refunds as r on r.payment_id = p.id and r.is_returned
        group by month
      ) as by_month
    ),
    'days', (
      -- Bookings never cross midnight, so each one belongs to the day of its start.
      select jsonb_agg(jsonb_build_object(
        'day', day::date, 'bookings', bookings, 'guests', guests, 'bookedMinutes', booked,
        'openMinutes', case when closed then 0 else open_minutes * places end
      ) order by day)
      from (
        select day,
          count(b.id) as bookings,
          coalesce(sum(b.guests), 0) as guests,
          coalesce(sum(extract(epoch from upper(b.period) - lower(b.period)) / 60), 0)::integer as booked,
          coalesce((
            select extract(epoch from closes - opens) / 60 from public.opening_hours
            where weekday = extract(isodow from day)
          ), 0)::integer as open_minutes,
          (select count(*) from public.spots where active) as places,
          exists (select 1 from public.closed_days as c where c.day = days.day::date) as closed
        from generate_series(today - 6, today + 7, interval '1 day') as days (day)
          left join public.bookings as b
            on b.status = 'confirmed'
            and lower(b.period) >= day::timestamp at time zone cfg.time_zone
            and lower(b.period) < (day::timestamp + interval '1 day') at time zone cfg.time_zone
        group by day
      ) as by_day
    )
  );
end;
$$;

-- Everything a person has to look at. Detail explains why a paid booking no longer fits.
create function public.get_problems()
returns table (
  kind text, since timestamptz, person text, booking_code text, spot text, detail text,
  refund_id uuid, amount_cents integer, currency text
)
language sql
stable
set search_path = ''
as $$
  select
    case r.status when 'failed' then 'refund_failed' else 'refund_waiting' end,
    r.updated_at, person.name, b.code, s.name, null, r.id, r.amount_cents, p.currency
  from public.refunds as r
    join public.payments as p on p.id = r.payment_id
    left join public.bookings as b on b.id = p.booking_id
    left join public.spots as s on s.id = b.spot_id
    left join public.profiles as person on person.id = p.user_id
  where (r.status = 'failed' and r.settled_at is null)
    or (r.status = 'requested' and (
      (r.stripe_refund_id is null and r.created_at < now() - interval '5 minutes')
      or r.created_at < now() - interval '7 days'
    ))
  union all
  select 'membership_unpaid', m.updated_at, person.name, null, null, null, null, null, null
  from public.memberships as m
    left join public.profiles as person on person.id = m.user_id
  where m.status in ('past_due', 'unpaid')
  union all
  select 'booking_conflict', lower(b.period), person.name, b.code, s.name,
    case
      when not s.active then 'spot_off'
      when closed.day is not null then 'day_closed'
      when b.guests > s.seats then 'too_many_guests'
      else 'outside_hours'
    end,
    null, b.amount_cents, b.currency
  from public.bookings as b
    cross join public.settings as cfg
    cross join lateral (
      select lower(b.period) at time zone cfg.time_zone as starts, upper(b.period) at time zone cfg.time_zone as ends
    ) as here
    join public.spots as s on s.id = b.spot_id
    left join public.profiles as person on person.id = b.user_id
    left join public.closed_days as closed on closed.day = here.starts::date
    left join public.opening_hours as hours on hours.weekday = extract(isodow from here.starts)
  where b.status = 'confirmed' and lower(b.period) > now()
    and (
      not s.active or closed.day is not null or b.guests > s.seats or hours.weekday is null
      or here.starts < here.starts::date + hours.opens or here.ends > here.starts::date + hours.closes
    )
  order by 1, 2;
$$;

do $$
declare
  name text;
begin
  foreach name in array array[
    'search_bookings(text, text)', 'search_payments(text, public.payment_kind, date, date, boolean)',
    'payment_totals(text, public.payment_kind, date, date, boolean)', 'get_overview()', 'get_problems()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, service_role', name);
    execute format('grant execute on function public.%s to authenticated', name);
  end loop;
end;
$$;
