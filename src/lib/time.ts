// Dates are written as 2027-01-05 and times as minutes after midnight, both in the time zone of the venue.

const clocks = new Map<string, Intl.DateTimeFormat>()

function clock(timeZone: string): Intl.DateTimeFormat {
  let found = clocks.get(timeZone)
  if (!found) {
    found = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short' })
    clocks.set(timeZone, found)
  }
  return found
}

export function localTime(moment: Date, timeZone: string): { date: string; minutes: number } {
  const text = clock(timeZone).format(moment)
  return { date: text.slice(0, 10), minutes: toMinutes(text.slice(11, 16)) }
}

/** The moment when the clock of the venue shows this date and time. */
export function toMoment(date: string, minutes: number, timeZone: string): Date {
  const asUtc = Date.parse(`${date}T00:00:00Z`) + minutes * 60_000
  // The offset is taken twice, because the first guess can fall on the other side of a clock change.
  let moment = asUtc
  for (let round = 0; round < 2; round += 1) {
    const shown = localTime(new Date(moment), timeZone)
    moment -= Date.parse(`${shown.date}T00:00:00Z`) + shown.minutes * 60_000 - asUtc
  }
  return new Date(moment)
}

export function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value)
}

export function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

/** Monday is 1, Sunday is 7. */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7
}

/** Reads 08:00 and 08:00:00. */
export function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export function formatTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export function formatLength(minutes: number): string {
  return minutes === 60 ? '1 hour' : `${minutes / 60} hours`
}

export function formatDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
  })
}

/** Turns 2027-01 into Jan 2027. */
export function formatMonth(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', year: 'numeric' })
}

export function lastDayOfMonth(month: string): string {
  const [year = 0, number = 0] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10)
}

export function formatMoment(moment: string, timeZone: string): string {
  return new Date(moment).toLocaleString('en-GB', { timeZone, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
