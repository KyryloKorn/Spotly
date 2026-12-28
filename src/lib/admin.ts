import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { parsePeriod } from './booking.ts'
import type { Database } from './database.types.ts'
import { toPayment } from './my-bookings.ts'
import { readStripeCheck } from './stripe-check.ts'
import { addDays, isDate, lastDayOfMonth, toMoment } from './time.ts'

// What the admin pages read. The client belongs to the person who looks, so the access rules apply.
type Client = SupabaseClient<Database>
type Params = Record<string, string | string[] | undefined>

export const pageSize = 25

/** Only administrators may read names. Others see a short number, so people can still be told apart. */
export function named<Profile extends { name: string }>(profile: Profile | null, id: string | null) {
  return profile ?? (id ? { name: `User ${id.slice(0, 4).toUpperCase()}` } : null)
}

const text = z.string().trim().max(80).catch('')
const page = z.coerce.number().int().min(1).max(10_000).catch(1)

export const bookingStates = ['all', 'booked', 'waiting', 'arrived', 'no_show', 'cancelled', 'unpaid'] as const
const bookingFilter = z.object({
  q: text,
  when: z.enum(['upcoming', 'today', 'past', 'any']).catch('upcoming'),
  state: z.enum(bookingStates).catch('all'),
  page,
})
export type BookingFilter = z.infer<typeof bookingFilter>
export const readBookingFilter = (params: Params): BookingFilter => bookingFilter.parse(params)

const paymentFilter = z.object({
  q: text,
  kind: z.enum(['booking', 'membership', '']).catch(''),
  refund: z.enum(['yes', 'no', '']).catch(''),
  month: z.string().refine((month) => isDate(`${month}-01`)).catch(''),
  page,
})
export type PaymentFilter = z.infer<typeof paymentFilter>
export const readPaymentFilter = (params: Params): PaymentFilter => paymentFilter.parse(params)

export const readPage = (params: Params): number => page.parse(params.page)

/** The address of the same list with something changed. */
export function filterLink(path: string, filter: Record<string, string | number>): string {
  const query = new URLSearchParams(
    Object.entries(filter).filter(([name, value]) => value !== '' && !(name === 'page' && value === 1))
      .map(([name, value]) => [name, String(value)]),
  )
  return query.size > 0 ? `${path}?${query}` : path
}

const range = (number: number): [number, number] => [(number - 1) * pageSize, number * pageSize - 1]

const bookingColumns = `id, code, user_id, period, guests, status, attendance, amount_cents, currency, hold_expires_at,
  profiles!bookings_user_id_fkey (name), spots (name, zones (name)),
  payments (amount_cents, returned_by_hand_cents, refunds (status, reason, amount_cents, settled_at))` as const

export async function findBookings(db: Client, filter: BookingFilter, today: string, timeZone: string, size = pageSize) {
  let query = db.rpc('search_bookings', { p_search: filter.q, p_state: filter.state }, { count: 'exact' })
    .select(bookingColumns)
  const now = new Date().toISOString()
  if (filter.when === 'upcoming') query = query.overlaps('period', `[${now},)`)
  if (filter.when === 'past') query = query.rangeLt('period', `[${now},)`)
  if (filter.when === 'today') {
    const [start, end] = [today, addDays(today, 1)].map((date) => toMoment(date, 0, timeZone).toISOString())
    query = query.overlaps('period', `[${start},${end})`)
  }
  const ascending = filter.when === 'upcoming' || filter.when === 'today'
  const [from] = range(filter.page)
  const { data, count } = await query.order('period', { ascending }).order('id').range(from, from + size - 1).throwOnError()
  return {
    total: count ?? 0,
    bookings: data.map(({ period, payments, profiles, ...booking }) => ({
      ...booking, ...parsePeriod(period), payment: toPayment(payments), profiles: named(profiles, booking.user_id),
    })),
  }
}
export type AdminBooking = Awaited<ReturnType<typeof findBookings>>['bookings'][number]

