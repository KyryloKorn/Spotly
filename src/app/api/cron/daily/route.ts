import { createHash, timingSafeEqual } from 'node:crypto'
import { checkPayments } from '@/lib/stripe-messages'
import { paymentDeps } from '@/lib/supabase/server'

const hash = (text: string) => createHash('sha256').update(text).digest()

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const given = request.headers.get('authorization') ?? ''
  if (!secret || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) {
    return new Response('Not allowed', { status: 401 })
  }
  const result = await checkPayments(paymentDeps())
  return Response.json(result, { status: result.problems > 0 ? 500 : 200 })
}
