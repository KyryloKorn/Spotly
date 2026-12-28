import assert from 'node:assert/strict'
import { after, before, beforeEach, mock, test } from 'node:test'
import {
  findBookings, findPayments, loadActivity, loadAdminBooking, loadLastCheck, loadOverview, loadProblems,
  readBookingFilter, readPaymentFilter,
} from '../../src/lib/admin.ts'
import { startMembership } from '../../src/lib/membership.ts'
import { cancelAsAdmin, cancelBooking } from '../../src/lib/payments.ts'
import { checkWithStripe, compareWithStripe } from '../../src/lib/stripe-check.ts'
import { count, deliver, deps, fake, message, open, openAndPay, place, runOut, startOver, statusOf } from './checkout.ts'
import { clearData, createPerson, prague, quote, server, signIn, spotId, sql, visitor, type Client } from './local.ts'

const zone = 'Europe/Prague'
const today = prague(0, '12:00').slice(0, 10)
let anna = ''
let boris = ''
let admin = { id: '', email: '' }
let viewer = { id: '', email: '' }
let db: Client

const restoreVenue = () => sql(`
  update public.settings set booking_window_days = 14, member_window_days = 30, member_discount_percent = 20, cancel_hours = 24;
  insert into public.opening_hours select day, '08:00', '22:00' from generate_series(1, 7) as day
    on conflict (weekday) do update set opens = '08:00', closes = '22:00';
  update public.spots set name = 'Desk 1', seats = 1, price_cents = 400, features = '{window,power}' where id = ${spotId('Desk 1')};
`)

before(() => mock.method(console, 'error', () => {}))
beforeEach(async () => {
  [anna, boris] = startOver()
  restoreVenue()
  sql(`update public.profiles set name = 'Anna' where id = '${anna}'; update public.profiles set name = 'Boris 100%' where id = '${boris}'`)
  ;[admin, viewer] = await Promise.all([createPerson('admin'), createPerson('viewer')])
  db = await signIn(admin.email)
})
after(() => {
  restoreVenue()
  clearData()
  fake.close()
})

const startsIn = (id: string, time: string) => sql(`
  update public.bookings set period = tstzrange(now() + interval '${time}', now() + interval '${time}' + interval '2 hours')
  where id = '${id}'
`)
const mark = (id: string, attendance: 'arrived' | 'no_show' | null) => server.rpc('set_attendance', {
  p_admin_id: admin.id, p_booking_id: id, p_attendance: attendance as 'arrived',
})
const desk = { p_spot_id: spotId('Desk 1'), p_name: 'Desk 1', p_seats: 1, p_price_cents: 400, p_active: true, p_features: ['window' as const, 'power' as const] }
const rules = { p_booking_window_days: 14, p_member_window_days: 30, p_member_discount_percent: 20, p_cancel_hours: 24 }
const week = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opens: '08:00', closes: '22:00' }))
const actions = () => sql('select action from public.activity_log order by id').split('\n').filter(Boolean)

async function joinAndPay(userId: string) {
  const result = await startMembership(deps, 'price_test', { id: userId })
  assert.ok(result.ok)
  const session = [...fake.sessions.values()].at(-1)
  const subscription = fake.join(session?.id ?? '')
  const invoice = fake.invoice(subscription)
  await deliver(message('invoice.paid', invoice))
  return { subscription, invoice }
}

test('viewers and customers cannot change anything, even with the server key', async () => {
  const booking = await openAndPay(anna)
  for (const id of [viewer.id, anna, '00000000-0000-4000-8000-000000000000']) {
    const p_admin_id = id
    const answers = await Promise.all([
      server.rpc('admin_cancel_booking', { p_admin_id, p_booking_id: booking.id }),
      server.rpc('set_attendance', { p_admin_id, p_booking_id: booking.id, p_attendance: 'arrived' }),
      server.rpc('settle_refund', { p_admin_id, p_refund_id: booking.id }),
      server.rpc('update_spot', { p_admin_id, ...desk, p_price_cents: 50 }),
      server.rpc('update_settings', { p_admin_id, ...rules, p_cancel_hours: 0 }),
      server.rpc('update_opening_hours', { p_admin_id, p_hours: [] }),
      server.rpc('set_closed_day', { p_admin_id, p_day: today, p_closed: true, p_reason: '' }),
      server.rpc('record_stripe_check', { p_admin_id, p_result: {} }),
    ])
    assert.deepEqual(answers.map(({ error }) => error?.message), Array(8).fill('admins_only'))
  }
  assert.equal(statusOf(booking.id), 'confirmed')
  assert.equal(count('activity_log'), 0)
})

