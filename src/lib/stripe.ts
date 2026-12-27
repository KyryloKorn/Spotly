import Stripe from 'stripe'

/** Spotly is a demo, so real money must be impossible. */
export function requireTestKey(key: string | undefined): string {
  if (!key || !/^(sk|rk)_test_/.test(key)) {
    throw new Error('STRIPE_SECRET_KEY must be a Stripe test key that starts with sk_test_')
  }
  return key
}

let client: Stripe | undefined

export function stripeClient(): Stripe {
  client ??= new Stripe(requireTestKey(process.env.STRIPE_SECRET_KEY), { timeout: 15_000, maxNetworkRetries: 2 })
  return client
}
