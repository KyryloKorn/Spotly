import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cancelDeadline, describeBooking, refundRule, type BookingFacts } from './booking-status.ts'

const now = new Date('2027-01-05T12:00:00Z')
const future = { startsAt: '2027-01-08T12:00:00Z', endsAt: '2027-01-08T14:00:00Z' }
const past = { startsAt: '2027-01-05T09:00:00Z', endsAt: '2027-01-05T12:00:00Z' }
const paid = { amount_cents: 1000, returned_by_hand_cents: 0, refund: null }
const describe = (facts: Omit<BookingFacts, 'startsAt' | 'endsAt' | 'currency'>, period = future) => (
  describeBooking({ ...facts, ...period, currency: 'eur' }, now)
)

test('a paid booking is upcoming until its end', () => {
  assert.equal(describe({ status: 'confirmed', payment: paid }).upcoming, true)
  assert.equal(describe({ status: 'confirmed', payment: paid }, { ...past, endsAt: '2027-01-05T12:00:01Z' }).label, 'Booked')
  assert.equal(describe({ status: 'confirmed', payment: paid }, past).label, 'Finished')
})

test('money is mentioned only as it really moved', () => {
  for (const status of ['expired', 'cancelled'] as const) {
    assert.match(describe({ status, payment: null }).note ?? '', /nothing was charged/)
  }
  assert.match(describe({ status: 'cancelled', payment: paid }).note ?? '', /€10 was not returned/)

  const refund = (status: 'requested' | 'succeeded' | 'failed', settledAt: string | null = null) => describe({
    status: 'cancelled', payment: { ...paid, refund: { amount_cents: 1000, status, reason: 'customer_cancelled', settled_at: settledAt } },
  })
  assert.match(refund('requested').note ?? '', /on its way/)
  assert.match(refund('succeeded').note ?? '', /We returned €10/)
  assert.match(refund('failed').note ?? '', /did not go through/)
  assert.match(refund('failed', '2027-01-06T12:00:00Z').note ?? '', /in another way/)
})

test('a payment that came too late is explained', () => {
  const view = describe({ status: 'expired', payment: { ...paid, refund: { amount_cents: 1000, status: 'succeeded', reason: 'late_payment', settled_at: null } } })
  assert.equal(view.title, 'This place was already taken')
  assert.match(view.note ?? '', /someone else.*returned €10/)
})

test('the deadline is counted back from the start', () => {
  assert.equal(cancelDeadline(future.startsAt, 24).toISOString(), '2027-01-07T12:00:00.000Z')
})

test('money returned by hand is never promised a second time', () => {
  const view = (byHand: number, rest: number | null) => describe({
    status: 'cancelled',
    payment: {
      amount_cents: 1000, returned_by_hand_cents: byHand,
      refund: rest === null ? null : { amount_cents: rest, status: 'requested', reason: 'admin_cancelled', settled_at: null },
    },
  })
  assert.equal(view(1000, 0).label, 'Refunded')
  assert.match(view(1000, 0).note ?? '', /^We returned €10 to your card/)
  assert.match(view(300, 700).note ?? '', /We returned €3 .* refund of €7 is on its way/)
  assert.equal(view(1000, null).label, 'Refunded')
  assert.match(view(300, null).note ?? '', /We returned €3 .*€7 was not returned/)
  assert.match(describe({ status: 'confirmed', payment: { ...paid, returned_by_hand_cents: 300 } }).note ?? '', /€3/)
})

test('the refund rule is told in the time of the venue before paying', () => {
  const rule = (start: string, hours = 24) => refundRule(start, hours, 'Europe/Prague', now)
  assert.equal(rule(future.startsAt), 'Free cancellation until Thu 7 Jan, 13:00. After that the money is not returned.')
  assert.match(rule('2027-01-06T12:00:00Z'), /^No refund .* less than 24 hours/)
  assert.match(rule('2027-01-06T12:01:00Z'), /^Free cancellation until Tue 5 Jan, 13:01/)
  assert.match(rule('2027-01-05T12:30:00Z', 1), /less than an hour/)
})
