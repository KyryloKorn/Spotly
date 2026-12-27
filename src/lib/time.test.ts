import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, formatLength, formatTime, isDate, localTime, toMinutes, toMoment, weekday } from './time.ts'

const prague = 'Europe/Prague'

test('converts venue time to a moment in winter, summer and on days when clocks change', () => {
  const cases: [string, string, string][] = [
    ['2027-01-05', '12:00', '2027-01-05T11:00:00.000Z'],
    ['2027-07-05', '12:00', '2027-07-05T10:00:00.000Z'],
    ['2027-03-28', '01:30', '2027-03-28T00:30:00.000Z'],
    ['2027-03-28', '08:00', '2027-03-28T06:00:00.000Z'],
    ['2027-10-31', '01:00', '2027-10-30T23:00:00.000Z'],
    ['2027-10-31', '08:00', '2027-10-31T07:00:00.000Z'],
    ['2027-12-31', '23:30', '2027-12-31T22:30:00.000Z'],
  ]
  for (const [date, time, expected] of cases) {
    const moment = toMoment(date, toMinutes(time), prague)
    assert.equal(moment.toISOString(), expected)
    assert.deepEqual(localTime(moment, prague), { date, minutes: toMinutes(time) })
  }
})

test('shows midnight as the start of a day', () => {
  assert.deepEqual(localTime(new Date('2027-01-04T23:00:00Z'), prague), { date: '2027-01-05', minutes: 0 })
})

test('counts days over months, years and clock changes', () => {
  assert.equal(addDays('2026-12-28', 14), '2027-01-11')
  assert.equal(addDays('2027-03-27', 2), '2027-03-29')
  assert.equal(weekday('2027-01-03'), 7)
  assert.equal(weekday('2027-01-04'), 1)
})

test('recognises real dates only', () => {
  assert.ok(isDate('2028-02-29'))
  for (const value of ['2027-02-29', '2027-13-01', '27-1-1', 'today', '', undefined]) assert.ok(!isDate(value), String(value))
})

test('writes times and lengths', () => {
  assert.equal(formatTime(toMinutes('08:30:00')), '08:30')
  assert.equal(formatLength(60), '1 hour')
  assert.equal(formatLength(90), '1.5 hours')
})