test('an administrator always returns the whole amount, once', async () => {
  const booking = await openAndPay(anna)
  startsIn(booking.id, '-30 minutes')
  await mark(booking.id, 'arrived').throwOnError()
  const results = await Promise.all(Array.from({ length: 10 }, () => cancelAsAdmin(deps, admin.id, booking.id)))
  assert.deepEqual(results, Array(10).fill({ ok: true }))
  assert.equal(statusOf(booking.id), 'cancelled')
  assert.equal(sql('select amount_cents, reason, status from public.refunds'), '800|admin_cancelled|succeeded')
  assert.equal(fake.refunds.size, 1)
  assert.deepEqual(actions(), ['attendance_changed', 'booking_cancelled'])
})

test('unpaid bookings and visits that are over cannot be cancelled by an administrator', async () => {
  const booking = await openAndPay(anna)
  startsIn(booking.id, '-3 hours')
  assert.deepEqual(await cancelAsAdmin(deps, admin.id, booking.id), { ok: false, code: 'already_over' })
  const unpaid = await open(boris)
  assert.deepEqual(await cancelAsAdmin(deps, admin.id, unpaid.id), { ok: false, code: 'not_confirmed' })
  assert.equal(count('refunds'), 0)
})

test('a booking keeps the refund rule it was made with', async () => {
  const booking = await openAndPay(anna)
  startsIn(booking.id, '30 hours')
  await server.rpc('update_settings', { p_admin_id: admin.id, ...rules, p_cancel_hours: 72 }).throwOnError()
  const later = await openAndPay(boris, { ...place, start: prague(2, '12:00') })
  assert.equal(sql(`select string_agg(cancel_hours::text, ' ' order by created_at) from public.bookings`), '24 72')
  assert.deepEqual(await cancelBooking(deps, anna, booking.id, true), { ok: true })
  assert.deepEqual(await cancelBooking(deps, boris, later.id, true), { ok: false, code: 'refund_rule_changed' })
})

test('arrival marks follow the clock and can be taken back', async () => {
  const booking = await openAndPay(anna)
  const attendance = () => sql(`select attendance from public.bookings where id = '${booking.id}'`)
  startsIn(booking.id, '2 hours')
  assert.equal((await mark(booking.id, 'arrived')).error?.message, 'too_early')
  startsIn(booking.id, '50 minutes')
  assert.equal((await mark(booking.id, 'no_show')).error?.message, 'too_early')
  await mark(booking.id, 'arrived').throwOnError()
  await mark(booking.id, 'arrived').throwOnError()
  assert.equal(attendance(), 'arrived')
  startsIn(booking.id, '-20 minutes')
  await mark(booking.id, 'no_show').throwOnError()
  assert.equal(attendance(), 'no_show')
  await mark(booking.id, null).throwOnError()
  assert.equal(attendance(), '')
  assert.equal(count('activity_log'), 3, 'a repeated mark is not written down again')
  assert.equal((await mark((await open(boris)).id, 'arrived')).error?.message, 'not_confirmed')
})

