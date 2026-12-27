import type { SupabaseClient } from '@supabase/supabase-js'
import { parsePeriod } from './booking.ts'
import type { Database } from './database.types.ts'

const columns = `id, code, user_id, spot_id, period, guests, status, amount_cents, currency, hold_expires_at, cancel_hours,
  spots (name, type, zones (name)), payments (refunds (status, reason, settled_at))` as const

type Client = SupabaseClient<Database>

export function toBooking<Row extends { period: unknown; payments: { refunds: unknown }[] }>(row: Row) {
  const { payments, period, ...rest } = row
  type Refund = Row['payments'][number]['refunds']
  const payment = payments[0] ? { refund: payments[0].refunds as Refund } : null
  return { ...rest, ...parsePeriod(period), payment }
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
