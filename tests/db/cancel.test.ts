import assert from 'node:assert/strict'
import { after, before, beforeEach, mock, test } from 'node:test'
import { loadBooking, loadBookings } from '../../src/lib/my-bookings.ts'
import { cancelBooking } from '../../src/lib/payments.ts'
import { checkPayments } from '../../src/lib/stripe-messages.ts'
import { count, deliver, deps, fake, message, open, openAndPay, place, startOver, statusOf } from './checkout.ts'
import { clearData, createPerson, prague, signIn, sql } from './local.ts'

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

const refund = () => sql('select amount_cents, reason, status from public.refunds')
const startsIn = (id: string, time: string) => sql(`
  update public.bookings set period = tstzrange(now() + interval '${time}', now() + interval '${time}' + interval '2 hours')
  where id = '${id}'
`)

test('cancelling in time returns the whole amount and frees the place', async () => {
  const booking = await openAndPay(anna)
  assert.deepEqual(await cancelBooking(deps, anna, booking.id, true), { ok: true })
  assert.equal(statusOf(booking.id), 'cancelled')
  assert.equal(refund(), '800|customer_cancelled|succeeded')
  const [sent] = fake.refunds.values()
  assert.equal(sent?.amount, 800)
  assert.equal(sent?.payment_intent, `pi_${booking.session}`)
  await open(boris)
})

test('cancelling many times gives one refund', async () => {
  const booking = await openAndPay(anna)
  const results = await Promise.all(Array.from({ length: 10 }, () => cancelBooking(deps, anna, booking.id, true)))
  assert.deepEqual(results, Array(10).fill({ ok: true }))
  assert.deepEqual(await cancelBooking(deps, anna, booking.id, true), { ok: true })
  assert.equal(count('refunds'), 1)
  assert.equal(fake.refunds.size, 1)
  assert.equal(count('activity_log'), 1)
})

test('24 hours before the start is the border', async () => {
  const booking = await openAndPay(anna)
  startsIn(booking.id, '24 hours 1 minute')
  assert.deepEqual(await cancelBooking(deps, anna, booking.id, false), { ok: false, code: 'refund_rule_changed' })

  startsIn(booking.id, '23 hours 59 minutes')
  assert.deepEqual(await cancelBooking(deps, anna, booking.id, true), { ok: false, code: 'refund_rule_changed' })
  assert.equal(statusOf(booking.id), 'confirmed', 'nobody loses money without being told')

  assert.deepEqual(await cancelBooking(deps, anna, booking.id, false), { ok: true })
  assert.equal(statusOf(booking.id), 'cancelled')
  assert.equal(count('refunds'), 0)
  assert.equal(fake.refunds.size, 0)
})

test('bookings of others, unpaid and started ones cannot be cancelled this way', async () => {
  const booking = await openAndPay(anna)
  assert.deepEqual(await cancelBooking(deps, boris, booking.id, true), { ok: false, code: 'booking_not_found' })
  startsIn(booking.id, '-5 minutes')
  assert.deepEqual(await cancelBooking(deps, anna, booking.id, false), { ok: false, code: 'already_started' })
  const unpaid = await open(boris)
  assert.deepEqual(await cancelBooking(deps, boris, unpaid.id, true), { ok: false, code: 'not_confirmed' })
  assert.equal(count('refunds'), 0)
})

test('a refund is sent later when Stripe does not answer', async () => {
  const booking = await openAndPay(anna)
  fake.state.offline = true
  assert.deepEqual(await cancelBooking(deps, anna, booking.id, true), { ok: true })
  assert.equal(statusOf(booking.id), 'cancelled')
  assert.equal(refund(), '800|customer_cancelled|requested')
  assert.deepEqual(await checkPayments(deps), { checked: 1, problems: 2 })

  fake.state.offline = false
  assert.deepEqual(await checkPayments(deps), { checked: 1, problems: 0 })
  assert.equal(refund(), '800|customer_cancelled|succeeded')
  assert.equal(fake.refunds.size, 1)
})

test('a refund whose answer was lost is found and not sent twice', async () => {
  const booking = await openAndPay(anna)
  await cancelBooking(deps, anna, booking.id, true)
  sql(`update public.refunds set status = 'requested', stripe_refund_id = null`)
  fake.forgetKeys()
  assert.deepEqual(await checkPayments(deps), { checked: 1, problems: 0 })
  assert.equal(refund(), '800|customer_cancelled|succeeded')
  assert.equal(fake.refunds.size, 1)
})

test('a repeated payment message does not bring a cancelled booking back', async () => {
  const booking = await openAndPay(anna)
  await cancelBooking(deps, anna, booking.id, true)
  await deliver(message('checkout.session.completed', fake.sessions.get(booking.session)))
  assert.equal(statusOf(booking.id), 'cancelled')
  assert.equal(count('payments'), 1)
  assert.equal(count('refunds'), 1)
})

test('the list shows own bookings, without attempts that were never paid', async () => {
  const [eva, adam] = await Promise.all([createPerson(), createPerson()])
  const paid = await openAndPay(eva.id)
  const cancelled = await openAndPay(eva.id, { ...place, start: prague(4, '12:00') })
  await cancelBooking(deps, eva.id, cancelled.id, true)
  const abandoned = await open(eva.id, { ...place, start: prague(5, '12:00') })
  sql(`update public.bookings set status = 'expired' where id = '${abandoned.id}'`)
  const waiting = await open(eva.id, { ...place, start: prague(6, '12:00') })
  await openAndPay(adam.id, { ...place, start: prague(7, '12:00') })

  const db = await signIn(eva.email)
  const bookings = await loadBookings(db, eva.id)
  assert.deepEqual(bookings.map(({ id }) => id), [waiting.id, cancelled.id, paid.id])
  assert.deepEqual(bookings.map(({ payment }) => payment), [
    null,
    {
      amount_cents: 800, returned_by_hand_cents: 0,
      refund: { amount_cents: 800, status: 'succeeded', reason: 'customer_cancelled', settled_at: null },
    },
    { amount_cents: 800, returned_by_hand_cents: 0, refund: null },
  ])
  assert.equal(bookings[2]?.startsAt, place.start)

  const code = bookings[2]?.code ?? ''
  assert.equal((await loadBooking(db, code))?.id, paid.id)
  assert.equal(await loadBooking(await signIn(adam.email), code), null)
})
