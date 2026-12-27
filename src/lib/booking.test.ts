import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describePeriod, parsePeriod, paymentDeadline } from './booking.ts'
import { requireTestKey } from './stripe.ts'

test('reads periods from the database and shows them in venue time', () => {
  const period = parsePeriod('["2027-01-05 11:00:00+00","2027-01-05 12:30:00+00")')
  assert.deepEqual(period, { startsAt: '2027-01-05T11:00:00.000Z', endsAt: '2027-01-05T12:30:00.000Z' })
  assert.deepEqual(describePeriod(period, 'Europe/Prague'), { date: 'Tue 5 Jan', time: '12:00–13:30' })
})

test('closes the payment page before the place is released', () => {
  assert.equal(paymentDeadline('2027-01-05T11:36:00Z').toISOString(), '2027-01-05T11:31:00.000Z')
})

test('accepts only Stripe test keys', () => {
  assert.equal(requireTestKey('sk_test_abc'), 'sk_test_abc')
  assert.equal(requireTestKey('rk_test_abc'), 'rk_test_abc')
  for (const key of ['sk_live_abc', 'rk_live_abc', 'pk_test_abc', 'sk_test', '', undefined]) {
    assert.throws(() => requireTestKey(key), /test key/, String(key))
  }
})
