import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { clearData, createCrowd, createPerson, hold, prague, server, spotId, sql, visitor } from './local.ts'

const start = prague(3, '12:00')
const received: { event: string; payload: unknown; at: number }[] = []

before(async () => {
  clearData()
  const channel = visitor.channel('venue')
  for (const event of ['taken-times', 'venue-changed']) {
    channel.on('broadcast', { event }, (message) => {
      received.push({ event, payload: message.payload, at: Date.now() })
    })
  }
  await new Promise<void>((resolve, reject) => {
    channel.subscribe((status, error) => {
      if (status === 'SUBSCRIBED') resolve()
      else if (status !== 'CLOSED') reject(error ?? new Error(status))
    })
  })
})
after(async () => {
  await visitor.removeAllChannels()
  await visitor.realtime.disconnect()
  clearData()
})

async function next(event: string) {
  const deadline = Date.now() + 2000
  while (Date.now() < deadline) {
    const index = received.findIndex((message) => message.event === event)
    if (index >= 0) return received.splice(index, 1)[0]
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  return undefined
}

test('a new booking reaches an open map within 2 seconds and names nobody', async () => {
  received.length = 0
  const [person = ''] = createCrowd(1)
  await hold(person, { spot: spotId('Desk 1'), start, minutes: 60, guests: 1 })

  const message = await next('taken-times')
  assert.ok(message, 'no message arrived')
  const { id, ...rest } = message.payload as Record<string, unknown>
  assert.deepEqual(rest, { dates: [start.slice(0, 10)] })
  assert.ok(!JSON.stringify(message.payload).includes(person))
})

test('a change that does not free or take a place stays silent', async () => {
  received.length = 0
  sql(`update public.bookings set checkout_session_id = 'cs_test'`)
  await new Promise((resolve) => setTimeout(resolve, 700))
  assert.deepEqual(received, [])
})

test('releasing a place and changing the venue are announced', async () => {
  received.length = 0
  sql(`update public.bookings set status = 'cancelled', cancelled_at = now()`)
  assert.ok(await next('taken-times'))
  sql(`update public.spots set active = active where name = 'Desk 1'`)
  assert.ok(await next('venue-changed'))
})

test('the server can make someone an administrator, a browser cannot', async () => {
  const person = await createPerson()
  const change = { p_email: person.email.toUpperCase(), p_role: 'admin' } as const
  assert.ok((await visitor.rpc('set_user_role', change)).error)
  assert.equal((await server.rpc('set_user_role', change)).data, true)
  assert.equal(sql(`select role from public.profiles where id = '${person.id}'`), 'admin')
  assert.equal((await server.rpc('set_user_role', { ...change, p_email: 'nobody@test.example' })).data, false)
})
