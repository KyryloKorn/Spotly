'use server'

import { z } from 'zod'
import { getViewer, secretClient } from '@/lib/supabase/server'

export type Result = { ok: true } | { ok: false; code: string }

const holdRequest = z.object({
  spotId: z.int().positive(),
  start: z.iso.datetime(),
  minutes: z.int().positive().max(1440),
  guests: z.int().positive().max(100),
})

export async function holdPlace(input: z.input<typeof holdRequest>): Promise<Result> {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, code: 'signed_out' }
  const request = holdRequest.safeParse(input)
  if (!request.success) return { ok: false, code: 'bad_request' }

  const { spotId, start, minutes, guests } = request.data
  const { error } = await secretClient().rpc('create_hold', {
    p_user_id: viewer.id, p_spot_id: spotId, p_start: start, p_minutes: minutes, p_guests: guests,
  })
  if (!error) return { ok: true }
  if (error.code !== 'P0001') console.error('create_hold failed', error)
  return { ok: false, code: error.code === 'P0001' ? error.message : 'failed' }
}

export async function releasePlace(bookingId: string): Promise<Result> {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, code: 'signed_out' }
  if (!z.uuid().safeParse(bookingId).success) return { ok: false, code: 'bad_request' }

  const { error } = await secretClient().rpc('release_hold', { p_user_id: viewer.id, p_booking_id: bookingId })
  if (error) {
    console.error('release_hold failed', error)
    return { ok: false, code: 'failed' }
  }
  return { ok: true }
}
