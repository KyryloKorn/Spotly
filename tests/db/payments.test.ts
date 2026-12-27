import assert from 'node:assert/strict'
import { after, before, beforeEach, mock, test } from 'node:test'
import {
  cancelCheckout, checkPayments, continueCheckout, handleWebhook, startCheckout, type Deps,
} from '../../src/lib/payments.ts'
import { startFakeStripe } from './fake-stripe.ts'
import { clearData, createCrowd, prague, server, spotId, sql } from './local.ts'

const secret = 'whsec_only_for_tests'
const place = { spotId: spotId('Desk 1'), start: prague(3, '12:00'), minutes: 120, guests: 1 }
const fake = await startFakeStripe()
const deps: Deps = { stripe: fake.stripe, db: server, siteUrl: 'http://spotly.test' }
let anna = ''
let boris = ''
let events = 0

before(() => mock.method(console, 'error', () => {}))
beforeEach(() => {
  clearData()
  sql(`delete from auth.users where email like 'crowd-%'`)
  fake.sessions.clear()
  fake.refunds.clear()
  Object.assign(fake.state, { offline: false, refundStatus: 'succeeded' })
  const people = createCrowd(2)
  anna = people[0] ?? ''
  boris = people[1] ?? ''
})
after(() => {
  clearData()
  fake.close()
})

function message(type: string, object: unknown, extra: object = {}) {
  events += 1
  return JSON.stringify({ id: `evt_${process.pid}_${events}`, object: 'event', type, livemode: false, data: { object }, ...extra })
}

function deliver(body: string, sign: { secret?: string; timestamp?: number } = {}) {
  const signature = fake.stripe.webhooks.generateTestHeaderString({ payload: body, secret, ...sign })
  return handleWebhook(deps, secret, body, signature)
}

async function open(userId: string, request = place) {
  const result = await startCheckout(deps, { id: userId }, request)
  assert.ok(result.ok, JSON.stringify(result))
  const [id = '', status, session = ''] = sql(
    `select id, status, checkout_session_id from public.bookings where user_id = '${userId}' order by created_at desc limit 1`,
  ).split('|')
  assert.equal(status, 'held')
  return { id, session, url: result.url }
}

const statusOf = (id: string) => sql(`select status from public.bookings where id = '${id}'`)
const count = (table: string) => Number(sql(`select count(*) from public.${table}`))
const runOut = (id: string) => sql(`
  update public.bookings set hold_expires_at = now() - interval '1 second' where id = '${id}';
  select public.expire_holds();
`)

test('opens a payment page with the price from the database and a deadline', async () => {
  const booking = await open(anna)
  const session = fake.sessions.get(booking.session)
  assert.ok(session)
  assert.equal(booking.url, session.url)
  assert.equal(session.amount_total, 800)
  assert.equal(session.currency, 'eur')
  assert.deepEqual(session.metadata, { booking_id: booking.id })
  const minutes = (session.expires_at * 1000 - Date.now()) / 60_000
  assert.ok(minutes > 30.5 && minutes <= 31, `${minutes} minutes`)
})

test('a paid message confirms the booking', async () => {
  const booking = await open(anna)
  assert.equal(statusOf(booking.id), 'held')
  assert.equal((await deliver(message('checkout.session.completed', fake.pay(booking.session)))).status, 200)
  assert.equal(statusOf(booking.id), 'confirmed')
  assert.equal(sql('select amount_cents, currency, user_id from public.payments'), `800|eur|${anna}`)
})

test('the same message many times counts once', async () => {
  const booking = await open(anna)
  const body = message('checkout.session.completed', fake.pay(booking.session))
  const answers = await Promise.all(Array.from({ length: 10 }, () => deliver(body)))
  assert.deepEqual(answers.map(({ status }) => status), Array(10).fill(200))
  assert.equal((await deliver(message('checkout.session.completed', fake.sessions.get(booking.session)))).status, 200)
  assert.equal(count('payments'), 1)
  assert.equal(count('refunds'), 0)
  assert.equal(statusOf(booking.id), 'confirmed')
})

