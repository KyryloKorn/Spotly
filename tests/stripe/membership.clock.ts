import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import type Stripe from 'stripe'
import type { Deps } from '../../src/lib/payments.ts'
import { stripeClient } from '../../src/lib/stripe.ts'
import { handleWebhook } from '../../src/lib/stripe-messages.ts'
import { clearData, createCrowd, server, sql } from '../db/local.ts'

// Runs a membership through three months with a test clock of the real Stripe sandbox and passes
// Stripe's own messages to our code. Start it with npm run check:stripe, it takes about a minute.
const stripe = stripeClient()
const deps: Deps = { stripe, db: server, siteUrl: 'http://localhost:3000' }
const secret = 'whsec_only_for_tests'
const price = process.env.STRIPE_MEMBERSHIP_PRICE_ID
assert.ok(price, 'Run npm run stripe:setup first')

const clock = await stripe.testHelpers.testClocks.create({
  frozen_time: Math.floor(Date.now() / 1000), name: 'Spotly membership check',
})
after(async () => {
  await stripe.testHelpers.testClocks.del(clock.id)
  clearData()
})

async function advance(to: number) {
  await stripe.testHelpers.testClocks.advance(clock.id, { frozen_time: to })
  for (let round = 0; round < 60; round += 1) {
    const { status } = await stripe.testHelpers.testClocks.retrieve(clock.id)
    if (status === 'ready') return
    if (status === 'internal_failure') break
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error('The test clock did not finish')
}

const passed = new Set<string>()
const types: string[] = []

/** Delivers the new messages of one customer, signed the way Stripe signs them. */
async function deliverNew(customer: string) {
  const events: Stripe.Event[] = []
  for await (const event of stripe.events.list({ created: { gte: clock.created - 5 }, limit: 100 })) events.push(event)
  for (const event of events.reverse()) {
    const { object } = event.data as { object: { customer?: unknown } }
    if (passed.has(event.id) || object.customer !== customer) continue
    passed.add(event.id)
    types.push(event.type)
    const body = JSON.stringify(event)
    const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret })
    assert.deepEqual(await handleWebhook(deps, secret, body, signature), { status: 200, message: 'OK' }, event.type)
  }
}

test('three months of a membership', async (t) => {
  clearData()
  const [person = ''] = createCrowd(1)
  const customer = await stripe.customers.create({ test_clock: clock.id, metadata: { user_id: person } })
  await server.rpc('save_stripe_customer', { p_user_id: person, p_customer_id: customer.id }).throwOnError()

  const useCard = async (card: string) => {
    const { id } = await stripe.paymentMethods.attach(card, { customer: customer.id })
    await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: id } })
  }
  const state = () => {
    const [status, ends, member, end] = sql(`
      select m.status, m.ends_at is not null, private.is_member('${person}'), extract(epoch from m.current_period_end)::bigint
      from public.memberships m`).split('|')
    return { status, ends: ends === 't', member: member === 't', end: Number(end) }
  }
  const payments = () => sql(`select count(*) || ' x ' || coalesce(max(amount_cents), 0) from public.payments`)
  const hours = 3600

  await useCard('pm_card_visa')
  const subscription = await stripe.subscriptions.create({ customer: customer.id, items: [{ price }] })

  // Stripe publishes its messages a few seconds later, so the result is awaited.
  const expect = async (step: string, status: string, member: boolean, paid: number, ends = false) => {
    const wanted = JSON.stringify([status, member, ends, `${paid} x 2900`])
    let found = ''
    for (let round = 0; round < 30 && found !== wanted; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      await deliverNew(customer.id)
      const now = state()
      found = JSON.stringify([now.status, now.member, now.ends, payments()])
    }
    assert.equal(found, wanted, step)
    t.diagnostic(`${step}: ${found}`)
    return state().end
  }

  const first = await expect('starts', 'active', true, 1)
  await advance(first + 2 * hours)
  const second = await expect('renews after a month', 'active', true, 2)
  assert.ok(second > first + 27 * 24 * hours)

  await useCard('pm_card_chargeCustomerFail')
  await advance(second + 2 * hours)
  await expect('the card is refused', 'past_due', false, 2)

  await useCard('pm_card_visa')
  const { latest_invoice: invoice } = await stripe.subscriptions.retrieve(subscription.id)
  await stripe.invoices.pay(typeof invoice === 'string' ? invoice : (invoice?.id ?? ''))
  const third = await expect('paid with a good card', 'active', true, 3)

  await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: true })
  await expect('cancelled, still running', 'active', true, 3, true)
  await advance(third + 2 * hours)
  await expect('ended', 'canceled', false, 3, true)
  t.diagnostic(`Messages from Stripe: ${[...new Set(types)].sort().join(', ')}`)
})
