import { z } from 'zod'
import type { Deps, Result } from './payments.ts'
import { checkPayments } from './stripe-messages.ts'

const day = 86_400_000
const sum = z.object({ paid: z.number(), refunded: z.number() })

const checkResult = z.object({
  since: z.string(),
  payments: z.number(),
  spotly: sum,
  stripe: sum,
  /** Paid in the same Stripe account, but not for a booking or membership of this site. */
  others: z.number(),
  differenceCount: z.number(),
  /** The first 20. A missing side means that the payment does not exist there. */
  differences: z.array(z.object({ label: z.string(), spotly: sum.nullable(), stripe: sum.nullable() })),
  /** Questions that Stripe did not answer. */
  failed: z.number(),
})
export type StripeCheck = z.infer<typeof checkResult>

export function readStripeCheck(details: unknown): StripeCheck | null {
  return checkResult.safeParse(details).data ?? null
}

async function collect<Item>(pages: AsyncIterable<Item>): Promise<Item[]> {
  const items: Item[] = []
  for await (const item of pages) items.push(item)
  return items
}

async function loadPayments(db: Deps['db'], since: string) {
  const size = 1000
  const page = (from: number) => db.from('payments')
    .select('id, amount_cents, returned_by_hand_cents, stripe_payment_intent_id, stripe_invoice_id, bookings (code), refunds (amount_cents, status, stripe_refund_id)')
    .eq('is_demo', false).gte('paid_at', since).order('id').range(from, from + size - 1).throwOnError()
  const all: Awaited<ReturnType<typeof page>>['data'] = []
  for (let from = 0; all.length === from; from += size) all.push(...(await page(from)).data)
  return all
}

/** Which of these numbers belong to us. Asked in small groups, because they travel in the address. */
async function known(ids: string[], find: (part: string[]) => PromiseLike<{ data: { id: string | null }[] }>) {
  const found = new Set<string>()
  for (let from = 0; from < ids.length; from += 100) {
    for (const { id } of (await find(ids.slice(from, from + 100))).data) if (id) found.add(id)
  }
  return found
}

// Compares every payment of the last 90 days with what Stripe says about it, in both directions.
// An invoice can be paid weeks after it was created, so Stripe is asked about a longer time.
export async function compareWithStripe(deps: Deps, days = 90): Promise<Omit<StripeCheck, 'failed'>> {
  const { stripe, db } = deps
  const since = new Date(Date.now() - days * day)
  const created = { gte: Math.floor((since.getTime() - 45 * day) / 1000) }

  const [payments, intents, invoicePayments] = await Promise.all([
    loadPayments(db, since.toISOString()),
    collect(stripe.paymentIntents.list({ created, limit: 100, expand: ['data.latest_charge'] })),
    collect(stripe.invoicePayments.list({ created, status: 'paid', limit: 100 })),
  ])
  const intentOfInvoice = new Map(invoicePayments.map(({ invoice, payment }) => [
    typeof invoice === 'string' ? invoice : invoice.id,
    typeof payment.payment_intent === 'string' ? payment.payment_intent : payment.payment_intent?.id,
  ]))
  const invoiceIntents = new Set(intentOfInvoice.values())
  const received = new Map(intents.filter((intent) => intent.status === 'succeeded').map((intent) => {
    const charge = typeof intent.latest_charge === 'object' ? intent.latest_charge : null
    return [intent.id, { intent, money: { paid: intent.amount_received, refunded: charge?.amount_refunded ?? 0 } }]
  }))

  const differences: StripeCheck['differences'] = []
  const spotly = { paid: 0, refunded: 0 }
  const there = { paid: 0, refunded: 0 }
  const add = (total: typeof spotly, money: typeof spotly) => {
    total.paid += money.paid
    total.refunded += money.refunded
  }

  for (const payment of payments) {
    const intentId = payment.stripe_payment_intent_id ?? intentOfInvoice.get(payment.stripe_invoice_id ?? '')
    const found = received.get(intentId ?? '')
    received.delete(intentId ?? '')
    const refund = payment.refunds
    const here = {
      paid: payment.amount_cents,
      refunded: payment.returned_by_hand_cents
        + (refund?.stripe_refund_id && refund.status !== 'failed' ? refund.amount_cents : 0),
    }
    add(spotly, here)
    if (found) add(there, found.money)
    if (found?.money.paid !== here.paid || found.money.refunded !== here.refunded) {
      differences.push({ label: payment.bookings?.code ?? 'Membership', spotly: here, stripe: found?.money ?? null })
    }
  }

  // What is left in Stripe is either ours and was lost, or belongs to something else.
  const left = [...received.values()].filter(({ intent }) => intent.created * 1000 >= since.getTime())
  const customerOf = ({ intent }: (typeof left)[number]) => (
    invoiceIntents.has(intent.id) ? (typeof intent.customer === 'string' ? intent.customer : intent.customer?.id) : undefined
  )
  const [bookings, customers] = await Promise.all([
    known(
      left.map(({ intent }) => z.uuid().safeParse(intent.metadata.booking_id).data).filter((id) => id !== undefined),
      (ids) => db.from('bookings').select('id').in('id', ids).throwOnError(),
    ),
    known(
      left.map(customerOf).filter((id) => id !== undefined),
      (ids) => db.from('profiles').select('id:stripe_customer_id').in('stripe_customer_id', ids).throwOnError(),
    ),
  ])
  const lost = left.filter((entry) => (
    bookings.has(entry.intent.metadata.booking_id ?? '') || customers.has(customerOf(entry) ?? '')
  ))
  for (const { intent, money } of lost) {
    add(there, money)
    differences.push({ label: intent.id, spotly: null, stripe: money })
  }

  return {
    since: since.toISOString(), payments: payments.length, spotly, stripe: there, others: left.length - lost.length,
    differenceCount: differences.length, differences: differences.slice(0, 20),
  }
}

/** Makes up for lost messages first, then compares and keeps the result in the activity log. */
export async function checkWithStripe(deps: Deps, adminId: string | null): Promise<Result> {
  const { problems } = await checkPayments(deps)
  let comparison
  try {
    comparison = await compareWithStripe(deps)
  } catch (problem) {
    console.error('Could not compare the payments with Stripe', problem)
    return { ok: false, code: 'stripe_unavailable' }
  }
  await deps.db.rpc('record_stripe_check', {
    p_admin_id: adminId as string, p_result: { ...comparison, failed: problems } satisfies StripeCheck,
  }).throwOnError()
  return { ok: true }
}
