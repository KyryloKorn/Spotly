import type { SupabaseClient } from '@supabase/supabase-js'
import { parsePeriod } from './booking.ts'
import type { Database } from './database.types.ts'

const columns = `id, code, user_id, spot_id, period, guests, status, amount_cents, currency, hold_expires_at, cancel_hours,
  spots (name, type, zones (name)), payments (amount_cents, returned_by_hand_cents, refunds (status, reason, amount_cents, settled_at))` as const

type Client = SupabaseClient<Database>

/** A booking has at most one payment, and a payment at most one refund. */
export function toPayment<Payment extends { refunds: unknown }>([payment]: Payment[]) {
  if (!payment) return null
  const { refunds, ...rest } = payment
  return { ...rest, refund: refunds as Payment['refunds'] }
}

export function toBooking<Payment extends { refunds: unknown }, Row extends { period: unknown }>(
  { payments, period, ...rest }: Row & { payments: Payment[] },
) {
  return { ...rest, ...parsePeriod(period), payment: toPayment(payments) }
}

export async function loadBooking(db: Client, code: string) {
  const { data } = await db.from('bookings').select(columns).eq('code', code).maybeSingle().throwOnError()
  return data && toBooking(data)
}

/** The newest bookings of one person. Attempts that were never paid are left out. */
export async function loadBookings(db: Client, userId: string) {
  const { data } = await db.from('bookings').select(columns)
    .eq('user_id', userId).order('period', { ascending: false }).limit(200).throwOnError()
  const now = Date.now()
  return data.map(toBooking).filter((booking) => (
    booking.status === 'confirmed' || booking.payment !== null
    || (booking.status === 'held' && Date.parse(booking.hold_expires_at) > now)
  ))
}