test('a changed place shows the old and new values in the log', async () => {
  const paid = await openAndPay(anna)
  const save = (change: object) => server.rpc('update_spot', { p_admin_id: admin.id, ...desk, ...change })
  await save({}).throwOnError()
  await save({ p_features: ['power', 'window', 'power'] }).throwOnError()
  assert.equal(count('activity_log'), 0)

  await save({ p_features: ['quiet'] }).throwOnError()
  assert.deepEqual((await loadActivity(db, 1)).entries[0]?.details, {
    name: 'Desk 1', changes: { features: [['window', 'power'], ['quiet']] },
  })
  await save({ p_features: [] }).throwOnError()
  assert.equal(sql(`select features from public.spots where id = ${desk.p_spot_id}`), '{}')
  await save({}).throwOnError()

  await save({ p_name: ' Window desk ', p_price_cents: 450 }).throwOnError()
  const { entries } = await loadActivity(db, 1)
  assert.deepEqual(entries[0]?.details, {
    name: 'Window desk', changes: { name: ['Desk 1', 'Window desk'], price_cents: [400, 450] },
  })
  assert.equal(entries[0]?.profiles?.name, sql(`select name from public.profiles where id = '${admin.id}'`))
  const request = { spot: desk.p_spot_id, start: prague(4, '12:00'), minutes: 60, guests: 1 }
  assert.equal((await quote(visitor, request)).data?.[0]?.price_cents, 450)
  assert.equal(sql(`select amount_cents from public.bookings where id = '${paid.id}'`), '800')

  assert.equal((await save({ p_name: 'Desk 2' })).error?.message, 'name_taken')
  for (const change of [{ p_name: ' ' }, { p_seats: 0 }, { p_price_cents: 10 }, { p_name: null }]) {
    assert.equal((await save(change)).error?.message, 'bad_request', JSON.stringify(change))
  }
})

test('impossible hours and rules change nothing', async () => {
  const hours = (p_hours: object[] | null) => server.rpc('update_opening_hours', { p_admin_id: admin.id, p_hours: p_hours as object[] as never })
  const bad = [
    null, [{ weekday: 1, opens: '10:00', closes: '09:00' }], [{ weekday: 8, opens: '08:00', closes: '09:00' }],
    [{ weekday: 1, opens: 'x', closes: '09:00' }], [{ opens: '08:00', closes: '09:00' }], [week[0], week[0]] as object[],
  ]
  for (const wrong of bad) assert.equal((await hours(wrong)).error?.message, 'bad_request', JSON.stringify(wrong))
  assert.equal(count('opening_hours'), 7)

  const save = (change: object) => server.rpc('update_settings', { p_admin_id: admin.id, ...rules, ...change })
  assert.equal((await save({ p_member_window_days: 7 })).error?.message, 'member_window_too_short')
  assert.equal((await save({ p_cancel_hours: 721 })).error?.message, 'bad_request')
  await save({}).throwOnError()
  await hours(week).throwOnError()
  assert.equal(count('activity_log'), 0)
})

test('no price or discount makes a visit cheaper than Stripe accepts', async () => {
  const discount = (p_member_discount_percent: number) => server.rpc('update_settings', { p_admin_id: admin.id, ...rules, p_member_discount_percent })
  const spot = (name: string, p_price_cents: number) => server.rpc('update_spot', {
    p_admin_id: admin.id, ...desk, p_spot_id: spotId(name), p_name: name, p_seats: 2, p_features: [], p_price_cents,
  })
  const code = (answer: { error: { message: string } | null }) => answer.error?.message ?? 'saved'

  assert.equal(code(await discount(100)), 'price_too_low')
  assert.equal(code(await discount(76)), 'price_too_low')
  assert.equal(code(await discount(75)), 'saved', 'an hour at a desk costs exactly 1 euro')
  assert.equal(code(await spot('Desk 1', 397)), 'price_too_low')
  await discount(20).throwOnError()

  assert.equal(code(await spot('Desk 1', 124)), 'price_too_low')
  assert.equal(code(await spot('Desk 1', 125)), 'saved')
  assert.equal(code(await spot('Table 1', 99)), 'price_too_low')
  assert.equal(code(await spot('Table 1', 100)), 'saved', 'tables have no discount')
  sql(`update public.spots set price_cents = 1000, features = '{window,power,quiet}' where name = 'Table 1'`)

  await spot('Desk 1', 400).throwOnError()
  const both = await Promise.all([discount(60), spot('Desk 1', 200)])
  assert.deepEqual(both.map(code).toSorted(), ['price_too_low', 'saved'], 'two changes at once see each other')
})

