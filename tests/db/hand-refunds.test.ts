import assert from 'node:assert/strict'
import { after, before, beforeEach, mock, test } from 'node:test'
import { findPayments, loadOverview, loadProblems, readPaymentFilter } from '../../src/lib/admin.ts'
import { startMembership } from '../../src/lib/membership.ts'
import { cancelAsAdmin, cancelBooking } from '../../src/lib/payments.ts'
import { compareWithStripe } from '../../src/lib/stripe-check.ts'
import { checkPayments } from '../../src/lib/stripe-messages.ts'
import { count, deliver, deps, fake, message, open, openAndPay, startOver, statusOf } from './checkout.ts'
import { clearData, createPerson, server, signIn, sql, type Client } from './local.ts'

// Refunds that someone makes by hand on the page of Stripe, without Spotly.
let anna = ''
let boris = ''
let admin = { id: '', email: '' }
let db: Client

before(() => mock.method(console, 'error', () => {}))
beforeEach(async () => {
  [anna, boris] = startOver()
  admin = await createPerson('admin')
  db = await signIn(admin.email)
})
after(() => {
  clearData()
  fake.close()
})

async function returnByHand(session: string, amount: number, tell = true) {
  const refund = await fake.stripe.refunds.create({ payment_intent: `pi_${session}`, amount })
  if (tell) assert.equal((await deliver(message('refund.created', refund))).status, 200)
  return refund
}
const byHand = () => sql('select returned_by_hand_cents from public.payments')
const refund = () => sql('select amount_cents, status from public.refunds')
const totals = async (params = {}) => (await findPayments(db, readPaymentFilter(params))).totals
const problems = async () => (await loadProblems(db)).map(({ kind, amount_cents }) => [kind, amount_cents])
const differences = async () => (await compareWithStripe(deps)).differences

test('a refund made by hand is counted once and does not cancel the booking by itself', async () => {
  const booking = await openAndPay(anna)
  const made = await returnByHand(booking.session, 800)
  await deliver(message('refund.updated', made))

  assert.equal(statusOf(booking.id), 'confirmed')
  assert.deepEqual(await problems(), [['booking_refunded', 800]])
  assert.deepEqual(await totals(), { payments: 1, paid_cents: 800, refunded_cents: 800 })
  assert.deepEqual(await totals({ refund: 'no' }), { payments: 0, paid_cents: 0, refunded_cents: 0 })
  assert.deepEqual((await loadOverview(db)).months.at(-1)?.refunded, 800)
  assert.deepEqual(await differences(), [])
  assert.equal(sql('select action, details from public.activity_log'), 'returned_by_hand|{"amount_cents": 800}')

  assert.deepEqual(await cancelAsAdmin(deps, admin.id, booking.id), { ok: true })
  assert.equal(statusOf(booking.id), 'cancelled')
  assert.equal(fake.refunds.size, 1, 'the money is not returned twice')
  assert.deepEqual(await problems(), [])
  assert.deepEqual(await totals(), { payments: 1, paid_cents: 800, refunded_cents: 800 })
})

test('after a part was returned by hand, cancelling returns the rest', async () => {
  const booking = await openAndPay(anna)
  await returnByHand(booking.session, 100)
  await returnByHand(booking.session, 200)
  assert.equal(byHand(), '300')
  assert.deepEqual(await problems(), [], 'a small present needs nobody')

  assert.deepEqual(await cancelBooking(deps, anna, booking.id, true), { ok: true })
  assert.equal(refund(), '500|succeeded')
  assert.deepEqual(await totals(), { payments: 1, paid_cents: 800, refunded_cents: 800 })
  assert.deepEqual(await differences(), [])
})

