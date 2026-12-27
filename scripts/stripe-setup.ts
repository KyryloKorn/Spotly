import { stripeClient } from '../src/lib/stripe.ts'
import { saveLocalEnv } from './env-file.ts'

// Creates the membership price and the settings of the customer portal in the Stripe sandbox and
// saves their numbers in .env.local. Running it again finds the existing ones.
const stripe = stripeClient()
const lookupKey = 'spotly_membership_monthly'

const { data: [knownPrice] } = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 })
const price = knownPrice ?? await stripe.prices.create({
  lookup_key: lookupKey,
  currency: 'eur',
  unit_amount: 2900,
  recurring: { interval: 'month' },
  product_data: { name: 'Spotly membership' },
})

const { data: configurations } = await stripe.billingPortal.configurations.list({ active: true, limit: 100 })
const settings = {
  business_profile: { headline: 'Manage your Spotly membership' },
  features: {
    browser_binding: { enabled: true },
    customer_update: { enabled: false },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: 'at_period_end' as const },
    subscription_update: { enabled: false },
  },
}
const knownPortal = configurations.find((item) => item.metadata?.app === 'spotly')
const portal = knownPortal
  ? await stripe.billingPortal.configurations.update(knownPortal.id, settings)
  : await stripe.billingPortal.configurations.create({ ...settings, metadata: { app: 'spotly' } })

saveLocalEnv({ STRIPE_MEMBERSHIP_PRICE_ID: price.id, STRIPE_PORTAL_CONFIG_ID: portal.id })
console.log(`Price: ${(price.unit_amount ?? 0) / 100} ${price.currency} per month (${knownPrice ? 'found' : 'created'})`)
console.log(`Customer portal: ${knownPortal ? 'found' : 'created'}`)