export async function loadAdminBooking(db: Client, code: string) {
  const { data } = await db.from('bookings')
    .select(`id, code, user_id, period, guests, status, attendance, price_cents, discount_cents, amount_cents, currency,
      hold_expires_at, created_at, cancelled_at,
      profiles!bookings_user_id_fkey (name), spots (name, type, zones (name)),
      payments (id, amount_cents, returned_by_hand_cents, paid_at, stripe_payment_intent_id,
        refunds (id, status, reason, amount_cents, created_at, settled_at))`)
    .eq('code', code).maybeSingle().throwOnError()
  if (!data) return null
  const { period, payments, profiles, ...booking } = data
  return { ...booking, ...parsePeriod(period), payment: toPayment(payments), profiles: named(profiles, booking.user_id) }
}

export async function findPayments(db: Client, filter: PaymentFilter) {
  const args = {
    p_search: filter.q,
    p_kind: filter.kind || undefined,
    p_refunded: filter.refund ? filter.refund === 'yes' : undefined,
    p_from: filter.month ? `${filter.month}-01` : undefined,
    p_to: filter.month ? lastDayOfMonth(filter.month) : undefined,
  }
  const [{ data: payments }, { data: [totals] }] = await Promise.all([
    db.rpc('search_payments', args)
      .select(`id, user_id, kind, amount_cents, returned_by_hand_cents, currency, paid_at, is_demo, stripe_payment_intent_id,
        profiles (name), bookings (code, spots (name)), refunds (status, amount_cents, settled_at)`)
      .order('paid_at', { ascending: false }).order('id').range(...range(filter.page)).throwOnError(),
    db.rpc('payment_totals', args).throwOnError(),
  ])
  return {
    payments: payments.map((payment) => ({ ...payment, profiles: named(payment.profiles, payment.user_id) })),
    totals: totals ?? { payments: 0, paid_cents: 0, refunded_cents: 0 },
  }
}

const overview = z.object({
  today: z.string(),
  members: z.number(),
  months: z.array(z.object({ month: z.string(), bookings: z.number(), memberships: z.number(), refunded: z.number() })),
  days: z.array(z.object({
    day: z.string(), bookings: z.number(), guests: z.number(), bookedMinutes: z.number(), openMinutes: z.number(),
  })),
})
export type Overview = z.infer<typeof overview>

export async function loadOverview(db: Client): Promise<Overview> {
  return overview.parse((await db.rpc('get_overview').throwOnError()).data)
}

/** The booked part of the opening hours of all places. Null when the venue is closed. */
export function occupancy({ bookedMinutes, openMinutes }: Overview['days'][number]): number | null {
  return openMinutes === 0 ? null : Math.min(bookedMinutes / openMinutes, 1)
}

type ProblemRow = Database['public']['Functions']['get_problems']['Returns'][number]
/** Which fields are filled depends on the kind. */
export type Problem = { [Field in keyof ProblemRow]: ProblemRow[Field] | null }

export async function loadProblems(db: Client): Promise<Problem[]> {
  return (await db.rpc('get_problems').limit(100).throwOnError()).data
}

const activityColumns = 'id, actor_id, action, entity, entity_id, details, created_at, profiles (name)' as const

export async function loadActivity(db: Client, number: number) {
  const { data, count } = await db.from('activity_log').select(activityColumns, { count: 'exact' })
    .order('id', { ascending: false }).range(...range(number)).throwOnError()
  const ids = data.filter(({ entity }) => entity === 'booking').map((entry) => entry.entity_id ?? '')
  const { data: bookings } = await db.from('bookings').select('id, code').in('id', ids).throwOnError()
  const codes = new Map(bookings.map(({ id, code }) => [id, code]))
  return {
    total: count ?? 0,
    entries: data.map((entry) => ({
      ...entry, profiles: named(entry.profiles, entry.actor_id), bookingCode: codes.get(entry.entity_id ?? '') ?? null,
    })),
  }
}

export async function loadBookingHistory(db: Client, bookingId: string) {
  const { data } = await db.from('activity_log').select(activityColumns)
    .eq('entity', 'booking').eq('entity_id', bookingId).order('id').limit(100).throwOnError()
  return data.map((entry) => ({ ...entry, profiles: named(entry.profiles, entry.actor_id) }))
}

export async function loadLastCheck(db: Client) {
  const { data } = await db.from('activity_log').select('actor_id, created_at, details, profiles (name)')
    .eq('action', 'stripe_checked').order('id', { ascending: false }).limit(1).maybeSingle().throwOnError()
  const result = readStripeCheck(data?.details)
  return data && result ? { at: data.created_at, by: named(data.profiles, data.actor_id)?.name ?? null, result } : null
}
