import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeActivity } from './activity.ts'
import type { Json } from './database.types.ts'

const describe = (action: string, details: Json, entityId: string | null = null) => (
  describeActivity({ action, details, entity_id: entityId }, 'eur')
)

test('changes show the old and the new value', () => {
  assert.deepEqual(describe('spot_changed', { name: 'Desk 1', changes: { price_cents: [400, 450], active: [true, false] } }), {
    title: 'Desk 1 changed', lines: ['Price: €4 → €4.50', 'Can be booked: yes → no'],
  })
  assert.deepEqual(describe('spot_changed', { name: 'Desk 1', changes: { features: [[], ['window', 'quiet']] } }).lines, ['Features: none → Window, Quiet'])
  assert.deepEqual(describe('hours_changed', { changes: { 7: ['08:00–22:00', null] } }).lines, ['Sunday: 08:00–22:00 → closed'])
  assert.deepEqual(describe('settings_changed', { changes: { cancel_hours: [24, 48] } }).lines, ['Free cancellation: 24 hours before → 48 hours before'])
})

test('every kind of entry has plain words', () => {
  assert.equal(describe('booking_cancelled', { refund: true }).title, 'Booking cancelled with a refund')
  assert.equal(describe('attendance_changed', { from: 'arrived', to: null }).title, 'Arrival mark removed')
  assert.equal(describe('refund_settled', { amount_cents: 1000 }).title, 'Returned €10 outside Stripe')
  assert.equal(describe('returned_by_hand', { amount_cents: 800 }).title, 'Returned by hand in Stripe: €8')
  assert.match(describe('returned_by_hand', { amount_cents: 0 }).title, /did not go through/)
  assert.deepEqual(describe('day_closed', { reason: 'Holiday' }, '2027-01-06'), { title: 'Closed on Wed 6 Jan', lines: ['Holiday'] })
  assert.deepEqual(describe('stripe_checked', { differenceCount: 0 }).lines, ['Everything matches'])
})

test('an unknown entry does not break the page', () => {
  assert.deepEqual(describe('something_new', 'odd'), { title: 'something new', lines: [] })
})
