-- Cancels a paid booking and, when the rule allows it, requests the refund in the same step, so
-- one never happens without the other. The customer says whether they were promised a refund: if
-- the deadline passed while they were reading, nothing is cancelled and they are asked again.
-- A repeated call changes nothing and returns the refund that still has to be sent to Stripe.
create function public.cancel_booking(p_user_id uuid, p_booking_id uuid, p_expect_refund boolean)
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
    select lower(booking.period) - make_interval(hours => cancel_hours) >= clock_timestamp()
    into in_time from public.settings;
    if in_time is distinct from p_expect_refund then
      raise exception 'refund_rule_changed';
    end if;

    update public.bookings
    set status = 'cancelled', cancelled_at = now(), cancelled_by = p_user_id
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

revoke all on function public.cancel_booking(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.cancel_booking(uuid, uuid, boolean) to service_role;