test('new hours, closed days and repairs are listed when a paid booking no longer fits', async () => {
  await openAndPay(anna)
  const day = place.start.slice(0, 10)
  const weekday = Number(sql(`select extract(isodow from date '${day}')`))
  const why = async () => (await loadProblems(db)).map(({ kind, detail, person }) => [kind, detail, person])
  const expected = (detail: string) => [['booking_conflict', detail, 'Anna']]
  const hours = (p_hours: object[]) => server.rpc('update_opening_hours', { p_admin_id: admin.id, p_hours: p_hours as never }).throwOnError()
  const closed = (p_closed: boolean) => server.rpc('set_closed_day', { p_admin_id: admin.id, p_day: day, p_closed, p_reason: ' Holiday ' }).throwOnError()
  assert.deepEqual(await why(), [])

  await hours(week.map((entry) => (entry.weekday === weekday ? { ...entry, closes: '13:00' } : entry)))
  assert.deepEqual(await why(), expected('outside_hours'))
  await hours(week.filter((entry) => entry.weekday !== weekday))
  assert.deepEqual(await why(), expected('outside_hours'))
  const { entries: [last] } = await loadActivity(db, 1)
  assert.deepEqual(last?.details, { changes: { [weekday]: ['08:00–13:00', null] } })
  await hours(week)

  await closed(true)
  await closed(true)
  assert.deepEqual(await why(), expected('day_closed'))
  assert.equal(sql('select reason from public.closed_days'), 'Holiday')
  await closed(false)

  await server.rpc('update_spot', { p_admin_id: admin.id, ...desk, p_active: false }).throwOnError()
  assert.deepEqual(await why(), expected('spot_off'))
  assert.deepEqual(actions(), ['hours_changed', 'hours_changed', 'hours_changed', 'day_closed', 'day_opened', 'spot_changed'])
  const past = await server.rpc('set_closed_day', { p_admin_id: admin.id, p_day: '2020-01-01', p_closed: true, p_reason: '' })
  assert.equal(past.error?.message, 'in_the_past')
})

test('a failed refund stays on the list until someone returns the money', async () => {
  const booking = await openAndPay(anna)
  fake.state.refundStatus = 'failed'
  await cancelAsAdmin(deps, admin.id, booking.id)
  const [problem] = await loadProblems(db)
  assert.equal(problem?.kind, 'refund_failed')
  assert.equal(problem?.amount_cents, 800)
  const kept = async () => (await findPayments(db, readPaymentFilter({}))).totals
  assert.deepEqual(await kept(), { payments: 1, paid_cents: 800, refunded_cents: 0 })

  const settle = () => server.rpc('settle_refund', { p_admin_id: admin.id, p_refund_id: problem?.refund_id ?? '' })
  await settle().throwOnError()
  await settle().throwOnError()
  assert.deepEqual(await loadProblems(db), [])
  assert.deepEqual(await kept(), { payments: 1, paid_cents: 800, refunded_cents: 800 })
  assert.deepEqual(actions(), ['booking_cancelled', 'refund_settled'])
})

test('a refund that works cannot be marked as returned by hand', async () => {
  const booking = await openAndPay(anna)
  await cancelAsAdmin(deps, admin.id, booking.id)
  const { error } = await server.rpc('settle_refund', { p_admin_id: admin.id, p_refund_id: sql('select id from public.refunds') })
  assert.equal(error?.message, 'refund_not_failed')
})

