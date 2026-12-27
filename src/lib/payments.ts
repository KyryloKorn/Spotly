import type { SupabaseClient } from '@supabase/supabase-js'
import Stripe from 'stripe'
import { describePeriod, parsePeriod, paymentDeadline } from './booking.ts'
import type { Database, Enums, Tables } from './database.types.ts'

export type Deps = { stripe: Stripe; db: SupabaseClient<Database>; siteUrl: string }
export type PlaceRequest = { spotId: number; start: string; minutes: number; guests: number }
export type Checkout = { ok: true; url: string } | { ok: false; code: string }
export type Result = { ok: true } | { ok: false; code: string }

type Person = { id: string; email?: string }
type Booking = Tables<'bookings'>

function bookingUrl(siteUrl: string, code: string): string {
  return `${siteUrl}/bookings/${code}`
}

async function createSession({ stripe, db, siteUrl }: Deps, booking: Booking, email?: string) {
  const [{ data: spot }, { data: settings }] = await Promise.all([
    db.from('spots').select('name, type').eq('id', booking.spot_id).single().throwOnError(),
    db.from('settings').select('time_zone').single().throwOnError(),
  ])
  const { date, time } = describePeriod(parsePeriod(booking.period), settings.time_zone)

  return stripe.checkout.sessions.create({
    mode: 'payment',
    submit_type: 'book',
    // Cards answer at once. Slower methods would need a longer hold.
    allowed_payment_method_types: ['card'],
    adaptive_pricing: { enabled: false },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: booking.currency,
        unit_amount: booking.amount_cents,
        product_data: {
          name: `${spot.name}, ${date} ${time}`,
          description: spot.type === 'table' ? 'Deposit. The rest is paid at the venue.' : undefined,
        },
      },
    }],
    customer_email: email,
    client_reference_id: booking.id,
    metadata: { booking_id: booking.id },
    payment_intent_data: { metadata: { booking_id: booking.id }, description: `Spotly booking ${booking.code}` },
    expires_at: Math.floor(paymentDeadline(booking.hold_expires_at).getTime() / 1000),
    success_url: `${bookingUrl(siteUrl, booking.code)}?paid=1`,
    cancel_url: bookingUrl(siteUrl, booking.code),
  }, { idempotencyKey: `checkout-${booking.id}` })
}

async function openCheckout(deps: Deps, booking: Booking, email?: string): Promise<Checkout> {
  if (booking.checkout_session_id) {
    const session = await deps.stripe.checkout.sessions.retrieve(booking.checkout_session_id)
    if (session.status === 'open' && session.url) return { ok: true, url: session.url }
    if (session.status === 'complete') return { ok: true, url: `${bookingUrl(deps.siteUrl, booking.code)}?paid=1` }
    return { ok: false, code: 'hold_expired' }
  }

  const session = await createSession(deps, booking, email)
  const { data: attached } = await deps.db
    .rpc('attach_checkout', { p_booking_id: booking.id, p_session_id: session.id })
    .throwOnError()
  if (!attached || !session.url) {
    await deps.stripe.checkout.sessions.expire(session.id)
    return { ok: false, code: 'hold_expired' }
  }
  return { ok: true, url: session.url }
}

/** Keeps the place and opens a payment page for it. If Stripe does not answer, the place is freed. */
export async function startCheckout(deps: Deps, person: Person, request: PlaceRequest): Promise<Checkout> {
  const { data: booking, error } = await deps.db.rpc('create_hold', {
    p_user_id: person.id, p_spot_id: request.spotId, p_start: request.start,
    p_minutes: request.minutes, p_guests: request.guests,
  })
  if (error) {
    if (error.code === 'P0001') return { ok: false, code: error.message }
    throw new Error('create_hold failed', { cause: error })
  }

  try {
    return await openCheckout(deps, booking, person.email)
  } catch (problem) {
    console.error('Could not open the payment page', problem)
    await deps.db.rpc('abandon_hold', { p_booking_id: booking.id })
    return { ok: false, code: 'payment_unavailable' }
  }
}

async function findHold(db: Deps['db'], userId: string, bookingId: string): Promise<Booking | null> {
  const { data } = await db.from('bookings').select('*')
    .eq('id', bookingId).eq('user_id', userId).eq('status', 'held').maybeSingle().throwOnError()
  return data
}

export async function continueCheckout(deps: Deps, person: Person, bookingId: string): Promise<Checkout> {
  const booking = await findHold(deps.db, person.id, bookingId)
  if (!booking) return { ok: false, code: 'hold_expired' }
  try {
    return await openCheckout(deps, booking, person.email)
  } catch (problem) {
    console.error('Could not reopen the payment page', problem)
    return { ok: false, code: 'payment_unavailable' }
  }
}

// The payment page is closed first. Otherwise someone could pay for a place that is already free.
export async function cancelCheckout(deps: Deps, userId: string, bookingId: string): Promise<Result> {
  const booking = await findHold(deps.db, userId, bookingId)
  if (!booking) return { ok: true }

  if (booking.checkout_session_id) {
    try {
      await deps.stripe.checkout.sessions.expire(booking.checkout_session_id)
    } catch {
      try {
        const session = await deps.stripe.checkout.sessions.retrieve(booking.checkout_session_id)
        if (session.status === 'complete') {
          await confirmSession(deps, session, null)
          return { ok: false, code: 'already_paid' }
        }
        if (session.status !== 'expired') return { ok: false, code: 'payment_unavailable' }
      } catch (problem) {
        console.error('Could not close the payment page', problem)
        return { ok: false, code: 'payment_unavailable' }
      }
    }
  }
  await deps.db.rpc('release_hold', { p_user_id: userId, p_booking_id: bookingId }).throwOnError()
  return { ok: true }
}

