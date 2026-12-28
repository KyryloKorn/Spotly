import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { limits, mayTry } from '../../src/lib/rate-limit.ts'
import { clearData, server, sql, visitor } from './local.ts'

beforeEach(clearData)
after(clearData)

const anna = '00000000-0000-4000-8000-000000000001'
const { person, address } = limits.book
const tries = async (count: number, who: (index: number) => string, from: string | null = null) => (
  (await Promise.all(Array.from({ length: count }, (_, index) => mayTry(server, 'book', who(index), from)))).filter(Boolean).length
)

test('many attempts at the same moment stop exactly at the limit', async () => {
  assert.equal(await tries(40, () => anna), person.times)
  assert.equal(await mayTry(server, 'stripe', anna, null), true, 'another action has its own limit')
  assert.equal(await tries(1, () => 'someone else'), 1)
})

test('new accounts from one address stop at the limit of the address', async () => {
  assert.equal(await tries(address.times + 20, (index) => `account ${index}`, '203.0.113.7'), address.times)
  assert.equal(await mayTry(server, 'book', 'one more', '203.0.113.8'), true)
})

test('the limit ends after its time, and waiting is not made longer by trying', async () => {
  await tries(30, () => anna)
  const back = (seconds: number) => sql(`update private.rate_limits set started_at = started_at - interval '${seconds} seconds'`)
  back(person.seconds - 60)
  assert.equal(await mayTry(server, 'book', anna, null), false)
  back(61)
  assert.equal(await tries(30, () => anna), person.times)
})

test('visitors can neither count nor read attempts', async () => {
  const { error } = await visitor.rpc('count_attempt', { p_key: 'x', p_limit: 1, p_seconds: 1 })
  assert.equal(error?.code, '42501')
  assert.equal(sql(`select has_table_privilege('authenticated', 'private.rate_limits', 'select')`), 'f')
  assert.equal(sql(`select count(*) from cron.job where jobname = 'clean-rate-limits' and active`), '1')
})
