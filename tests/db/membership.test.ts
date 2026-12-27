import assert from 'node:assert/strict'
import { after, before, beforeEach, mock, test } from 'node:test'
import { openPortal, startMembership } from '../../src/lib/membership.ts'
import { checkPayments } from '../../src/lib/stripe-messages.ts'
import { count, deliver, deps, fake, message, startOver } from './checkout.ts'
import { clearData, createPerson, hold, prague, quote, server, signIn, spotId, sql } from './local.ts'

const price = 'price_test'
let anna = ''
let boris = ''

before(() => mock.method(console, 'error', () => {}))
beforeEach(() => {
  [anna, boris] = startOver()
})
after(() => {
  clearData()
  fake.close()
})

const start = (id: string) => startMembership(deps, price, { id })
const row = () => sql('select status, ends_at is not null from public.memberships order by created_at desc limit 1')
const isMember = (id: string) => sql(`select private.is_member('${id}')`) === 't'

async function join(userId: string) {
  const result = await start(userId)
  assert.ok(result.ok, JSON.stringify(result))
  const session = [...fake.sessions.values()].at(-1)
  assert.ok(session)
  const subscription = fake.join(session.id)
  await deliver(message('checkout.session.completed', session))
  return subscription
}

test('joining gives the lower price and the longer booking window', async () => {
  const eva = await createPerson()
  const db = await signIn(eva.email)
  const desk = { spot: spotId('Desk 1'), start: prague(20, '12:00'), minutes: 120, guests: 1 }
  assert.equal((await quote(db, desk)).error?.message, 'too_far_ahead')

  await join(eva.id)
  assert.deepEqual((await quote(db, desk)).data, [{ price_cents: 800, discount_cents: 160, currency: 'eur' }])
  assert.equal((await hold(eva.id, desk)).data?.amount_cents, 640)
  assert.equal((await db.from('memberships').select('status')).data?.length, 1)
})

test('many clicks open one page for one customer', async () => {
  const results = await Promise.all(Array.from({ length: 6 }, () => start(anna)))
  assert.equal(new Set(results.map((result) => (result.ok ? result.url : result.code))).size, 1)
  assert.equal(fake.sessions.size, 1)
  assert.equal(fake.customers.size, 1)
  assert.deepEqual(await start(anna), results[0], 'an open page is used again')
})

test('nobody can join twice, even before the message arrives', async () => {
  await start(anna)
  const [session] = fake.sessions.values()
  fake.join(session?.id ?? '')
  assert.deepEqual(await start(anna), { ok: false, code: 'already_member' })
  assert.equal(isMember(anna), true, 'the lost message is made up for')
  assert.equal(fake.sessions.size, 1)
})

test('messages in any order and repeated give one membership and one payment', async () => {
  await start(anna)
  const [session] = fake.sessions.values()
  const subscription = fake.join(session?.id ?? '')
  const paid = message('invoice.paid', fake.invoice(subscription))
  const old = { ...subscription, status: 'incomplete' }

  const answers = await Promise.all([
    deliver(paid), deliver(paid), deliver(message('customer.subscription.created', old)),
    deliver(message('checkout.session.completed', session)), deliver(message('customer.subscription.updated', old)),
  ])
  assert.deepEqual(answers.map(({ status }) => status), Array(5).fill(200))
  await deliver(paid)
  assert.equal(count('memberships'), 1)
  assert.equal(sql('select kind, amount_cents, user_id from public.payments'), `membership|2900|${anna}`)
  assert.equal(row(), 'active|f')
})

test('an older answer never replaces a newer one', async () => {
  const subscription = await join(anna)
  const save = (status: string, seconds: number) => server.rpc('sync_membership', {
    p_event_id: null as unknown as string, p_event_type: null as unknown as string,
    p_subscription_id: subscription.id, p_customer_id: String(subscription.customer), p_status: status,
    p_period_end: new Date(Date.now() + 86_400_000).toISOString(), p_ends_at: null as unknown as string,
    p_synced_at: new Date(Date.now() + seconds * 1000).toISOString(),
  }).throwOnError()
  await save('canceled', 60)
  await save('active', 30)
  assert.equal(row(), 'canceled|f')
})

test('a failed renewal pauses the benefits until the payment works', async () => {
  const subscription = await join(anna)
  subscription.status = 'past_due'
  const invoice = fake.invoice(subscription, { status: 'open', amount_paid: 0 })
  await deliver(message('invoice.payment_failed', invoice))
  assert.equal(isMember(anna), false)
  assert.equal(count('payments'), 0)
  assert.deepEqual(await start(anna), { ok: false, code: 'already_member' })

  subscription.status = 'active'
  await deliver(message('invoice.paid', Object.assign(invoice, { status: 'paid', amount_paid: 2900 })))
  assert.equal(isMember(anna), true)
  assert.equal(count('payments'), 1)
})

test('a cancelled membership works until its end, then the person can join again', async () => {
  const subscription = await join(anna)
  for (const cancel of [{ cancel_at_period_end: true, cancel_at: null }, { cancel_at_period_end: false, cancel_at: fake.inDays(30) }]) {
    Object.assign(subscription, cancel)
    await deliver(message('customer.subscription.updated', subscription))
    assert.equal(row(), 'active|t')
    assert.equal(isMember(anna), true)
  }

  Object.assign(subscription, { cancel_at: null })
  await deliver(message('customer.subscription.updated', subscription))
  assert.equal(row(), 'active|f', 'changing one\'s mind keeps the membership')

  subscription.status = 'canceled'
  await deliver(message('customer.subscription.deleted', subscription))
  assert.equal(isMember(anna), false)

  await join(anna)
  assert.equal(isMember(anna), true)
  assert.equal(count('memberships'), 2)
  assert.equal(fake.customers.size, 1)
})

test('subscriptions of other apps in the same Stripe account are ignored', async () => {
  const foreign = { ...await join(anna), id: 'sub_foreign', customer: 'cus_foreign' }
  fake.subscriptions.set(foreign.id, foreign)
  assert.equal((await deliver(message('customer.subscription.updated', foreign))).status, 200)
  assert.equal((await deliver(message('invoice.paid', fake.invoice(foreign)))).status, 200)
  assert.equal(count('memberships'), 1)
  assert.equal(count('payments'), 0)
  assert.equal(isMember(boris), false)
})

test('the portal opens only for people who have a customer in Stripe', async () => {
  const subscription = await join(anna)
  assert.deepEqual(await openPortal(deps, undefined, anna), { ok: true, url: `https://billing.stripe.test/${subscription.customer}` })
  assert.deepEqual(await openPortal(deps, undefined, boris), { ok: false, code: 'no_membership' })
})

test('the daily check finds a membership whose messages were all lost', async () => {
  await start(anna)
  const [session] = fake.sessions.values()
  fake.invoice(fake.join(session?.id ?? ''))
  assert.deepEqual(await checkPayments(deps), { checked: 1, problems: 0 })
  assert.equal(isMember(anna), true)
  await checkPayments(deps)
  assert.equal(count('payments'), 1)
})

test('when Stripe is down nothing changes and the message is asked for again', async () => {
  const subscription = await join(anna)
  fake.state.offline = true
  assert.equal((await deliver(message('customer.subscription.deleted', subscription))).status, 500)
  assert.deepEqual(await start(boris), { ok: false, code: 'payment_unavailable' })
  assert.deepEqual(await openPortal(deps, undefined, anna), { ok: false, code: 'portal_unavailable' })
  assert.equal(row(), 'active|f')
})
