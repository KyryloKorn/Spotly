import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterLink, occupancy, readBookingFilter, readPaymentFilter } from './admin.ts'
import { toCents } from './messages.ts'
import { lastDayOfMonth } from './time.ts'

test('a broken address falls back to the normal list', () => {
  assert.deepEqual(readBookingFilter({ when: 'never', state: ['a', 'b'], page: '-1', q: undefined }), {
    q: '', when: 'upcoming', state: 'all', page: 1,
  })
  assert.deepEqual(readPaymentFilter({ month: '2027-13', kind: 'gift', page: 'x' }), { q: '', kind: '', refund: '', month: '', page: 1 })
  assert.equal(readPaymentFilter({ month: '2027-02' }).month, '2027-02')
})

test('links keep only what was chosen', () => {
  assert.equal(filterLink('/admin/payments', { q: 'Ann & Co', kind: '', page: 1 }), '/admin/payments?q=Ann+%26+Co')
  assert.equal(filterLink('/admin/payments', { q: '', page: 1 }), '/admin/payments')
  assert.equal(filterLink('/admin/payments', { page: 3 }), '/admin/payments?page=3')
})

test('typed prices become whole cents', () => {
  for (const [text, cents] of [['4', 400], ['4.5', 450], [' 4,05 ', 405], ['0.29', 29]] as const) assert.equal(toCents(text), cents)
  for (const text of ['', '-4', '4.555', '4e2', 'free', '1 000']) assert.equal(toCents(text), null)
})

test('a month ends on its last day', () => {
  assert.deepEqual(['2027-02', '2028-02', '2027-12'].map(lastDayOfMonth), ['2027-02-28', '2028-02-29', '2027-12-31'])
})

test('a closed day has no occupancy', () => {
  const day = { day: '2027-01-05', bookings: 1, guests: 1, bookedMinutes: 60, openMinutes: 240 }
  assert.equal(occupancy(day), 0.25)
  assert.equal(occupancy({ ...day, openMinutes: 0 }), null)
  assert.equal(occupancy({ ...day, bookedMinutes: 500 }), 1)
})
