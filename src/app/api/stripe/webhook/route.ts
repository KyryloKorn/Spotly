import { readBody } from '@/lib/read-body'
import { handleWebhook } from '@/lib/stripe-messages'
import { paymentDeps } from '@/lib/supabase/server'

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) {
    console.error('STRIPE_WEBHOOK_SECRET is missing, so messages from Stripe are refused')
    return new Response('Not configured', { status: 500 })
  }
  // Anyone can send something here, and the real messages are much smaller than this.
  const body = await readBody(request, 1024 * 1024)
  if (body === null) return new Response('Too large', { status: 413 })
  // The signature covers the exact text, so the body must not be parsed before the check.
  const { status, message } = await handleWebhook(paymentDeps(), secret, body, request.headers.get('stripe-signature'))
  return new Response(message, { status })
}
