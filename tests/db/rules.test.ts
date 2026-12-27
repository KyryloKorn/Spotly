import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { clearData, createPerson, hold, prague, quote, signIn, spotId, sql, visitor, type Request } from './local.ts'

const desk = spotId('Desk 1')
const table = spotId('Table 5')
const room = spotId('Meeting room')
const noon = prague(3, '12:00')

before(clearData)
after(clearData)

const deskRequest: Request = { spot: desk, start: noon, minutes: 60, guests: 1 }
const tableRequest: Request = { spot: table, start: noon, minutes: 120, guests: 4 }

const refused: [string, Request, string][] = [
  ['unknown place', { ...deskRequest, spot: 9999 }, 'spot_not_found'],
  ['too many people', { ...tableRequest, guests: 5 }, 'wrong_guests'],
  ['no people', { ...tableRequest, guests: 0 }, 'wrong_guests'],
  ['table for an hour', { ...tableRequest, minutes: 60 }, 'wrong_length'],
  ['table for 3.5 hours', { ...tableRequest, minutes: 210 }, 'wrong_length'],
  ['desk for 30 minutes', { ...deskRequest, minutes: 30 }, 'wrong_length'],
  ['desk for 8.5 hours', { ...deskRequest, start: prague(3, '08:00'), minutes: 510 }, 'wrong_length'],
  ['length of 70 minutes', { ...deskRequest, minutes: 70 }, 'wrong_length'],
  ['negative length', { ...deskRequest, minutes: -60 }, 'wrong_length'],
  ['yesterday', { ...deskRequest, start: prague(-1, '12:00') }, 'in_the_past'],
  ['15 days ahead', { ...deskRequest, start: prague(15, '12:00') }, 'too_far_ahead'],
  ['start at 12:10', { ...deskRequest, start: prague(3, '12:10') }, 'wrong_start_time'],
  ['start with seconds', { ...deskRequest, start: prague(3, '12:00:30') }, 'wrong_start_time'],
  ['before opening', { ...deskRequest, start: prague(3, '07:30') }, 'outside_hours'],
  ['after closing', { ...deskRequest, start: prague(3, '21:30') }, 'outside_hours'],
  ['over midnight', { ...deskRequest, start: prague(3, '21:00'), minutes: 240 }, 'outside_hours'],
  ['endless date', { ...deskRequest, start: 'infinity' }, 'bad_request'],
]

for (const [name, request, code] of refused) {
  test(`refuses: ${name}`, async () => {
    assert.equal((await quote(visitor, request)).error?.message, code)
  })
}

test('holding a place follows the same rules as the price', async () => {
  const person = await createPerson()
  assert.equal((await hold(person.id, { ...deskRequest, start: prague(3, '07:30') })).error?.message, 'outside_hours')
  assert.equal((await hold(person.id, { ...tableRequest, guests: 5 })).error?.message, 'wrong_guests')
})

test('missing values are refused', async () => {
  const { error } = await visitor.rpc('quote_booking', {
    p_spot_id: desk, p_start: noon, p_minutes: null as unknown as number, p_guests: 1,
  })
  assert.equal(error?.message, 'bad_request')
})

test('accepts the first and last possible time of the day and the last day', async () => {
  for (const request of [
    { ...deskRequest, start: prague(3, '08:00') },
    { ...deskRequest, start: prague(3, '21:00') },
    { ...deskRequest, start: prague(14, '12:00') },
  ]) {
    assert.equal((await quote(visitor, request)).error, null)
  }
})

test('refuses closed days and places under repair', async () => {
  sql(`insert into public.closed_days (day) values ('${noon.slice(0, 10)}')`)
  assert.equal((await quote(visitor, deskRequest)).error?.message, 'closed')
  sql('delete from public.closed_days')

  sql(`update public.spots set active = false where id = ${desk}`)
  assert.equal((await quote(visitor, deskRequest)).error?.message, 'spot_unavailable')
  sql(`update public.spots set active = true where id = ${desk}`)
})

test('a table has a fixed deposit, desks and the room cost money per hour', async () => {
  const price = async (request: Request) => (await quote(visitor, request)).data
  const euros = (price_cents: number) => [{ price_cents, discount_cents: 0, currency: 'eur' }]

  assert.deepEqual(await price(tableRequest), euros(1000))
  assert.deepEqual(await price({ ...tableRequest, minutes: 180 }), euros(1000))
  assert.deepEqual(await price(deskRequest), euros(400))
  assert.deepEqual(await price({ ...deskRequest, minutes: 90 }), euros(600))
  assert.deepEqual(await price({ ...deskRequest, start: prague(3, '08:00'), minutes: 480 }), euros(3200))
  assert.deepEqual(await price({ ...deskRequest, spot: room, minutes: 120, guests: 8 }), euros(3000))
})

test('members pay 20% less for desks and the room, and book up to 30 days ahead', async () => {
  const person = await createPerson()
  const member = await signIn(person.email)
  const discount = async (request: Request) => (await quote(member, request)).data?.[0]?.discount_cents
  const membership = (status: string, end: string) => sql(`
    delete from public.memberships;
    insert into public.memberships (user_id, stripe_subscription_id, status, current_period_end)
    values ('${person.id}', 'sub_test', '${status}', now() + interval '${end}');
  `)

  assert.equal(await discount(deskRequest), 0)

  membership('active', '20 days')
  assert.equal(await discount(deskRequest), 80)
  assert.equal(await discount({ ...deskRequest, spot: room }), 300)
  assert.equal(await discount(tableRequest), 0)
  assert.equal((await quote(member, { ...deskRequest, start: prague(30, '12:00') })).error, null)
  assert.equal((await quote(member, { ...deskRequest, start: prague(31, '12:00') })).error?.message, 'too_far_ahead')

  const { data: booking } = await hold(person.id, deskRequest)
  assert.equal(booking?.amount_cents, 320)

  membership('past_due', '20 days')
  assert.equal(await discount(deskRequest), 0)
  membership('active', '-2 days')
  assert.equal(await discount(deskRequest), 0)
})

// The clocks change on the last Sunday of March and October. The rolled back transaction
// allows booking far enough ahead to reach these days.
for (const [name, month, opensAtUtc] of [['summer', 3, '06:00'], ['winter', 10, '07:00']] as const) {
  test(`opening hours are right on the day clocks change to ${name} time`, () => {
    const day = sql(`
      select max(day)::date from generate_series(1, 380) as n,
        lateral (select (now() at time zone 'Europe/Prague')::date + n as day) as d
      where extract(month from day) = ${month} and extract(isodow from day) = 7
        and day - (now() at time zone 'Europe/Prague')::date <= 366
        and extract(month from day + 7) <> ${month}
    `)
    const check = (time: string, minutes: number) => sql(`
      begin;
      alter table public.settings drop constraint settings_booking_window_days_check;
      update public.settings set booking_window_days = 400;
      select price_cents from private.check_booking(
        null, ${desk}, ('${day} ${time}'::timestamp at time zone 'Europe/Prague'), ${minutes}, 1);
      rollback;
    `)

    assert.equal(sql(`select to_char(('${day} 08:00'::timestamp at time zone 'Europe/Prague') at time zone 'UTC', 'HH24:MI')`), opensAtUtc)
    assert.equal(check('08:00', 480), '3200')
    assert.equal(check('14:00', 480), '3200')
    assert.throws(() => check('07:30', 60), /outside_hours/)
    assert.throws(() => check('14:30', 480), /outside_hours/)
  })
}
