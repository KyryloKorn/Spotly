-- When Stripe was asked about the subscription. An older answer never replaces a newer one.
alter table public.memberships add column synced_at timestamptz not null default now();
-- Set when the membership will not be renewed.
alter table public.memberships add column ends_at timestamptz;
alter table public.memberships drop column cancel_at_period_end;

-- Two requests at once can create two customers in Stripe. The first saved one is used.
create function public.save_stripe_customer(p_user_id uuid, p_customer_id text)
returns text
language sql
security definer
set search_path = ''
as $$
  update public.profiles set stripe_customer_id = coalesce(stripe_customer_id, p_customer_id)
  where id = p_user_id
  returning stripe_customer_id;
$$;

-- Saves the current state of a subscription. Returns null for customers that are not ours.
create function public.sync_membership(
  p_event_id text,
  p_event_type text,
  p_subscription_id text,
  p_customer_id text,
  p_status text,
  p_period_end timestamptz,
  p_ends_at timestamptz,
  p_synced_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  person uuid;
  membership uuid;
begin
  if p_event_id is not null then
    insert into public.stripe_events (id, type) values (p_event_id, p_event_type) on conflict do nothing;
  end if;

  update public.memberships
  set status = p_status, current_period_end = p_period_end, ends_at = p_ends_at,
    synced_at = p_synced_at, updated_at = now()
  where stripe_subscription_id = p_subscription_id and synced_at <= p_synced_at;

  select id into membership from public.memberships where stripe_subscription_id = p_subscription_id;
  if found then
    return membership;
  end if;

  select id into person from public.profiles where stripe_customer_id = p_customer_id;
  if not found then
    return null;
  end if;
  insert into public.memberships
    (user_id, stripe_subscription_id, status, current_period_end, ends_at, synced_at)
  values (person, p_subscription_id, p_status, p_period_end, p_ends_at, p_synced_at)
  on conflict (stripe_subscription_id) do update
    set status = excluded.status, current_period_end = excluded.current_period_end,
      ends_at = excluded.ends_at, synced_at = excluded.synced_at, updated_at = now()
    where memberships.synced_at <= excluded.synced_at;
  select id into membership from public.memberships where stripe_subscription_id = p_subscription_id;
  return membership;
end;
$$;

create function public.record_membership_payment(
  p_membership_id uuid,
  p_invoice_id text,
  p_amount_cents integer,
  p_currency text,
  p_paid_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.payments
    (kind, user_id, membership_id, amount_cents, currency, stripe_invoice_id, paid_at)
  select 'membership', user_id, id, p_amount_cents, lower(p_currency), p_invoice_id, p_paid_at
  from public.memberships where id = p_membership_id
  on conflict (stripe_invoice_id) do nothing;
  return found;
end;
$$;

revoke all on function public.save_stripe_customer(uuid, text) from public, anon, authenticated;
revoke all on function public.sync_membership(text, text, text, text, text, timestamptz, timestamptz, timestamptz)
  from public, anon, authenticated;
revoke all on function public.record_membership_payment(uuid, text, integer, text, timestamptz)
  from public, anon, authenticated;

grant execute on function public.save_stripe_customer(uuid, text) to service_role;
grant execute on function public.sync_membership(text, text, text, text, text, timestamptz, timestamptz, timestamptz)
  to service_role;
grant execute on function public.record_membership_payment(uuid, text, integer, text, timestamptz) to service_role;
