import { requireTestKey } from './lib/stripe'

// Runs once when the server starts and stops it when the key belongs to real money.
export function register() {
  if (process.env.STRIPE_SECRET_KEY) requireTestKey(process.env.STRIPE_SECRET_KEY)
}
