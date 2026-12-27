import { createHash, timingSafeEqual } from 'node:crypto'
import { checkWithStripe } from '@/lib/stripe-check'
import { paymentDeps } from '@/lib/supabase/server'

const hash = (text: string) => createHash('sha256').update(text).digest()

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const given = request.headers.get('authorization') ?? ''
  if (!secret || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) {
    return new Response('Not allowed', { status: 401 })
  }
  const result = await checkWithStripe(paymentDeps(), null)
  return Response.json(result, { status: result.ok ? 200 : 500 })
}
