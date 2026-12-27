import type Stripe from 'stripe'
import { recordInvoice, syncCustomer, syncInvoices, syncSubscription } from './membership.ts'
import { confirmSession, recordRefund, sendRefund, type Deps } from './payments.ts'

async function process(deps: Deps, event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object
      if (session.mode !== 'subscription') return confirmSession(deps, session, event.id)
      const { subscription } = session
      if (subscription) {
        await syncSubscription(deps, typeof subscription === 'string' ? subscription : subscription.id, event)
      }
      return
    }
    case 'checkout.session.expired':
      await deps.db.rpc('expire_checkout', { p_event_id: event.id, p_session_id: event.data.object.id }).throwOnError()
      return
    case 'refund.created':
    case 'refund.updated':
    case 'refund.failed':
      return recordRefund(deps, event.data.object, event.id)
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
      await syncSubscription(deps, event.data.object.id, event)
      return
    case 'invoice.paid':
    case 'invoice.payment_failed':
      return recordInvoice(deps, event.data.object, event)
  }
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
    await process(deps, event)
    return { status: 200, message: 'OK' }
  } catch (problem) {
    console.error(`Could not process ${event.type} ${event.id}`, problem)
    return { status: 500, message: 'Processing failed' }
  }
}

// Catches up when messages were lost: asks Stripe about recent unpaid bookings, open refunds
// and everyone who has ever opened the membership page of Stripe.
export async function checkPayments(deps: Deps): Promise<{ checked: number; problems: number }> {
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const [{ data: bookings }, { data: refunds }, { data: people }] = await Promise.all([
    deps.db.from('bookings').select('id, checkout_session_id, payments (id)')
      .in('status', ['held', 'expired', 'cancelled']).not('checkout_session_id', 'is', null)
      .gt('created_at', since).throwOnError(),
    deps.db.from('refunds').select('id, stripe_refund_id').eq('status', 'requested').throwOnError(),
    deps.db.from('profiles').select('stripe_customer_id').not('stripe_customer_id', 'is', null).throwOnError(),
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
    ...people.map(({ stripe_customer_id: customer }) => async () => {
      await syncCustomer(deps, customer as string)
      await syncInvoices(deps, customer as string)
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
