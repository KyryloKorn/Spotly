import type { Enums, Tables } from './database.types.ts'
import { addDays, isDate, localTime, toMinutes, toMoment, weekday } from './time.ts'

export type Spot = Tables<'spots'>
export type Zone = Tables<'zones'>
export type Settings = Tables<'settings'>
export type Taken = { spot_id: number; starts_at: string; ends_at: string }

/** A booking of the person who looks at the map. */
export type OwnBooking = { code: string; spot_id: number; startsAt: string; endsAt: string }

export type Venue = {
  settings: Settings
  zones: Zone[]
  spots: Spot[]
  hours: Tables<'opening_hours'>[]
  closedDays: string[]
  isMember: boolean
  /** How many days ahead this visitor may book. */
  windowDays: number
}

/** What the visitor is looking for. Start is null when no time is left on this date. */
export type Wish = { zoneId: number; date: string; start: number | null; minutes: number; guests: number }

export type SpotState = 'free' | 'taken' | 'unsuitable'

export function openingHours(venue: Venue, date: string): { opens: number; closes: number } | null {
  if (venue.closedDays.includes(date)) return null
  const hours = venue.hours.find((day) => day.weekday === weekday(date))
  return hours ? { opens: toMinutes(hours.opens), closes: toMinutes(hours.closes) } : null
}

export function startTimes(venue: Venue, date: string, minutes: number, now: Date): number[] {
  const hours = openingHours(venue, date)
  if (!hours) return []
  const { slot_minutes: slot, time_zone: timeZone } = venue.settings
  const today = localTime(now, timeZone)
  const times: number[] = []
  for (let time = Math.ceil(hours.opens / slot) * slot; time + minutes <= hours.closes; time += slot) {
    if (date > today.date || (date === today.date && time > today.minutes)) times.push(time)
  }
  return times
}

export function zoneLimits(venue: Venue, zoneId: number) {
  const spots = venue.spots.filter((spot) => spot.zone_id === zoneId)
  return {
    minMinutes: Math.min(...spots.map((spot) => spot.min_minutes)),
    maxMinutes: Math.max(...spots.map((spot) => spot.max_minutes)),
    maxGuests: Math.max(...spots.map((spot) => spot.seats)),
  }
}

export function lengthChoices(venue: Venue, zoneId: number): number[] {
  const { minMinutes, maxMinutes } = zoneLimits(venue, zoneId)
  const slot = venue.settings.slot_minutes
  const lengths: number[] = []
  for (let length = Math.ceil(minMinutes / slot) * slot; length <= maxMinutes; length += slot) lengths.push(length)
  return lengths
}

function closest(choices: number[], wanted: number): number | null {
  return choices.reduce<number | null>(
    (best, choice) => (best === null || Math.abs(choice - wanted) < Math.abs(best - wanted) ? choice : best),
    null,
  )
}

export function bookingDates(venue: Venue, now: Date): { first: string; last: string } {
  const first = localTime(now, venue.settings.time_zone).date
  return { first, last: addDays(first, venue.windowDays) }
}

// Turns any request, for example from an old link, into the closest one that can be booked.
// Without a date it looks for the next day that still has free starting times.
export function fitWish(wanted: Partial<Wish>, venue: Venue, now: Date): Wish {
  const zone = venue.zones.find(({ id }) => id === wanted.zoneId) ?? venue.zones[0]
  if (!zone) throw new Error('The venue has no zones')
  const limits = zoneLimits(venue, zone.id)
  const minutes = closest(lengthChoices(venue, zone.id), wanted.minutes ?? limits.minMinutes) ?? limits.minMinutes
  const guests = Math.min(Math.max(Math.trunc(wanted.guests || 1), 1), limits.maxGuests)

  const { first, last } = bookingDates(venue, now)
  let date = first
  if (isDate(wanted.date)) {
    date = wanted.date < first ? first : wanted.date > last ? last : wanted.date
  } else {
    while (date < last && startTimes(venue, date, minutes, now).length === 0) date = addDays(date, 1)
  }

  const times = startTimes(venue, date, minutes, now)
  const start = wanted.start == null ? (times[0] ?? null) : closest(times, wanted.start)
  return { zoneId: zone.id, date, start, minutes, guests }
}

export function wishPeriod(wish: Wish, timeZone: string): { start: Date; end: Date } | null {
  if (wish.start === null) return null
  const start = toMoment(wish.date, wish.start, timeZone)
  return { start, end: new Date(start.getTime() + wish.minutes * 60_000) }
}

export function describeSpot(
  spot: Spot, wish: Wish, period: { start: Date; end: Date } | null, taken: Taken[],
): { state: SpotState; note: string } {
  if (!spot.active) return { state: 'unsuitable', note: 'Not available' }
  if (!period) return { state: 'unsuitable', note: 'No times left' }
  const overlaps = taken.some((time) => time.spot_id === spot.id
    && Date.parse(time.starts_at) < period.end.getTime() && Date.parse(time.ends_at) > period.start.getTime())
  if (overlaps) return { state: 'taken', note: 'Taken' }
  if (wish.guests > spot.seats) return { state: 'unsuitable', note: spot.seats === 1 ? 'For 1' : `Up to ${spot.seats}` }
  if (wish.minutes < spot.min_minutes || wish.minutes > spot.max_minutes) {
    return { state: 'unsuitable', note: 'Other length' }
  }
  return { state: 'free', note: 'Free' }
}

export const filters = ['window', 'power', 'quiet', 'group'] as const
export type Filter = (typeof filters)[number]

export const features = ['window', 'power', 'quiet'] as const satisfies Enums<'spot_feature'>[]

export const featureNames: Record<Enums<'spot_feature'>, string> = {
  window: 'Window', power: 'Power', quiet: 'Quiet',
}

/** Reads the filters from an address such as ?with=window,quiet */
export function readFilters(text: string | undefined): Filter[] {
  const wanted = text?.split(',') ?? []
  return filters.filter((filter) => wanted.includes(filter))
}

export function matchesFilters(spot: Spot, wanted: Filter[]): boolean {
  return wanted.every((filter) => (filter === 'group' ? spot.seats >= 6 : spot.features.includes(filter)))
}

/** The smallest place comes first, so large tables stay free for groups. */
export function recommend(spots: Spot[]): Spot[] {
  return spots.toSorted((a, b) => a.seats - b.seats || b.features.length - a.features.length || a.id - b.id)
}

/** When the next booking after this period starts, in minutes after midnight. Null when there is none. */
export function freeUntil(spotId: number, period: { end: Date }, taken: Taken[], timeZone: string): number | null {
  const next = taken.filter((time) => time.spot_id === spotId && Date.parse(time.starts_at) >= period.end.getTime())
    .toSorted((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0]
  return next ? localTime(new Date(next.starts_at), timeZone).minutes : null
}
