import { handleWebhook } from '@/lib/stripe-messages'
import { paymentDeps } from '@/lib/supabase/server'

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) {
    console.error('STRIPE_WEBHOOK_SECRET is missing, so messages from Stripe are refused')
    return new Response('Not configured', { status: 500 })
  }
  // The signature covers the exact text, so the body must not be parsed before the check.
  const { status, message } = await handleWebhook(
    paymentDeps(), secret, await request.text(), request.headers.get('stripe-signature'),
  )
  return new Response(message, { status })
}
