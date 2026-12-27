'use server'

import { z } from 'zod'
import { toCents } from '@/lib/messages'
import { cancelAsAdmin, toResult, type Result } from '@/lib/payments'
import { checkWithStripe } from '@/lib/stripe-check'
import { getViewer, paymentDeps, secretClient } from '@/lib/supabase/server'
import { isDate } from '@/lib/time'
import { features } from '@/lib/venue'

// The database checks the role again, so this is only the first of two locks.
async function asAdmin(change: (adminId: string) => Promise<Result>): Promise<Result> {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, code: 'signed_out' }
  if (viewer.role !== 'admin') return { ok: false, code: 'admins_only' }
  return change(viewer.id)
}

const refused: Result = { ok: false, code: 'bad_request' }
const uuid = z.uuid()
const written = z.string().trim().min(1)
const number = z.string().trim().regex(/^\d{1,5}$/).transform(Number)

export async function cancelWithRefund(bookingId: string): Promise<Result> {
  return asAdmin(async (id) => (
    uuid.safeParse(bookingId).success ? cancelAsAdmin(paymentDeps(), id, bookingId) : refused
  ))
}

export async function markAttendance(bookingId: string, attendance: 'arrived' | 'no_show' | null): Promise<Result> {
  return asAdmin(async (id) => {
    const input = z.tuple([uuid, z.enum(['arrived', 'no_show']).nullable()]).safeParse([bookingId, attendance])
    if (!input.success) return refused
    return toResult(await secretClient().rpc('set_attendance', {
      p_admin_id: id, p_booking_id: bookingId, p_attendance: attendance as 'arrived',
    }))
  })
}

export async function settleRefund(refundId: string): Promise<Result> {
  return asAdmin(async (id) => (
    uuid.safeParse(refundId).success
      ? toResult(await secretClient().rpc('settle_refund', { p_admin_id: id, p_refund_id: refundId }))
      : refused
  ))
}

export async function compareNow(): Promise<Result> {
  return asAdmin((id) => checkWithStripe(paymentDeps(), id))
}

const spotForm = z.object({
  name: written.max(30), seats: number, price: z.string().transform(toCents).pipe(z.int()), features: z.array(z.enum(features)),
})

export async function saveSpot(spotId: number, form: FormData): Promise<Result> {
  return asAdmin(async (id) => {
    const input = spotForm.safeParse({ ...Object.fromEntries(form), features: form.getAll('features') })
    if (!input.success || !Number.isInteger(spotId)) return refused
    return toResult(await secretClient().rpc('update_spot', {
      p_admin_id: id, p_spot_id: spotId, p_name: input.data.name, p_seats: input.data.seats,
      p_price_cents: input.data.price, p_active: form.has('active'), p_features: input.data.features,
    }))
  })
}

const rulesForm = z.object({ window: number, memberWindow: number, discount: number, cancelHours: number })

export async function saveRules(form: FormData): Promise<Result> {
  return asAdmin(async (id) => {
    const input = rulesForm.safeParse(Object.fromEntries(form))
    if (!input.success) return refused
    return toResult(await secretClient().rpc('update_settings', {
      p_admin_id: id, p_booking_window_days: input.data.window, p_member_window_days: input.data.memberWindow,
      p_member_discount_percent: input.data.discount, p_cancel_hours: input.data.cancelHours,
    }))
  })
}

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export async function saveHours(form: FormData): Promise<Result> {
  return asAdmin(async (id) => {
    const open = [1, 2, 3, 4, 5, 6, 7].filter((weekday) => form.has(`open-${weekday}`))
    const hours = z.array(z.object({ weekday: z.number(), opens: clock, closes: clock })).safeParse(
      open.map((weekday) => ({ weekday, opens: form.get(`opens-${weekday}`), closes: form.get(`closes-${weekday}`) })),
    )
    if (!hours.success) return refused
    return toResult(await secretClient().rpc('update_opening_hours', { p_admin_id: id, p_hours: hours.data }))
  })
}

async function setClosed(day: unknown, closed: boolean, reason: string): Promise<Result> {
  return asAdmin(async (id) => {
    if (!isDate(day) || reason.length > 200) return refused
    return toResult(await secretClient().rpc('set_closed_day', { p_admin_id: id, p_day: day, p_closed: closed, p_reason: reason }))
  })
}

export async function closeDay(form: FormData): Promise<Result> {
  const reason = form.get('reason')
  return setClosed(form.get('day'), true, typeof reason === 'string' ? reason : '')
}

export async function openDay(day: string): Promise<Result> {
  return setClosed(day, false, '')
}