test('cancelling works when the message about a refund by hand was lost', async () => {
  const whole = await openAndPay(anna)
  await returnByHand(whole.session, 800, false)
  assert.deepEqual(await cancelAsAdmin(deps, admin.id, whole.id), { ok: true })
  assert.equal(refund(), '0|requested')
  assert.deepEqual(await checkPayments(deps), { checked: 1, problems: 0 })
  assert.deepEqual(await problems(), [])

  const part = await openAndPay(boris)
  await returnByHand(part.session, 300, false)
  assert.deepEqual(await cancelAsAdmin(deps, admin.id, part.id), { ok: true })
  assert.deepEqual(await totals(), { payments: 2, paid_cents: 1600, refunded_cents: 1600 })
  assert.deepEqual(await differences(), [])
})

test('when a refund by hand fails, Spotly returns the money of a cancelled booking', async () => {
  const booking = await openAndPay(anna)
  const made = await returnByHand(booking.session, 800)
  await cancelAsAdmin(deps, admin.id, booking.id)
  Object.assign(fake.refunds.get(made.id) ?? {}, { status: 'failed' })
  await deliver(message('refund.failed', { ...made, status: 'failed' }))
  assert.equal(byHand(), '0')
  assert.equal(refund(), '800|requested')

  await checkPayments(deps)
  assert.equal(refund(), '800|succeeded')
  assert.deepEqual(await differences(), [])
})

test('a failed refund is done when the money is returned by hand', async () => {
  const booking = await openAndPay(anna)
  fake.state.refundStatus = 'failed'
  await cancelAsAdmin(deps, admin.id, booking.id)
  assert.deepEqual(await problems(), [['refund_failed', 800]])

  fake.state.refundStatus = 'succeeded'
  await returnByHand(booking.session, 300)
  assert.deepEqual(await problems(), [['refund_failed', 500]])
  await server.rpc('settle_refund', { p_admin_id: admin.id, p_refund_id: sql('select id from public.refunds') }).throwOnError()
  assert.deepEqual(await totals(), { payments: 1, paid_cents: 800, refunded_cents: 800 })
  await returnByHand(booking.session, 500)
  assert.deepEqual(await problems(), [])
  assert.deepEqual(await totals(), { payments: 1, paid_cents: 800, refunded_cents: 800 }, 'never more than was paid')
})

test('a late payment that was already returned by hand is not returned again', async () => {
  const late = await open(anna)
  fake.pay(late.session)
  sql(`update public.bookings set status = 'cancelled', cancelled_at = now() where id = '${late.id}'`)
  await returnByHand(late.session, 800)
  await checkPayments(deps)
  assert.equal(refund(), '0|requested')
  assert.equal(byHand(), '800')
  assert.equal(fake.refunds.size, 1)
})

test('a membership returned by hand is taken off the revenue', async () => {
  await startMembership(deps, 'price_test', { id: anna })
  const invoice = fake.invoice(fake.join([...fake.sessions.keys()][0] ?? ''))
  await deliver(message('invoice.paid', invoice))
  const made = await fake.stripe.refunds.create({ payment_intent: `pi_${invoice.id}`, amount: 2900 })
  await deliver(message('refund.created', made))
  assert.equal(byHand(), '2900')
  assert.deepEqual(await totals({ kind: 'membership' }), { payments: 1, paid_cents: 2900, refunded_cents: 2900 })
  assert.deepEqual(await differences(), [])
})

test('refunds of other apps are ignored and an older answer never replaces a newer one', async () => {
  const booking = await openAndPay(anna)
  fake.foreign.push({ id: 'pi_foreign', amount: 5000 })
  const foreign = await fake.stripe.refunds.create({ payment_intent: 'pi_foreign', amount: 5000 })
  assert.equal((await deliver(message('refund.created', foreign))).status, 200)
  assert.equal(byHand(), '0')

  const save = (cents: number, seconds: number) => server.rpc('record_hand_refunds', {
    p_payment_intent_id: `pi_${booking.session}`, p_invoice_id: null as unknown as string, p_returned_cents: cents,
    p_asked_at: new Date(Date.now() + seconds * 1000).toISOString(),
  }).throwOnError()
  await save(500, 60)
  await save(100, 30)
  assert.equal(byHand(), '500')
  assert.equal(count('activity_log'), 1)
})
