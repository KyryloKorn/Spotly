-- Someone can also return money by hand in Stripe, all of it or a part, more than once. That sum is
-- kept with the payment. A row in refunds is what Spotly itself returns: always the rest.
alter table public.payments add column returned_by_hand_cents integer not null default 0;
alter table public.payments add constraint payments_returned_by_hand_check
  check (returned_by_hand_cents between 0 and amount_cents);
-- When Stripe was asked about it. An older answer never replaces a newer one.
alter table public.payments add column returned_by_hand_checked_at timestamptz;

-- Zero when everything was already returned by hand.
alter table public.refunds drop constraint refunds_amount_cents_check;
alter table public.refunds add constraint refunds_amount_cents_check check (amount_cents >= 0);

-- Saves how much was returned by hand. A refund of Spotly that has not reached the customer shrinks
-- to the rest, so nobody gets the money twice, and grows again if the one made by hand fails.
-- Returns null for payments that are not ours.
create function public.record_hand_refunds(
  p_payment_intent_id text, p_invoice_id text, p_returned_cents integer, p_asked_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  payment public.payments;
begin
  select * into payment from public.payments
  where stripe_payment_intent_id = p_payment_intent_id or stripe_invoice_id = p_invoice_id
  for update;
  if not found or payment.returned_by_hand_checked_at > p_asked_at then
    return payment.id;
  end if;

  update public.payments
  set returned_by_hand_cents = p_returned_cents, returned_by_hand_checked_at = p_asked_at
  where id = payment.id;
  update public.refunds
  set amount_cents = payment.amount_cents - p_returned_cents, updated_at = now()
  where payment_id = payment.id
    and (status = 'failed' or (status = 'requested' and stripe_refund_id is null))
    and amount_cents <> payment.amount_cents - p_returned_cents;

  if payment.returned_by_hand_cents <> p_returned_cents then
    insert into public.activity_log (action, entity, entity_id, details)
    values (
      'returned_by_hand', case when payment.booking_id is null then 'membership' else 'booking' end,
      coalesce(payment.booking_id, payment.membership_id), jsonb_build_object('amount_cents', p_returned_cents)
    );
  end if;
  return payment.id;
end;
$$;

revoke all on function public.record_hand_refunds(text, text, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.record_hand_refunds(text, text, integer, timestamptz) to service_role;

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
      select * into strict payment from public.payments where booking_id = booking.id for update;
      insert into public.refunds (payment_id, amount_cents, reason)
      values (payment.id, payment.amount_cents - payment.returned_by_hand_cents, 'customer_cancelled');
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

create or replace function public.admin_cancel_booking(p_admin_id uuid, p_booking_id uuid)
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
    select * into strict payment from public.payments where booking_id = booking.id for update;

    update public.bookings
    set status = 'cancelled', cancelled_at = now(), cancelled_by = p_admin_id, attendance = null
    where id = booking.id;
    insert into public.refunds (payment_id, amount_cents, reason)
    values (payment.id, payment.amount_cents - payment.returned_by_hand_cents, 'admin_cancelled');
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

-- The reports count money returned by hand like any other refund.

create or replace function public.search_payments(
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
    and (p_refunded is null or p_refunded = (
      p.returned_by_hand_cents > 0 or exists (select 1 from public.refunds where payment_id = p.id)
    ))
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

create or replace function public.payment_totals(
  p_search text default '', p_kind public.payment_kind default null,
  p_from date default null, p_to date default null, p_refunded boolean default null
)
returns table (payments bigint, paid_cents bigint, refunded_cents bigint)
language sql
stable
set search_path = ''
as $$
  select count(*), coalesce(sum(p.amount_cents), 0), coalesce(sum(p.returned_by_hand_cents + coalesce(r.amount_cents, 0)), 0)
  from public.search_payments(p_search, p_kind, p_from, p_to, p_refunded) as p
    left join public.refunds as r on r.payment_id = p.id and r.is_returned;
$$;

create or replace function public.get_overview()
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
          coalesce(sum(p.amount_cents - p.returned) filter (where p.kind = 'booking'), 0) as bookings,
          coalesce(sum(p.amount_cents - p.returned) filter (where p.kind = 'membership'), 0) as memberships,
          coalesce(sum(p.returned), 0) as refunded
        from generate_series(date_trunc('month', today::timestamp) - interval '11 months', today, interval '1 month') as month
          left join (
            select paid.kind, paid.paid_at, paid.amount_cents,
              paid.returned_by_hand_cents + coalesce(r.amount_cents, 0) as returned
            from public.payments as paid
              left join public.refunds as r on r.payment_id = paid.id and r.is_returned
          ) as p
            on p.paid_at >= month at time zone cfg.time_zone
            and p.paid_at < (month + interval '1 month') at time zone cfg.time_zone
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

create or replace function public.get_problems()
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
  where r.amount_cents > 0 and (
    (r.status = 'failed' and r.settled_at is null)
    or (r.status = 'requested' and (
      (r.stripe_refund_id is null and r.created_at < now() - interval '5 minutes')
      or r.created_at < now() - interval '7 days'
    ))
  )
  union all
  -- All the money is back, but the place is still kept. Only a person knows if that is meant so.
  select 'booking_refunded', lower(b.period), person.name, b.code, s.name, null, null, p.returned_by_hand_cents, p.currency
  from public.bookings as b
    join public.payments as p on p.booking_id = b.id
    join public.spots as s on s.id = b.spot_id
    left join public.profiles as person on person.id = b.user_id
  where b.status = 'confirmed' and upper(b.period) > now() and p.returned_by_hand_cents = p.amount_cents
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
