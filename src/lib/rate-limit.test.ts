import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addressOf } from './rate-limit.ts'

test('the address of a visitor cannot be invented by adding more of them', () => {
  assert.equal(addressOf('203.0.113.7'), '203.0.113.7')
  assert.equal(addressOf('1.1.1.1, 203.0.113.7'), '203.0.113.7')
  assert.equal(addressOf('::ffff:203.0.113.7'), '203.0.113.7')
  for (const odd of [null, '', 'unknown', '1.1.1.1, <script>']) assert.equal(addressOf(odd), null)
})

test('one IPv6 connection counts as one visitor', () => {
  assert.equal(addressOf('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::')
  assert.equal(addressOf('2001:0DB8:0001:0002:bbbb:cccc:dddd:eeee'), '2001:db8:1:2::')
  assert.equal(addressOf('2001:db8::1'), '2001:db8:0:0::')
  assert.equal(addressOf('::1'), '0:0:0:0::')
})
