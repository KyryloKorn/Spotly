import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cancelDeadline, describeBooking, type BookingFacts } from './booking-status.ts'

const now = new Date('2027-01-05T12:00:00Z')
const future = { startsAt: '2027-01-08T12:00:00Z', endsAt: '2027-01-08T14:00:00Z' }
const past = { startsAt: '2027-01-05T09:00:00Z', endsAt: '2027-01-05T12:00:00Z' }
const paid = { refund: null }
const describe = (facts: Omit<BookingFacts, 'startsAt' | 'endsAt'>, period = future) => (
  describeBooking({ ...facts, ...period }, '€10', now)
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
    status: 'cancelled', payment: { refund: { status, reason: 'customer_cancelled', settled_at: settledAt } },
  })
  assert.match(refund('requested').note ?? '', /on its way/)
  assert.match(refund('succeeded').note ?? '', /We returned €10/)
  assert.match(refund('failed').note ?? '', /did not go through/)
  assert.match(refund('failed', '2027-01-06T12:00:00Z').note ?? '', /in another way/)
})

test('a payment that came too late is explained', () => {
  const view = describe({ status: 'expired', payment: { refund: { status: 'succeeded', reason: 'late_payment', settled_at: null } } })
  assert.equal(view.title, 'This place was already taken')
  assert.match(view.note ?? '', /someone else.*returned €10/)
})

test('the deadline is counted back from the start', () => {
  assert.equal(cancelDeadline(future.startsAt, 24).toISOString(), '2027-01-07T12:00:00.000Z')
})