test('forged, changed, old and live messages are refused', async () => {
  const booking = await open(anna)
  const session = { ...fake.sessions.get(booking.session), status: 'complete', payment_status: 'paid', payment_intent: 'pi_fake' }
  const body = message('checkout.session.completed', session)
  const signature = fake.stripe.webhooks.generateTestHeaderString({ payload: body, secret })

  assert.equal((await deliver(body, { secret: 'whsec_someone_else' })).status, 400)
  assert.equal((await handleWebhook(deps, secret, body, null)).status, 400)
  assert.equal((await handleWebhook(deps, secret, body.replace('800', '801'), signature)).status, 400)
  assert.equal((await deliver(body, { timestamp: Math.floor(Date.now() / 1000) - 3600 })).status, 400)
  assert.equal((await deliver(message('checkout.session.completed', session, { livemode: true }))).status, 400)
  assert.equal(statusOf(booking.id), 'held')
  assert.equal(count('payments'), 0)
})

test('a wrong amount, currency or payment page never confirms a booking', async () => {
  const booking = await open(anna)
  const session = fake.pay(booking.session)
  for (const wrong of [{ amount_total: 1 }, { currency: 'czk' }, { id: 'cs_test_other' }, { payment_intent: null }]) {
    const { status } = await deliver(message('checkout.session.completed', { ...session, ...wrong }))
    assert.equal(status, 500, JSON.stringify(wrong))
  }
  assert.equal(statusOf(booking.id), 'held')
  assert.equal(count('payments'), 0)
})

test('messages without a payment or from another app change nothing', async () => {
  const booking = await open(anna)
  const session = fake.sessions.get(booking.session)
  assert.equal((await deliver(message('checkout.session.completed', session))).status, 200)
  assert.equal((await deliver(message('checkout.session.completed', { ...session, payment_status: 'paid', metadata: {} }))).status, 200)
  assert.equal((await deliver(message('customer.created', { id: 'cus_1' }))).status, 200)
  assert.equal(statusOf(booking.id), 'held')
})

test('a late payment still gets the place when it is free', async () => {
  const booking = await open(anna)
  const session = fake.pay(booking.session)
  runOut(booking.id)
  assert.equal(statusOf(booking.id), 'expired')
  await deliver(message('checkout.session.completed', session))
  assert.equal(statusOf(booking.id), 'confirmed')
  assert.equal(count('refunds'), 0)
})

test('a late payment for a place that is gone is returned once', async () => {
  const late = await open(anna)
  const session = fake.pay(late.session)
  runOut(late.id)
  const winner = await open(boris)
  await deliver(message('checkout.session.completed', fake.pay(winner.session)))

  const body = message('checkout.session.completed', session)
  await Promise.all([deliver(body), deliver(body), deliver(body)])
  await deliver(body)

  assert.equal(statusOf(late.id), 'expired')
  assert.equal(statusOf(winner.id), 'confirmed')
  assert.equal(fake.refunds.size, 1)
  assert.equal(sql('select amount_cents, reason, status from public.refunds'), '800|late_payment|succeeded')
})

test('a refund survives Stripe being down', async () => {
  const late = await open(anna)
  const session = fake.pay(late.session)
  runOut(late.id)
  await open(boris)

  const body = message('checkout.session.completed', session)
  fake.state.offline = true
  assert.equal((await deliver(body)).status, 500)
  assert.equal(sql('select status, stripe_refund_id is null from public.refunds'), 'requested|t')

  fake.state.offline = false
  assert.equal((await deliver(body)).status, 200)
  assert.equal(sql('select status from public.refunds'), 'succeeded')
  assert.equal(fake.refunds.size, 1)
})

