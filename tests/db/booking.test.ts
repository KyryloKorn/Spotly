import assert from 'node:assert/strict'
import { before, beforeEach, test } from 'node:test'
import { clearData, createCrowd, hold, prague, server, spotId, sql, visitor } from './local.ts'

type Person = { id: string }

function crowd(count: 1): [Person]
function crowd(count: 2): [Person, Person]
function crowd(count: 3): [Person, Person, Person]
function crowd(count: number): Person[] {
  return createCrowd(count).map((id) => ({ id }))
}

const desk = spotId('Desk 1')
const table = spotId('Table 5')
const noon = prague(3, '12:00')
const lunch = { spot: table, start: noon, minutes: 120, guests: 4 }

before(clearData)
beforeEach(() => sql('truncate public.bookings cascade'))

test('50 people asking for one place at the same moment give exactly one booking', async () => {
  const people = createCrowd(50)
  const results = await Promise.all(people.map((id) => hold(id, lunch)))

  assert.equal(results.filter((result) => result.data).length, 1)
  const refused = results.filter((result) => result.error).map((result) => result.error?.message)
  assert.deepEqual(refused, Array(49).fill('spot_taken'))
  assert.equal(sql('select count(*) from public.bookings'), '1')
})

test('50 overlapping but different times never leave two bookings that overlap', async () => {
  const people = createCrowd(50)
  const starts = [prague(3, '10:00'), prague(3, '10:30'), prague(3, '11:00'), noon, prague(3, '12:30')]
  const results = await Promise.all(
    people.map((id, i) => hold(id, { ...lunch, start: starts[i % starts.length] ?? noon })),
  )

  for (const { error } of results) if (error) assert.equal(error.message, 'spot_taken')
  assert.ok(results.some((result) => result.data))
  assert.equal(
    sql('select count(*) from public.bookings a join public.bookings b on a.id < b.id and a.period && b.period'),
    '0',
  )
})

test('a double click returns the same booking', async () => {
  const [person] = crowd(1)
  const results = await Promise.all(Array.from({ length: 10 }, () => hold(person.id, lunch)))

  assert.deepEqual(results.map((result) => result.error), Array(10).fill(null))
  assert.equal(new Set(results.map((result) => result.data?.id)).size, 1)
})

test('one person cannot hold two places at once', async () => {
  const [person] = crowd(1)
  const results = await Promise.all([
    hold(person.id, lunch),
    hold(person.id, { spot: desk, start: noon, minutes: 60, guests: 1 }),
  ])

  assert.equal(results.filter((result) => result.data).length, 1)
  assert.equal(results.find((result) => result.error)?.error?.message, 'hold_exists')
})

test('bookings may touch but not overlap', async () => {
  const [first, second, third] = crowd(3)
  assert.equal((await hold(first.id, lunch)).error, null)
  assert.equal((await hold(second.id, { ...lunch, start: prague(3, '14:00') })).error, null)
  assert.equal((await hold(third.id, { ...lunch, start: prague(3, '13:30') })).error?.message, 'spot_taken')
})

test('the database refuses an overlap even without our functions', async () => {
  const [person] = crowd(1)
  await hold(person.id, lunch)
  assert.throws(
    () => sql(`
      insert into public.bookings (spot_id, period, guests, status, price_cents, currency, hold_expires_at, confirmed_at)
      select spot_id, period, 1, 'confirmed', 1000, 'eur', now(), now() from public.bookings
    `),
    /bookings_no_overlap/,
  )
})

test('a hold lasts longer than the payment page and saves the price', async () => {
  const [person] = crowd(1)
  const { data } = await hold(person.id, lunch)
  assert.ok(data)
  assert.equal(data.status, 'held')
  assert.equal(data.amount_cents, 1000)
  assert.equal(data.currency, 'eur')
  assert.match(data.code, /^[A-HJ-NP-Z2-9]{8}$/)
  const minutes = (new Date(data.hold_expires_at).getTime() - Date.now()) / 60_000
  assert.ok(minutes > 35 && minutes < 37, `${minutes} minutes`)
})

test('an unpaid place is free again when its time runs out', async () => {
  const [first, second] = crowd(2)
  await hold(first.id, lunch)
  sql(`update public.bookings set hold_expires_at = now() - interval '1 second'`)

  const { data: taken } = await visitor.rpc('get_availability', { p_date: noon.slice(0, 10) })
  assert.deepEqual(taken, [])
  assert.equal((await hold(second.id, lunch)).error, null)
  assert.equal(sql(`select status from public.bookings where user_id = '${first.id}'`), 'expired')
})

test('expire_holds leaves active holds and confirmed bookings alone', async () => {
  const [late, active, paid] = crowd(3)
  await hold(late.id, lunch)
  await hold(active.id, { ...lunch, spot: spotId('Table 6') })
  await hold(paid.id, { ...lunch, spot: spotId('Table 7') })
  sql(`
    update public.bookings set hold_expires_at = now() - interval '1 second' where user_id in ('${late.id}', '${paid.id}');
    update public.bookings set status = 'confirmed', confirmed_at = now() where user_id = '${paid.id}';
  `)
  await server.rpc('expire_holds')

  const status = (id: string) => sql(`select status from public.bookings where user_id = '${id}'`)
  assert.equal(status(late.id), 'expired')
  assert.equal(status(active.id), 'held')
  assert.equal(status(paid.id), 'confirmed')
})

test('only the owner can release a hold, and only once', async () => {
  const [owner, other] = crowd(2)
  const { data: booking } = await hold(owner.id, lunch)
  assert.ok(booking)
  const release = (id: string) => server.rpc('release_hold', { p_user_id: id, p_booking_id: booking.id })

  assert.equal((await release(other.id)).data, false)
  assert.equal((await release(owner.id)).data, true)
  assert.equal((await release(owner.id)).data, false)
  assert.equal((await hold(other.id, lunch)).error, null)
})

test('a confirmed booking cannot be released as a hold', async () => {
  const [person] = crowd(1)
  const { data: booking } = await hold(person.id, lunch)
  assert.ok(booking)
  sql(`update public.bookings set status = 'confirmed', confirmed_at = now()`)
  const { data } = await server.rpc('release_hold', { p_user_id: person.id, p_booking_id: booking.id })
  assert.equal(data, false)
})

test('the timer that frees unpaid places is running', () => {
  assert.equal(sql(`select schedule from cron.job where jobname = 'expire-holds' and active`), '* * * * *')
})
