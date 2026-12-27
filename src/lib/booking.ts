import { formatDate, formatTime, localTime } from './time.ts'

// The payment page closes this long before the place is released, so a payment made in the last
// second still arrives in time.
const reserveMs = 5 * 60_000

export function paymentDeadline(holdExpiresAt: string): Date {
  return new Date(Date.parse(holdExpiresAt) - reserveMs)
}

/** Reads a Postgres range such as ["2027-01-05 11:00:00+00","2027-01-05 12:00:00+00") */
export function parsePeriod(period: unknown): { startsAt: string; endsAt: string } {
  const [startsAt, endsAt] = String(period).slice(1, -1).split(',').map((text) => (
    new Date(text.replaceAll('"', '').replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString()
  ))
  if (!startsAt || !endsAt) throw new Error('A booking has no period')
  return { startsAt, endsAt }
}

export function describePeriod(period: { startsAt: string; endsAt: string }, timeZone: string) {
  const start = localTime(new Date(period.startsAt), timeZone)
  const end = localTime(new Date(period.endsAt), timeZone)
  return { date: formatDate(start.date), time: `${formatTime(start.minutes)}–${formatTime(end.minutes)}` }
}
