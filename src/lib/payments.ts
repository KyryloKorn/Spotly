import type { SupabaseClient } from '@supabase/supabase-js'
import Stripe from 'stripe'
import { describePeriod, parsePeriod, paymentDeadline } from './booking.ts'
import { refundRule } from './booking-status.ts'
import type { Database, Enums, Tables } from './database.types.ts'

export type Deps = { stripe: Stripe; db: SupabaseClient<Database>; siteUrl: string }
export type PlaceRequest = { spotId: number; start: string; minutes: number; guests: number }
export type Checkout = { ok: true; url: string } | { ok: false; code: string }
export type Result = { ok: true } | { ok: false; code: string }

export type Person = { id: string; email?: string }
type Booking = Tables<'bookings'>

function bookingUrl(siteUrl: string, code: string): string {
  return `${siteUrl}/bookings/${code}`
}

async function createSession({ stripe, db, siteUrl }: Deps, booking: Booking, email?: string) {
  const [{ data: spot }, { data: settings }] = await Promise.all([
    db.from('spots').select('name, type').eq('id', booking.spot_id).single().throwOnError(),
    db.from('settings').select('time_zone').single().throwOnError(),
  ])
  const period = parsePeriod(booking.period)
  const { date, time } = describePeriod(period, settings.time_zone)
  // Counted from the moment of booking, so two clicks send exactly the same request.
  const rule = refundRule(period.startsAt, booking.cancel_hours, settings.time_zone, new Date(booking.created_at))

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
    custom_text: { submit: { message: rule } },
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

/** Asks Stripe about a payment page instead of waiting for its message. */
export async function checkSession(deps: Deps, sessionId: string): Promise<'paid' | 'unpaid' | 'unknown'> {
  const session = await deps.stripe.checkout.sessions.retrieve(sessionId)
  await confirmSession(deps, session, null)
  if (session.payment_status === 'paid') return 'paid'
  return session.status === 'complete' ? 'unknown' : 'unpaid'
}

/** For the page after the payment: the message of Stripe can be late or lost. */
export async function checkReturn(deps: Deps, bookingId: string): Promise<'paid' | 'unpaid' | 'unknown'> {
  try {
    const { data } = await deps.db.from('bookings').select('checkout_session_id').eq('id', bookingId).single().throwOnError()
    return data.checkout_session_id ? await checkSession(deps, data.checkout_session_id) : 'unpaid'
  } catch (problem) {
    console.error(`Could not ask Stripe about booking ${bookingId}`, problem)
    return 'unknown'
  }
}

// Someone may have paid for this place while the message of Stripe was lost. Then it is theirs,
// even if their time to pay is over.
async function confirmLostPayments(deps: Deps, { spotId, start, minutes }: PlaceRequest): Promise<void> {
  const end = new Date(Date.parse(start) + minutes * 60_000).toISOString()
  const now = Date.now()
  const { data } = await deps.db.from('bookings').select('checkout_session_id, payments (id)')
    .eq('spot_id', spotId).overlaps('period', `[${start},${end})`).in('status', ['held', 'expired'])
    .not('checkout_session_id', 'is', null).lte('hold_expires_at', new Date(now).toISOString())
    .gt('created_at', new Date(now - 2 * 86_400_000).toISOString()).throwOnError()
  await Promise.all(data.filter(({ payments }) => payments.length === 0).map(async (booking) => {
    try {
      await checkSession(deps, booking.checkout_session_id as string)
    } catch (problem) {
      console.error('Could not ask Stripe about an earlier payment', problem)
    }
  }))
}

/** Keeps the place and opens a payment page for it. If Stripe does not answer, the place is freed. */
export async function startCheckout(deps: Deps, person: Person, request: PlaceRequest): Promise<Checkout> {
  await confirmLostPayments(deps, request)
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

export async function confirmSession(deps: Deps, session: Stripe.Checkout.Session, eventId: string | null): Promise<void> {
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

export async function recordRefund(deps: Deps, refund: Stripe.Refund, eventId: string | null): Promise<void> {
  const refundId = refund.metadata?.refund_id
  if (!refundId) {
    const paymentIntent = idOf(refund.payment_intent)
    if (paymentIntent) await syncHandRefunds(deps, paymentIntent)
    return
  }
  await deps.db.rpc('record_refund', {
    p_event_id: eventId as string,
    p_refund_id: refundId,
    p_stripe_refund_id: refund.id,
    p_status: refundResults[refund.status ?? ''] ?? 'requested',
  }).throwOnError()
}

/** Asks Stripe how much of a payment was returned by hand. Refunds sent by Spotly carry a number. */
export async function syncHandRefunds(deps: Deps, paymentIntent: string): Promise<void> {
  const askedAt = new Date().toISOString()
  const { data: refunds } = await deps.stripe.refunds.list({ payment_intent: paymentIntent, limit: 100 })
  const returned = refunds
    .filter(({ metadata, status }) => !metadata?.refund_id && refundResults[status ?? ''] !== 'failed')
    .reduce((total, { amount }) => total + amount, 0)
  const save = async (invoice: string | null) => (await deps.db.rpc('record_hand_refunds', {
    p_payment_intent_id: paymentIntent, p_invoice_id: invoice as string, p_returned_cents: returned, p_asked_at: askedAt,
  }).throwOnError()).data
  if (await save(null)) return

  // Payments of memberships are known by their invoice.
  const { data: [paid] } = await deps.stripe.invoicePayments.list({
    payment: { type: 'payment_intent', payment_intent: paymentIntent }, limit: 1,
  })
  if (paid) await save(idOf(paid.invoice))
}

// The idempotency key makes a second attempt return the first refund instead of paying twice.
// Stripe forgets such keys after some time; then it refuses, and the first refund is looked up.
// It also refuses when money was returned by hand. Then only the rest is sent.
export async function sendRefund(deps: Deps, refundId: string): Promise<void> {
  const { data } = await deps.db.from('refunds')
    .select('amount_cents, payments (stripe_payment_intent_id)').eq('id', refundId).single().throwOnError()
  const paymentIntent = data.payments.stripe_payment_intent_id
  if (!paymentIntent || data.amount_cents === 0) return
  let refund: Stripe.Refund | undefined
  try {
    refund = await deps.stripe.refunds.create(
      { payment_intent: paymentIntent, amount: data.amount_cents, metadata: { refund_id: refundId } },
      { idempotencyKey: `refund-${refundId}-${data.amount_cents}` },
    )
  } catch (problem) {
    if (!(problem instanceof Stripe.errors.StripeInvalidRequestError)) throw problem
    const { data: sent } = await deps.stripe.refunds.list({ payment_intent: paymentIntent, limit: 100 })
    refund = sent.find((other) => other.metadata?.refund_id === refundId)
    if (!refund) {
      await syncHandRefunds(deps, paymentIntent)
      const { data: now } = await deps.db.from('refunds').select('amount_cents').eq('id', refundId).single().throwOnError()
      if (now.amount_cents === data.amount_cents) throw problem
      return sendRefund(deps, refundId)
    }
  }
  await recordRefund(deps, refund, null)
}

type Answer<Data> = { data: Data; error: null } | { data: null; error: { code: string; message: string } }

/** Turns a refusal of the database into a code for the visitor. Anything else is a real error. */
export function toResult({ error }: { error: { code: string; message: string } | null }): Result {
  if (!error) return { ok: true }
  if (error.code === 'P0001') return { ok: false, code: error.message }
  throw new Error('The database did not accept the change', { cause: error })
}

/** The place is free at once. If Stripe does not answer, the refund stays open and is sent later. */
async function finishCancelling(deps: Deps, answer: Answer<{ refund_id: string }[]>): Promise<Result> {
  if (answer.error) return toResult(answer)
  const refundId = answer.data[0]?.refund_id
  if (refundId) {
    try {
      await sendRefund(deps, refundId)
    } catch (problem) {
      console.error(`Refund ${refundId} could not be sent, it will be tried again`, problem)
    }
  }
  return { ok: true }
}

export async function cancelBooking(
  deps: Deps, userId: string, bookingId: string, expectRefund: boolean,
): Promise<Result> {
  return finishCancelling(deps, await deps.db.rpc('cancel_booking', {
    p_user_id: userId, p_booking_id: bookingId, p_expect_refund: expectRefund,
  }))
}

/** Always returns the whole amount, no matter how late it is. */
export async function cancelAsAdmin(deps: Deps, adminId: string, bookingId: string): Promise<Result> {
  return finishCancelling(deps, await deps.db.rpc('admin_cancel_booking', { p_admin_id: adminId, p_booking_id: bookingId }))
}
