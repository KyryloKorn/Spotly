import type Stripe from 'stripe'
import type { Checkout, Deps, Person } from './payments.ts'

/** While one of these is true, joining again would charge the person twice. */
const liveStatuses = new Set(['active', 'trialing', 'past_due', 'unpaid', 'paused'])

async function findCustomer({ db }: Deps, userId: string): Promise<string | null> {
  const { data } = await db.from('profiles').select('stripe_customer_id').eq('id', userId).single().throwOnError()
  return data.stripe_customer_id
}

async function customerFor(deps: Deps, person: Person): Promise<string> {
  const known = await findCustomer(deps, person.id)
  if (known) return known
  const customer = await deps.stripe.customers.create(
    { email: person.email, metadata: { user_id: person.id } },
    { idempotencyKey: `customer-${person.id}` },
  )
  const { data } = await deps.db
    .rpc('save_stripe_customer', { p_user_id: person.id, p_customer_id: customer.id })
    .throwOnError()
  return data
}

function toDate(seconds: number | null | undefined): string | null {
  return seconds ? new Date(seconds * 1000).toISOString() : null
}

async function saveSubscription(
  deps: Deps, subscription: Stripe.Subscription, askedAt: Date, event?: Stripe.Event,
): Promise<string | null> {
  const periodEnd = toDate(Math.max(...subscription.items.data.map((item) => item.current_period_end)))
  if (!periodEnd) throw new Error(`Subscription ${subscription.id} has no period`)
  const { customer } = subscription
  const { data } = await deps.db.rpc('sync_membership', {
    p_event_id: (event?.id ?? null) as string,
    p_event_type: (event?.type ?? null) as string,
    p_subscription_id: subscription.id,
    p_customer_id: typeof customer === 'string' ? customer : customer.id,
    p_status: subscription.status,
    p_period_end: periodEnd,
    p_ends_at: (toDate(subscription.cancel_at) ?? (subscription.cancel_at_period_end ? periodEnd : null)) as string,
    p_synced_at: askedAt.toISOString(),
  }).throwOnError()
  return data
}

// Messages can arrive late or in the wrong order, so they are only a hint that something changed.
// The state itself always comes from a new question to Stripe.
export async function syncSubscription(deps: Deps, id: string, event?: Stripe.Event): Promise<string | null> {
  const askedAt = new Date()
  return saveSubscription(deps, await deps.stripe.subscriptions.retrieve(id), askedAt, event)
}

export async function recordInvoice(deps: Deps, invoice: Stripe.Invoice, event?: Stripe.Event): Promise<void> {
  const subscription = invoice.parent?.subscription_details?.subscription
  if (!subscription) return
  const membershipId = await syncSubscription(
    deps, typeof subscription === 'string' ? subscription : subscription.id, event,
  )
  if (!membershipId || invoice.status !== 'paid' || invoice.amount_paid <= 0) return
  await deps.db.rpc('record_membership_payment', {
    p_membership_id: membershipId,
    p_invoice_id: invoice.id,
    p_amount_cents: invoice.amount_paid,
    p_currency: invoice.currency,
    p_paid_at: toDate(invoice.status_transitions.paid_at) ?? new Date().toISOString(),
  }).throwOnError()
}

/** Asks Stripe about everything one customer has. Returns true when a subscription is running. */
export async function syncCustomer(deps: Deps, customer: string): Promise<boolean> {
  const askedAt = new Date()
  const { data } = await deps.stripe.subscriptions.list({ customer, status: 'all', limit: 100 })
  for (const subscription of data) await saveSubscription(deps, subscription, askedAt)
  return data.some(({ status }) => liveStatuses.has(status))
}

export async function syncInvoices(deps: Deps, customer: string): Promise<void> {
  const { data } = await deps.stripe.invoices.list({ customer, status: 'paid', limit: 24 })
  for (const invoice of data) await recordInvoice(deps, invoice)
}

export async function startMembership(deps: Deps, priceId: string, person: Person): Promise<Checkout> {
  try {
    const customer = await customerFor(deps, person)
    if (await syncCustomer(deps, customer)) return { ok: false, code: 'already_member' }

    const { data: [latest] } = await deps.stripe.checkout.sessions.list({ customer, limit: 1 })
    if (latest?.status === 'open' && latest.url) return { ok: true, url: latest.url }

    // Two clicks see the same latest page, so they get the same key and the same new page.
    const session = await deps.stripe.checkout.sessions.create({
      mode: 'subscription',
      customer,
      allowed_payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: { user_id: person.id },
      subscription_data: { metadata: { user_id: person.id } },
      success_url: `${deps.siteUrl}/membership?joined=1`,
      cancel_url: `${deps.siteUrl}/membership`,
    }, { idempotencyKey: `membership-${customer}-${latest?.id ?? 'first'}` })
    if (!session.url) return { ok: false, code: 'payment_unavailable' }
    return { ok: true, url: session.url }
  } catch (problem) {
    console.error('Could not open the membership page', problem)
    return { ok: false, code: 'payment_unavailable' }
  }
}

/** Opens Stripe's own page for changing the card, seeing invoices and cancelling. */
export async function openPortal(deps: Deps, configuration: string | undefined, userId: string): Promise<Checkout> {
  const customer = await findCustomer(deps, userId)
  if (!customer) return { ok: false, code: 'no_membership' }
  try {
    const { url } = await deps.stripe.billingPortal.sessions.create({
      customer, configuration: configuration || undefined, return_url: `${deps.siteUrl}/membership?changed=1`,
    })
    return { ok: true, url }
  } catch (problem) {
    console.error('Could not open the customer portal', problem)
    return { ok: false, code: 'portal_unavailable' }
  }
}

let price: { id: string; until: number; amount: number; currency: string } | undefined

/** The monthly price from Stripe, remembered for an hour. Null when it cannot be shown. */
export async function membershipPrice(stripe: Stripe, id: string | undefined) {
  if (!id) return null
  if (price?.id !== id || price.until < Date.now()) {
    try {
      const found = await stripe.prices.retrieve(id)
      if (!found.active || found.unit_amount === null) return null
      price = { id, until: Date.now() + 3_600_000, amount: found.unit_amount, currency: found.currency }
    } catch (problem) {
      console.error('Could not load the membership price', problem)
      return null
    }
  }
  return { amount: price.amount, currency: price.currency }
}
