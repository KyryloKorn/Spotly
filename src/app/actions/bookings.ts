'use server'

import { z } from 'zod'
import { cancelBooking, cancelCheckout, continueCheckout, startCheckout, type Checkout, type Result } from '@/lib/payments'
import { getViewer, paymentDeps, viewerEmail, withinLimit } from '@/lib/supabase/server'

const placeRequest = z.object({
  spotId: z.int().positive(),
  start: z.iso.datetime(),
  minutes: z.int().positive().max(1440),
  guests: z.int().positive().max(100),
})
const bookingId = z.uuid()

export async function payForPlace(input: z.input<typeof placeRequest>): Promise<Checkout> {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, code: 'signed_out' }
  const request = placeRequest.safeParse(input)
  if (!request.success) return { ok: false, code: 'bad_request' }
  if (!await withinLimit('book', viewer.id)) return { ok: false, code: 'too_many_attempts' }
  return startCheckout(paymentDeps(), { id: viewer.id, email: await viewerEmail() }, request.data)
}

export async function continuePayment(id: string): Promise<Checkout> {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, code: 'signed_out' }
  if (!bookingId.safeParse(id).success) return { ok: false, code: 'bad_request' }
  if (!await withinLimit('stripe', viewer.id)) return { ok: false, code: 'too_many_attempts' }
  return continueCheckout(paymentDeps(), { id: viewer.id, email: await viewerEmail() }, id)
}

export async function cancelPayment(id: string): Promise<Result> {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, code: 'signed_out' }
  if (!bookingId.safeParse(id).success) return { ok: false, code: 'bad_request' }
  if (!await withinLimit('stripe', viewer.id)) return { ok: false, code: 'too_many_attempts' }
  return cancelCheckout(paymentDeps(), viewer.id, id)
}

export async function cancelPaidBooking(id: string, expectRefund: boolean): Promise<Result> {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, code: 'signed_out' }
  if (!bookingId.safeParse(id).success || typeof expectRefund !== 'boolean') return { ok: false, code: 'bad_request' }
  if (!await withinLimit('stripe', viewer.id)) return { ok: false, code: 'too_many_attempts' }
  return cancelBooking(paymentDeps(), viewer.id, id, expectRefund)
}
