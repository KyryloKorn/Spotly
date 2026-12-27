import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  bookingDates, describeSpot, fitWish, freeUntil, lengthChoices, matchesFilters, readFilters, recommend, startTimes, wishPeriod,
  type Spot, type Venue, type Wish,
} from './venue.ts'

const timeZone = 'Europe/Prague'

function spot(id: number, zone_id: number, seats: number, min_minutes: number, max_minutes: number): Spot {
  return {
    id, zone_id, seats, min_minutes, max_minutes, name: `Place ${id}`, type: 'table', price_type: 'fixed',
    price_cents: 1000, shape: 'rect', x: 0, y: 0, width: 10, height: 10, active: true, features: [],
  }
}

const venue: Venue = {
  settings: {
    id: true, time_zone: timeZone, currency: 'eur', slot_minutes: 30, booking_window_days: 14,
    member_window_days: 30, member_discount_percent: 20, cancel_hours: 24, hold_minutes: 36,
  },
  zones: [
    { id: 1, name: 'Café', position: 1, map_width: 100, map_height: 100 },
    { id: 2, name: 'Coworking', position: 2, map_width: 100, map_height: 100 },
  ],
  spots: [spot(1, 1, 4, 90, 180), spot(2, 1, 8, 90, 180), spot(3, 2, 1, 60, 480), spot(4, 2, 8, 60, 480)],
  hours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: '08:00:00', closes: '22:00:00' })),
  closedDays: ['2027-01-06'],
  isMember: false,
  windowDays: 14,
}
// Tuesday, 12:10 in Prague
const now = new Date('2027-01-05T11:10:00Z')

test('offers only later times today, and only those that end before closing', () => {
  const today = startTimes(venue, '2027-01-05', 60, now)
  assert.equal(today[0], 12 * 60 + 30)
  assert.equal(today.at(-1), 21 * 60)
  assert.equal(startTimes(venue, '2027-01-07', 480, now).at(-1), 14 * 60)
  assert.equal(startTimes(venue, '2027-01-07', 60, now)[0], 8 * 60)
})

test('offers nothing on closed days and in the past', () => {
  for (const date of ['2027-01-06', '2027-01-10', '2027-01-04']) {
    assert.deepEqual(startTimes(venue, date, 60, now), [], date)
  }
})

test('chooses the first possible booking when nothing is asked for', () => {
  assert.deepEqual(fitWish({}, venue, now), { zoneId: 1, date: '2027-01-05', start: 750, minutes: 90, guests: 1 })
})

test('skips to the next open day late in the evening', () => {
  const late = new Date('2027-01-05T20:30:00Z')
  assert.equal(fitWish({}, venue, late).date, '2027-01-07')
  assert.deepEqual(fitWish({ date: '2027-01-05' }, venue, late), {
    zoneId: 1, date: '2027-01-05', start: null, minutes: 90, guests: 1,
  })
})

test('moves impossible requests to the closest possible one', () => {
  const wish = fitWish({ zoneId: 1, date: '2030-01-01', start: 1410, minutes: 480, guests: 99 }, venue, now)
  assert.deepEqual(wish, { zoneId: 1, date: '2027-01-19', start: 19 * 60, minutes: 180, guests: 8 })
  assert.deepEqual(fitWish({ zoneId: 77, date: '1999-01-01', guests: -3, minutes: NaN }, venue, now).date, '2027-01-05')
  assert.equal(fitWish({ guests: NaN }, venue, now).guests, 1)
})

test('keeps a good request as it is', () => {
  const wish: Wish = { zoneId: 2, date: '2027-01-08', start: 600, minutes: 240, guests: 5 }
  assert.deepEqual(fitWish(wish, venue, now), wish)
})

test('lists lengths and dates', () => {
  assert.deepEqual(lengthChoices(venue, 1), [90, 120, 150, 180])
  assert.deepEqual(bookingDates(venue, now), { first: '2027-01-05', last: '2027-01-19' })
})

test('tells free, taken and unsuitable places apart', () => {
  const [table, , desk] = venue.spots
  assert.ok(table && desk)
  const wish: Wish = { zoneId: 1, date: '2027-01-07', start: 720, minutes: 120, guests: 2 }
  const period = wishPeriod(wish, timeZone)
  const taken = (from: string, to: string) => [{ spot_id: 1, starts_at: `2027-01-07T${from}:00+00:00`, ends_at: `2027-01-07T${to}:00+00:00` }]

  assert.equal(describeSpot(table, wish, period, []).state, 'free')
  assert.equal(describeSpot(table, wish, period, taken('09:30', '11:00')).state, 'free')
  assert.equal(describeSpot(table, wish, period, taken('13:00', '15:00')).state, 'free')
  assert.equal(describeSpot(table, wish, period, taken('12:30', '15:00')).state, 'taken')
  assert.equal(describeSpot(table, wish, period, taken('08:00', '20:00')).state, 'taken')
  assert.deepEqual(describeSpot(desk, wish, period, []), { state: 'unsuitable', note: 'For 1' })
  assert.equal(describeSpot({ ...table, active: false }, wish, period, []).state, 'unsuitable')
  assert.equal(describeSpot(table, { ...wish, minutes: 60 }, period, []).note, 'Other length')
  assert.equal(describeSpot(table, { ...wish, start: null }, null, []).state, 'unsuitable')
})

test('filters keep only places that offer everything asked for', () => {
  const place: Spot = { ...spot(1, 1, 6, 90, 180), features: ['window', 'power'] }
  assert.equal(matchesFilters(place, []), true)
  assert.equal(matchesFilters(place, ['window', 'power', 'group']), true)
  assert.equal(matchesFilters(place, ['window', 'quiet']), false)
  assert.equal(matchesFilters({ ...place, seats: 4 }, ['group']), false)
  assert.deepEqual(readFilters('quiet,odd,window,quiet'), ['window', 'quiet'])
  assert.deepEqual(readFilters(undefined), [])
})

test('the smallest place that fits comes first', () => {
  const places = [
    spot(1, 1, 8, 90, 180), spot(2, 1, 4, 90, 180), { ...spot(3, 1, 4, 90, 180), features: ['window' as const] }, spot(4, 1, 2, 90, 180),
  ]
  assert.deepEqual(recommend(places).map(({ id }) => id), [4, 3, 2, 1])
})

test('says until when a place stays free', () => {
  const wish: Wish = { zoneId: 1, date: '2027-01-07', start: 720, minutes: 90, guests: 2 }
  const period = wishPeriod(wish, timeZone)
  assert.ok(period)
  const taken = [
    { spot_id: 1, starts_at: '2027-01-07T08:00:00+00:00', ends_at: '2027-01-07T09:00:00+00:00' },
    { spot_id: 1, starts_at: '2027-01-07T17:00:00+00:00', ends_at: '2027-01-07T18:00:00+00:00' },
    { spot_id: 1, starts_at: '2027-01-07T15:30:00+00:00', ends_at: '2027-01-07T16:00:00+00:00' },
  ]
  assert.equal(freeUntil(1, period, taken, timeZone), 16 * 60 + 30)
  assert.equal(freeUntil(2, period, taken, timeZone), null)
})
