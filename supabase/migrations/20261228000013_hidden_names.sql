-- A viewer looks at the admin side, but does not learn who the customers are. In the public demo
-- everyone gets this role. Names of others come only to administrators, also when searching.
create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'admin'
  );
$$;
grant execute on function private.is_admin() to authenticated;

drop policy "own profile or staff" on public.profiles;
create policy "own profile or administrator" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

-- The same as before, with a short number instead of a name that may not be read.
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
    r.updated_at, coalesce(person.name, 'User ' || upper(left(p.user_id::text, 4))), b.code, s.name, null, r.id, r.amount_cents, p.currency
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
  select 'booking_refunded', lower(b.period), coalesce(person.name, 'User ' || upper(left(b.user_id::text, 4))), b.code, s.name, null, null, p.returned_by_hand_cents, p.currency
  from public.bookings as b
    join public.payments as p on p.booking_id = b.id
    join public.spots as s on s.id = b.spot_id
    left join public.profiles as person on person.id = b.user_id
  where b.status = 'confirmed' and upper(b.period) > now() and p.returned_by_hand_cents = p.amount_cents
  union all
  select 'membership_unpaid', m.updated_at, coalesce(person.name, 'User ' || upper(left(m.user_id::text, 4))), null, null, null, null, null, null
  from public.memberships as m
    left join public.profiles as person on person.id = m.user_id
  where m.status in ('past_due', 'unpaid')
  union all
  select 'booking_conflict', lower(b.period), coalesce(person.name, 'User ' || upper(left(b.user_id::text, 4))), b.code, s.name,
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
