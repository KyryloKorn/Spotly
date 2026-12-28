import { z } from 'zod'
import type { Json } from './database.types.ts'
import { formatMoney } from './messages.ts'
import { formatDate } from './time.ts'
import { featureNames, features } from './venue.ts'

type Entry = { action: string; entity_id: string | null; details: Json }

const details = z.object({
  refund: z.boolean().optional(),
  to: z.string().nullish(),
  role: z.string().optional(),
  name: z.string().optional(),
  reason: z.string().optional(),
  amount_cents: z.number().optional(),
  differenceCount: z.number().optional(),
  changes: z.record(z.string(), z.tuple([z.unknown(), z.unknown()])).optional(),
}).catch({})

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const fields: Record<string, [label: string, show: (value: unknown, currency: string) => string]> = {
  name: ['Name', String],
  seats: ['Seats', String],
  price_cents: ['Price', (value, currency) => formatMoney(Number(value), currency)],
  active: ['Can be booked', (value) => (value ? 'yes' : 'no')],
  features: ['Features', (value) => (
    features.filter((feature) => Array.isArray(value) && value.includes(feature)).map((feature) => featureNames[feature]).join(', ') || 'none'
  )],
  booking_window_days: ['Booking ahead', (value) => `${value} days`],
  member_window_days: ['Booking ahead for members', (value) => `${value} days`],
  member_discount_percent: ['Member discount', (value) => `${value}%`],
  cancel_hours: ['Free cancellation', (value) => `${value} hours before`],
}

function describeChange(name: string, before: unknown, after: unknown, currency: string): string {
  const day = days[Number(name) - 1]
  if (day) return `${day}: ${before ?? 'closed'} → ${after ?? 'closed'}`
  const [label, show] = fields[name] ?? [name, String]
  return `${label}: ${show(before, currency)} → ${show(after, currency)}`
}

/** The words for one line of the activity log. Bookings are linked next to them by the page. */
export function describeActivity(entry: Entry, currency: string): { title: string; lines: string[] } {
  const facts = details.parse(entry.details)
  const lines = Object.entries(facts.changes ?? {}).map(([name, [before, after]]) => describeChange(name, before, after, currency))

  switch (entry.action) {
    case 'booking_cancelled':
      return { title: facts.refund ? 'Booking cancelled with a refund' : 'Booking cancelled without a refund', lines }
    case 'attendance_changed':
      return {
        title: facts.to === 'arrived' ? 'Marked as arrived' : facts.to === 'no_show' ? 'Marked as no-show' : 'Arrival mark removed',
        lines,
      }
    case 'refund_settled':
      return { title: `Returned ${formatMoney(facts.amount_cents ?? 0, currency)} outside Stripe`, lines }
    case 'returned_by_hand':
      return {
        title: facts.amount_cents
          ? `Returned by hand in Stripe: ${formatMoney(facts.amount_cents, currency)}`
          : 'A refund made by hand in Stripe did not go through',
        lines,
      }
    case 'spot_changed':
      return { title: `${facts.name ?? 'Place'} changed`, lines }
    case 'settings_changed':
      return { title: 'Booking rules changed', lines }
    case 'hours_changed':
      return { title: 'Opening hours changed', lines }
    case 'day_closed':
      return { title: `Closed on ${formatDate(entry.entity_id ?? '')}`, lines: facts.reason ? [facts.reason] : [] }
    case 'day_opened':
      return { title: `Open again on ${formatDate(entry.entity_id ?? '')}`, lines }
    case 'role_changed':
      return { title: `Role of an account changed to ${facts.role}`, lines }
    case 'stripe_checked': {
      const count = facts.differenceCount ?? 0
      return { title: 'Payments compared with Stripe', lines: [count === 0 ? 'Everything matches' : `Differences: ${count}`] }
    }
    default:
      return { title: entry.action.replaceAll('_', ' '), lines }
  }
}
