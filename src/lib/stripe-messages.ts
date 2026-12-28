import type Stripe from 'stripe'
import { recordInvoice, syncCustomer, syncInvoices, syncSubscription } from './membership.ts'
import { checkSession, confirmSession, recordRefund, sendRefund, syncHandRefunds, type Deps } from './payments.ts'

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

/** Payments of the last 90 days that someone returned by hand in Stripe, all or in part. */
async function findHandRefunds({ stripe }: Deps): Promise<string[]> {
  const found = new Set<string>()
  const created = { gte: Math.floor(Date.now() / 1000) - 90 * 86_400 }
  for await (const { metadata, payment_intent: intent } of stripe.refunds.list({ created, limit: 100 })) {
    if (intent && !metadata?.refund_id) found.add(typeof intent === 'string' ? intent : intent.id)
  }
  return [...found]
}

// Catches up when messages were lost: asks Stripe about recent unpaid bookings, open refunds,
// everyone who has ever opened the membership page of Stripe and refunds made by hand.
export async function checkPayments(deps: Deps): Promise<{ checked: number; problems: number }> {
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const [{ data: bookings }, { data: refunds }, { data: people }] = await Promise.all([
    deps.db.from('bookings').select('id, checkout_session_id, payments (id)')
      .in('status', ['held', 'expired', 'cancelled']).not('checkout_session_id', 'is', null)
      .gt('created_at', since).throwOnError(),
    deps.db.from('refunds').select('id, stripe_refund_id').eq('status', 'requested').gt('amount_cents', 0).throwOnError(),
    deps.db.from('profiles').select('stripe_customer_id').not('stripe_customer_id', 'is', null).throwOnError(),
  ])

  const jobs = [
    ...bookings.filter((booking) => booking.payments.length === 0).map((booking) => async () => {
      await checkSession(deps, booking.checkout_session_id as string)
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
  const attempt = async (job: () => Promise<void>) => {
    try {
      await job()
    } catch (problem) {
      problems += 1
      console.error('Payment check failed', problem)
    }
  }
  for (const job of jobs) await attempt(job)
  // Last, because the payments themselves may have been missing until now.
  let byHand: string[] = []
  await attempt(async () => {
    byHand = await findHandRefunds(deps)
  })
  for (const intent of byHand) await attempt(() => syncHandRefunds(deps, intent))
  return { checked: jobs.length + byHand.length, problems }
}