function idOf(value: string | { id: string } | null): string | null {
  return typeof value === 'string' ? value : (value?.id ?? null)
}

async function confirmSession(deps: Deps, session: Stripe.Checkout.Session, eventId: string | null): Promise<void> {
  const bookingId = session.metadata?.booking_id
  if (session.mode !== 'payment' || session.payment_status !== 'paid' || !bookingId) return

  const { data } = await deps.db.rpc('confirm_payment', {
    p_event_id: eventId as string,
    p_session_id: session.id,
    p_booking_id: bookingId,
    p_payment_intent_id: idOf(session.payment_intent) as string,
    p_amount_cents: session.amount_total as number,
    p_currency: session.currency as string,
  }).throwOnError()

  const refundId = data[0]?.refund_id
  if (refundId) await sendRefund(deps, refundId)
}

const refundResults: Record<string, Enums<'refund_status'>> = {
  succeeded: 'succeeded', failed: 'failed', canceled: 'failed',
}

async function recordRefund(deps: Deps, refund: Stripe.Refund, eventId: string | null): Promise<void> {
  const refundId = refund.metadata?.refund_id
  if (!refundId) return
  await deps.db.rpc('record_refund', {
    p_event_id: eventId as string,
    p_refund_id: refundId,
    p_stripe_refund_id: refund.id,
    p_status: refundResults[refund.status ?? ''] ?? 'requested',
  }).throwOnError()
}

// The idempotency key makes a second attempt return the first refund instead of paying twice.
// Stripe forgets such keys after some time; then it refuses, and the first refund is looked up.
async function sendRefund(deps: Deps, refundId: string): Promise<void> {
  const { data } = await deps.db.from('refunds')
    .select('amount_cents, payments (stripe_payment_intent_id)').eq('id', refundId).single().throwOnError()
  const paymentIntent = data.payments.stripe_payment_intent_id
  if (!paymentIntent) return
  let refund: Stripe.Refund | undefined
  try {
    refund = await deps.stripe.refunds.create(
      { payment_intent: paymentIntent, amount: data.amount_cents, metadata: { refund_id: refundId } },
      { idempotencyKey: `refund-${refundId}` },
    )
  } catch (problem) {
    if (!(problem instanceof Stripe.errors.StripeInvalidRequestError)) throw problem
    const { data: sent } = await deps.stripe.refunds.list({ payment_intent: paymentIntent })
    refund = sent.find((other) => other.metadata?.refund_id === refundId)
    if (!refund) throw problem
  }
  await recordRefund(deps, refund, null)
}

/** The place is free at once. If Stripe does not answer, the refund stays open and is sent later. */
export async function cancelBooking(
  deps: Deps, userId: string, bookingId: string, expectRefund: boolean,
): Promise<Result> {
  const { data, error } = await deps.db.rpc('cancel_booking', {
    p_user_id: userId, p_booking_id: bookingId, p_expect_refund: expectRefund,
  })
  if (error) {
    if (error.code === 'P0001') return { ok: false, code: error.message }
    throw new Error('cancel_booking failed', { cause: error })
  }
  const refundId = data[0]?.refund_id
  if (refundId) {
    try {
      await sendRefund(deps, refundId)
    } catch (problem) {
      console.error(`Refund ${refundId} could not be sent, it will be tried again`, problem)
    }
  }
  return { ok: true }
}

/** Answers a message from Stripe. Any status other than 200 makes Stripe send it again later. */
export async function handleWebhook(
  deps: Deps, secret: string, body: string, signature: string | null,
): Promise<{ status: number; message: string }> {
  let event: Stripe.Event
  try {
    event = deps.stripe.webhooks.constructEvent(body, signature ?? '', secret) as Stripe.Event
  } catch {
    return { status: 400, message: 'Invalid signature' }
  }
  if (event.livemode) return { status: 400, message: 'Live events are not accepted' }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
        await confirmSession(deps, event.data.object, event.id)
        break
      case 'checkout.session.expired':
        await deps.db.rpc('expire_checkout', { p_event_id: event.id, p_session_id: event.data.object.id }).throwOnError()
        break
      case 'refund.created':
      case 'refund.updated':
      case 'refund.failed':
        await recordRefund(deps, event.data.object, event.id)
        break
    }
    return { status: 200, message: 'OK' }
  } catch (problem) {
    console.error(`Could not process ${event.type} ${event.id}`, problem)
    return { status: 500, message: 'Processing failed' }
  }
}

// Catches up when messages were lost: asks Stripe about recent unpaid bookings and open refunds.
export async function checkPayments(deps: Deps): Promise<{ checked: number; problems: number }> {
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const [{ data: bookings }, { data: refunds }] = await Promise.all([
    deps.db.from('bookings').select('id, checkout_session_id, payments (id)')
      .in('status', ['held', 'expired', 'cancelled']).not('checkout_session_id', 'is', null)
      .gt('created_at', since).throwOnError(),
    deps.db.from('refunds').select('id, stripe_refund_id').eq('status', 'requested').throwOnError(),
  ])

  const jobs = [
    ...bookings.filter((booking) => booking.payments.length === 0).map((booking) => async () => {
      const session = await deps.stripe.checkout.sessions.retrieve(booking.checkout_session_id as string)
      await confirmSession(deps, session, null)
    }),
    ...refunds.map((refund) => async () => {
      if (refund.stripe_refund_id) {
        await recordRefund(deps, await deps.stripe.refunds.retrieve(refund.stripe_refund_id), null)
      } else {
        await sendRefund(deps, refund.id)
      }
    }),
  ]
  let problems = 0
  for (const job of jobs) {
    try {
      await job()
    } catch (problem) {
      problems += 1
      console.error('Payment check failed', problem)
    }
  }
  return { checked: jobs.length, problems }
}