test('the list of bookings can be searched, filtered and turned over', async () => {
  const paid = await openAndPay(anna)
  const cancelled = await openAndPay(boris, { ...place, start: prague(4, '12:00') })
  await cancelAsAdmin(deps, admin.id, cancelled.id)
  const abandoned = await open(anna, { ...place, start: prague(5, '12:00') })
  runOut(abandoned.id)
  const waiting = await open(boris, { ...place, start: prague(6, '12:00') })

  const ids = async (params: Record<string, string>) => (
    (await findBookings(db, readBookingFilter(params), today, zone)).bookings.map(({ id }) => id)
  )
  assert.deepEqual(await ids({}), [paid.id, cancelled.id, waiting.id])
  assert.deepEqual(await ids({ state: 'booked' }), [paid.id])
  assert.deepEqual(await ids({ state: 'waiting' }), [waiting.id])
  assert.deepEqual(await ids({ state: 'cancelled' }), [cancelled.id])
  assert.deepEqual(await ids({ state: 'unpaid' }), [abandoned.id])
  assert.deepEqual(await ids({ q: 'ANNA' }), [paid.id])
  assert.deepEqual(await ids({ q: '%' }), [cancelled.id, waiting.id], 'signs are not wildcards')
  const code = sql(`select code from public.bookings where id = '${paid.id}'`)
  assert.deepEqual(await ids({ q: ` ${code.slice(0, 6).toLowerCase()} ` }), [paid.id])
  assert.equal((await loadAdminBooking(db, code))?.payment?.amount_cents, 800)

  assert.deepEqual(await ids({ when: 'today' }), [])
  startsIn(paid.id, '-3 hours')
  assert.deepEqual(await ids({ when: 'past' }), [paid.id])
  sql(`update public.bookings set period = tstzrange('${prague(0, '10:00')}', '${prague(0, '12:00')}') where id = '${paid.id}'`)
  assert.deepEqual(await ids({ when: 'today' }), [paid.id])

  sql(`
    insert into public.bookings (user_id, spot_id, period, guests, status, price_cents, currency, hold_expires_at, confirmed_at)
    select '${anna}', ${spotId('Desk 5')}, tstzrange(now() + n * interval '1 day', now() + n * interval '1 day' + interval '1 hour'),
      1, 'confirmed', 400, 'eur', now(), now() from generate_series(1, 30) as n
  `)
  const list = await findBookings(db, readBookingFilter({ state: 'booked', page: '2' }), today, zone)
  assert.equal(list.total, 30)
  assert.equal(list.bookings.length, 5)
})

test('revenue, the list of payments and the numbers of the month agree', async () => {
  const kept = await openAndPay(anna)
  const returned = await openAndPay(boris, { ...place, start: prague(4, '12:00'), minutes: 60 })
  await cancelAsAdmin(deps, admin.id, returned.id)
  await joinAndPay(anna)
  sql(`update public.bookings set period = tstzrange('${prague(0, '10:00')}', '${prague(0, '12:00')}') where id = '${kept.id}'`)

  const overview = await loadOverview(db)
  const month = today.slice(0, 7)
  assert.equal(overview.months.length, 12)
  assert.deepEqual(overview.months.at(-1), { month, bookings: 800, memberships: 2900, refunded: 400 })
  assert.equal(overview.members, 1)
  assert.equal(overview.days.length, 14)
  assert.deepEqual(overview.days.find(({ day }) => day === today), {
    day: today, bookings: 1, guests: 1, bookedMinutes: 120, openMinutes: 27 * 14 * 60,
  })

  const totals = async (params: Record<string, string>) => (await findPayments(db, readPaymentFilter(params))).totals
  assert.deepEqual(await totals({ month }), { payments: 3, paid_cents: 4100, refunded_cents: 400 })
  assert.deepEqual(await totals({ kind: 'membership' }), { payments: 1, paid_cents: 2900, refunded_cents: 0 })
  assert.deepEqual(await totals({ refund: 'yes' }), { payments: 1, paid_cents: 400, refunded_cents: 400 })
  assert.deepEqual(await totals({ q: 'boris', refund: 'no' }), { payments: 0, paid_cents: 0, refunded_cents: 0 })
})

test('a payment just after midnight in Prague belongs to the new month', async () => {
  await openAndPay(anna)
  const first = `${today.slice(0, 7)}-01`
  const paidAt = (time: string) => sql(`update public.payments set paid_at = ('${first}'::timestamp + interval '${time}') at time zone '${zone}'`)
  const sums = async () => (await loadOverview(db)).months.slice(-2).map(({ bookings }) => bookings)
  paidAt('1 minute')
  assert.deepEqual(await sums(), [0, 800])
  assert.equal((await findPayments(db, readPaymentFilter({ month: first.slice(0, 7) }))).payments.length, 1)
  paidAt('-1 minute')
  assert.deepEqual(await sums(), [800, 0])
  assert.equal((await findPayments(db, readPaymentFilter({ month: first.slice(0, 7) }))).payments.length, 0)
})