test('refund messages in the wrong order end with the right result', async () => {
  const late = await open(anna)
  const session = fake.pay(late.session)
  runOut(late.id)
  await open(boris)
  fake.state.refundStatus = 'pending'
  await deliver(message('checkout.session.completed', session))
  const refund = [...fake.refunds.values()][0]
  const status = () => sql('select status from public.refunds')
  assert.equal(status(), 'requested')

  await deliver(message('refund.updated', { ...refund, status: 'succeeded' }))
  await deliver(message('refund.created', { ...refund, status: 'pending' }))
  assert.equal(status(), 'succeeded')
  await deliver(message('refund.failed', { ...refund, status: 'failed' }))
  await deliver(message('refund.updated', { ...refund, status: 'succeeded' }))
  assert.equal(status(), 'failed')
})

test('a double click opens one payment page', async () => {
  const results = await Promise.all(Array.from({ length: 5 }, () => startCheckout(deps, { id: anna }, place)))
  assert.equal(new Set(results.map((result) => (result.ok ? result.url : result.code))).size, 1)
  assert.equal(count('bookings'), 1)
  assert.equal(fake.sessions.size, 1)
})

test('the payment page can be opened again', async () => {
  const booking = await open(anna)
  assert.deepEqual(await continueCheckout(deps, { id: anna }, booking.id), { ok: true, url: booking.url })
  assert.deepEqual(await continueCheckout(deps, { id: boris }, booking.id), { ok: false, code: 'hold_expired' })
  assert.deepEqual(await startCheckout(deps, { id: anna }, { ...place, minutes: 60 }), { ok: false, code: 'hold_exists' })
})

test('the place is free at once when the payment page does not open', async () => {
  fake.state.offline = true
  assert.deepEqual(await startCheckout(deps, { id: anna }, place), { ok: false, code: 'payment_unavailable' })
  fake.state.offline = false
  await open(boris)
})

test('cancelling closes the payment page and frees the place', async () => {
  const booking = await open(anna)
  assert.deepEqual(await cancelCheckout(deps, boris, booking.id), { ok: true })
  assert.equal(statusOf(booking.id), 'held', 'someone else must not cancel it')

  assert.deepEqual(await cancelCheckout(deps, anna, booking.id), { ok: true })
  assert.equal(statusOf(booking.id), 'cancelled')
  assert.throws(() => fake.pay(booking.session), /closed/)
  await open(boris)
})

test('cancelling after paying keeps the booking', async () => {
  const booking = await open(anna)
  fake.pay(booking.session)
  assert.deepEqual(await cancelCheckout(deps, anna, booking.id), { ok: false, code: 'already_paid' })
  assert.equal(statusOf(booking.id), 'confirmed')
})

test('the place stays kept while Stripe cannot close the payment page', async () => {
  const booking = await open(anna)
  fake.state.offline = true
  assert.deepEqual(await cancelCheckout(deps, anna, booking.id), { ok: false, code: 'payment_unavailable' })
  assert.equal(statusOf(booking.id), 'held')
})

test('an expired payment page frees the place', async () => {
  const booking = await open(anna)
  await deliver(message('checkout.session.expired', { ...fake.sessions.get(booking.session), status: 'expired' }))
  assert.equal(statusOf(booking.id), 'expired')
  await open(boris)
})

test('the check with Stripe finds payments and refunds whose messages were lost', async () => {
  const paid = await open(anna)
  fake.pay(paid.session)
  assert.deepEqual(await checkPayments(deps), { checked: 1, problems: 0 })
  assert.equal(statusOf(paid.id), 'confirmed')
  assert.deepEqual(await checkPayments(deps), { checked: 0, problems: 0 })

  const late = await open(boris, { ...place, start: prague(4, '12:00') })
  fake.pay(late.session)
  sql(`update public.bookings set status = 'cancelled', cancelled_at = now() where id = '${late.id}'`)
  fake.state.refundStatus = 'pending'
  await checkPayments(deps)
  for (const refund of fake.refunds.values()) refund.status = 'succeeded'
  await checkPayments(deps)
  assert.equal(sql('select status from public.refunds'), 'succeeded')
  assert.equal(statusOf(late.id), 'cancelled')
})
