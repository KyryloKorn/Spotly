import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeMembership } from './membership-view.ts'

const end = '2027-01-28T12:00:00Z'
const membership = (status: string, ends_at: string | null = null) => ({ status, ends_at, current_period_end: end })

test('tells the states of a membership apart', () => {
  assert.deepEqual(describeMembership([]), { state: 'none' })
  assert.deepEqual(describeMembership([membership('active')]), { state: 'active', renewsAt: end })
  assert.deepEqual(describeMembership([membership('active', end)]), { state: 'ending', endsAt: end })
  assert.deepEqual(describeMembership([membership('canceled', end)]), { state: 'ended' })
  for (const status of ['past_due', 'unpaid', 'paused']) {
    assert.deepEqual(describeMembership([membership(status)]), { state: 'unpaid' }, status)
  }
  for (const status of ['incomplete', 'incomplete_expired']) {
    assert.deepEqual(describeMembership([membership(status)]), { state: 'none' }, status)
  }
})

test('a new membership counts more than an old one', () => {
  assert.equal(describeMembership([membership('active'), membership('canceled', end)]).state, 'active')
  assert.equal(describeMembership([membership('past_due'), membership('canceled', end)]).state, 'unpaid')
})
