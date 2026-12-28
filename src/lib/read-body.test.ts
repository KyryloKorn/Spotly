import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readBody } from './read-body.ts'

const post = (body: BodyInit | null, headers?: HeadersInit) => (
  new Request('http://spotly.invalid', { method: 'POST', body, headers, duplex: 'half' } as RequestInit)
)

test('reads a request up to the limit, exactly as it was sent', async () => {
  assert.equal(await readBody(post('{"name": "Káva ☕"}\n'), 100), '{"name": "Káva ☕"}\n')
  assert.equal(await readBody(post('12345'), 5), '12345')
  assert.equal(await readBody(post(null), 5), '')
})

test('refuses a longer request, also when it lies about its length', async () => {
  assert.equal(await readBody(post('123456'), 5), null)
  assert.equal(await readBody(post('12', { 'content-length': '6' }), 5), null)

  let sent = 0
  const endless = new ReadableStream({
    pull(stream) {
      sent += 1
      stream.enqueue(new Uint8Array(1000))
    },
  })
  assert.equal(await readBody(post(endless), 10_000), null)
  assert.ok(sent < 20, `${sent} parts were read`)
})

test('a letter that arrives in two parts stays whole', async () => {
  const [first, second] = [new Uint8Array([0xe2, 0x82]), new Uint8Array([0xac])]
  const stream = new ReadableStream({
    start(to) {
      to.enqueue(first)
      to.enqueue(second)
      to.close()
    },
  })
  assert.equal(await readBody(post(stream), 10), '€')
})
