import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServerClient } from '@supabase/ssr'
import { cookieOptions } from './cookies.ts'

test('the session is sent only over HTTPS, except on a local address', () => {
  const before = process.env.SITE_URL
  try {
    for (const [address, secure] of [['https://spotly.example', true], ['http://localhost:3000', false], ['', true]] as const) {
      process.env.SITE_URL = address
      assert.equal(cookieOptions().secure, secure, address)
    }
  } finally {
    if (before === undefined) delete process.env.SITE_URL
    else process.env.SITE_URL = before
  }
})

test('the library of Supabase uses this for the cookies it writes', async () => {
  const written: { name: string; options: { secure?: boolean; sameSite?: unknown } }[] = []
  const old = 'sb-127-auth-token'
  const client = createServerClient('http://127.0.0.1:1', 'key', {
    cookieOptions: { secure: true },
    cookies: { getAll: () => [{ name: old, value: 'base64-e30' }], setAll: (list) => void written.push(...list) },
  })
  await client.auth.signOut({ scope: 'local' }).catch(() => {})
  assert.ok(written.length > 0)
  for (const { options } of written) assert.deepEqual([options.secure, options.sameSite], [true, 'lax'])
})
