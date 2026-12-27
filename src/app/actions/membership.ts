'use server'

import { openPortal, startMembership } from '@/lib/membership'
import type { Checkout } from '@/lib/payments'
import { getViewer, paymentDeps, viewerEmail } from '@/lib/supabase/server'

export async function joinMembership(): Promise<Checkout> {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, code: 'signed_out' }
  if (viewer.role !== 'customer') return { ok: false, code: 'not_allowed' }
  const price = process.env.STRIPE_MEMBERSHIP_PRICE_ID
  if (!price) return { ok: false, code: 'payment_unavailable' }
  return startMembership(paymentDeps(), price, { id: viewer.id, email: await viewerEmail() })
}

export async function manageMembership(): Promise<Checkout> {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, code: 'signed_out' }
  return openPortal(paymentDeps(), process.env.STRIPE_PORTAL_CONFIG_ID, viewer.id)
}