test('Spotly and Stripe show the same money for the same payments', async () => {
  await openAndPay(anna)
  const returned = await openAndPay(boris, { ...place, start: prague(4, '12:00') })
  await cancelAsAdmin(deps, admin.id, returned.id)
  await joinAndPay(anna)
  fake.foreign.push({ id: 'pi_foreign', amount: 5000 })

  assert.deepEqual(await checkWithStripe(deps, admin.id), { ok: true })
  const check = await loadLastCheck(db)
  assert.equal(check?.by, sql(`select name from public.profiles where id = '${admin.id}'`))
  const { since: _, ...result } = check?.result ?? {}
  assert.deepEqual(result, {
    payments: 3, spotly: { paid: 4500, refunded: 800 }, stripe: { paid: 4500, refunded: 800 }, others: 1,
    differenceCount: 0, differences: [], failed: 0,
  })
})

test('the comparison finds money that only one side knows about', async () => {
  const booking = await openAndPay(anna)
  const code = sql(`select code from public.bookings where id = '${booking.id}'`)
  await fake.stripe.refunds.create({ payment_intent: `pi_${booking.session}`, amount: 800 })
  const lost = await open(boris, { ...place, start: prague(4, '12:00') })
  fake.pay(lost.session)
  const { invoice } = await joinAndPay(anna)
  sql(`delete from public.payments where kind = 'membership'`)

  const result = await compareWithStripe(deps)
  assert.deepEqual(result.differences.toSorted((a, b) => a.label.localeCompare(b.label)), [
    { label: code, spotly: { paid: 800, refunded: 0 }, stripe: { paid: 800, refunded: 800 } },
    { label: `pi_${lost.session}`, spotly: null, stripe: { paid: 800, refunded: 0 } },
    { label: `pi_${invoice.id}`, spotly: null, stripe: { paid: 2900, refunded: 0 } },
  ].toSorted((a, b) => a.label.localeCompare(b.label)))
  assert.equal(result.others, 0)

  await checkWithStripe(deps, null)
  const check = await loadLastCheck(db)
  assert.equal(check?.by, null)
  assert.deepEqual(check?.result.differences, [], 'everything that was lost is made up for first')
})

test('when Stripe is down the button says so and nothing is written', async () => {
  await openAndPay(anna)
  fake.state.offline = true
  assert.deepEqual(await checkWithStripe(deps, admin.id), { ok: false, code: 'stripe_unavailable' })
  assert.equal(count('activity_log'), 0)
})

test('a viewer sees all the numbers, but no name anywhere', async () => {
  const booking = await openAndPay(anna)
  await openAndPay(boris, { ...place, start: prague(4, '12:00') })
  await mark(booking.id, null).throwOnError()
  await server.rpc('update_settings', { p_admin_id: admin.id, ...rules, p_cancel_hours: 48 }).throwOnError()
  await checkWithStripe(deps, admin.id)
  await server.rpc('update_spot', { p_admin_id: admin.id, ...desk, p_active: false }).throwOnError()

  const watching = await signIn(viewer.email)
  const short = (id: string) => `User ${id.slice(0, 4).toUpperCase()}`
  const code = sql(`select code from public.bookings where id = '${booking.id}'`)
  const seen = async (client: Client) => ({
    bookings: (await findBookings(client, readBookingFilter({}), today, zone)).bookings.map(({ profiles }) => profiles?.name),
    booking: (await loadAdminBooking(client, code))?.profiles?.name,
    payments: (await findPayments(client, readPaymentFilter({}))).payments.map(({ profiles }) => profiles?.name).toSorted(),
    problems: (await loadProblems(client)).map(({ person }) => person),
    activity: [...new Set((await loadActivity(client, 1)).entries.map(({ profiles }) => profiles?.name))],
    check: (await loadLastCheck(client))?.by,
    found: (await findBookings(client, readBookingFilter({ q: 'anna' }), today, zone)).total,
  })
  assert.deepEqual(await seen(watching), {
    bookings: [short(anna), short(boris)], booking: short(anna), payments: [short(anna), short(boris)].toSorted(),
    problems: [short(anna), short(boris)], activity: [short(admin.id)], check: short(admin.id), found: 0,
  })
  const names = await seen(db)
  assert.deepEqual(names.bookings, ['Anna', 'Boris 100%'])
  assert.equal(names.found, 1)
  assert.deepEqual((await watching.from('profiles').select('id')).data, [{ id: viewer.id }])

  sql(`delete from auth.users where id = '${anna}'`)
  assert.equal((await loadAdminBooking(watching, code))?.profiles, null, 'a deleted account stays recognisable')
})
