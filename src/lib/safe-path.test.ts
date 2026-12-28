import assert from 'node:assert/strict'
import { test } from 'node:test'
import { safePath } from './safe-path.ts'

test('keeps addresses inside the site', () => {
  assert.equal(safePath('/?zone=1&date=2027-01-05'), '/?zone=1&date=2027-01-05')
  assert.equal(safePath('/admin'), '/admin')
})

test('refuses addresses outside the site', () => {
  for (const value of [
    'https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/.//evil.example', '/..//evil.example', '/a/..//evil.example', '/%2e//evil.example', '/%2E%2e/\\evil.example', '/.\t//evil.example',
    'javascript:alert(1)', '', null, ['/admin'],
  ]) {
    assert.equal(safePath(value), '/', String(value))
  }
})
