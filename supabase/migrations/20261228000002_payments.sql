-- Links a payment page to a waiting booking. Returns false when the booking no longer waits.
create function public.attach_checkout(p_booking_id uuid, p_session_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bookings set checkout_session_id = p_session_id
  where id = p_booking_id and status = 'held'
    and (checkout_session_id is null or checkout_session_id = p_session_id);
  return found;
end;
$$;

-- Frees a place when its payment page could not be opened.
create function public.abandon_hold(p_booking_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bookings set status = 'cancelled', cancelled_at = now()
  where id = p_booking_id and status = 'held' and checkout_session_id is null;
  return found;
end;
$$;

create function public.expire_checkout(p_event_id text, p_session_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.stripe_events (id, type) values (p_event_id, 'checkout.session.expired')
  on conflict do nothing;
  update public.bookings set status = 'expired'
  where checkout_session_id = p_session_id and status = 'held';
  return found;
end;
$$;

-- Records a payment that Stripe reports and confirms the booking. Safe to call again with the same
-- payment. When the place was released before the money arrived, the booking is confirmed only if
-- the place is still free; otherwise a refund is requested, and its id is returned until Stripe
-- has accepted it.
create function public.confirm_payment(
  p_event_id text,
  p_session_id text,
  p_booking_id uuid,
  p_payment_intent_id text,
  p_amount_cents integer,
  p_currency text
)
returns table (outcome text, refund_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings;
  payment public.payments;
begin
  select * into booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'booking_not_found';
  end if;
  if booking.checkout_session_id is distinct from p_session_id and booking.checkout_session_id is not null then
    raise exception 'wrong_session';
  end if;
  if p_payment_intent_id is null or p_amount_cents is distinct from booking.amount_cents
    or lower(p_currency) is distinct from booking.currency then
    raise exception 'wrong_amount';
  end if;

  if p_event_id is not null then
    insert into public.stripe_events (id, type) values (p_event_id, 'checkout.session.completed')
    on conflict do nothing;
  end if;

  insert into public.payments (kind, user_id, booking_id, amount_cents, currency, stripe_payment_intent_id)
  values ('booking', booking.user_id, booking.id, p_amount_cents, booking.currency, p_payment_intent_id)
  on conflict (stripe_payment_intent_id) do nothing
  returning * into payment;

  if payment.id is not null then
    begin
      update public.bookings
      set status = 'confirmed', confirmed_at = now(), checkout_session_id = p_session_id
      where id = booking.id
        and (status = 'held' or (status = 'expired' and lower(period) > now()));
      if not found then
        insert into public.refunds (payment_id, amount_cents, reason)
        values (payment.id, payment.amount_cents, 'late_payment');
      end if;
    exception
      when exclusion_violation then
        insert into public.refunds (payment_id, amount_cents, reason)
        values (payment.id, payment.amount_cents, 'late_payment');
    end;
  end if;

  return query
    select
      case when b.status = 'confirmed' then 'confirmed' else 'refunded' end,
      case when r.status = 'requested' and r.stripe_refund_id is null then r.id end
    from public.bookings as b
      join public.payments as p on p.booking_id = b.id and p.stripe_payment_intent_id = p_payment_intent_id
      left join public.refunds as r on r.payment_id = p.id
    where b.id = p_booking_id;
end;
$$;

-- Saves what Stripe says about a refund. Messages can arrive in the wrong order, so an older
-- "in progress" never replaces a result, and a failure is final.
create function public.record_refund(
  p_event_id text,
  p_refund_id uuid,
  p_stripe_refund_id text,
  p_status public.refund_status
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_event_id is not null then
    insert into public.stripe_events (id, type) values (p_event_id, 'refund') on conflict do nothing;
  end if;
  update public.refunds
  set stripe_refund_id = p_stripe_refund_id,
    status = case
      when p_status = 'requested' or status = 'failed' then status
      else p_status
    end,
    updated_at = now()
  where id = p_refund_id and (stripe_refund_id is null or stripe_refund_id = p_stripe_refund_id);
  return found;
end;
$$;

revoke all on function public.attach_checkout(uuid, text) from public, anon, authenticated;
revoke all on function public.abandon_hold(uuid) from public, anon, authenticated;
revoke all on function public.expire_checkout(text, text) from public, anon, authenticated;
revoke all on function public.confirm_payment(text, text, uuid, text, integer, text) from public, anon, authenticated;
revoke all on function public.record_refund(text, uuid, text, public.refund_status) from public, anon, authenticated;

grant execute on function public.attach_checkout(uuid, text) to service_role;
grant execute on function public.abandon_hold(uuid) to service_role;
grant execute on function public.expire_checkout(text, text) to service_role;
grant execute on function public.confirm_payment(text, text, uuid, text, integer, text) to service_role;
grant execute on function public.record_refund(text, uuid, text, public.refund_status) to service_role;
