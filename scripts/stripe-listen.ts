import { execFileSync, spawn } from 'node:child_process'
import { requireTestKey } from '../src/lib/stripe.ts'
import { saveLocalEnv } from './env-file.ts'

// Passes messages from Stripe to the site on this computer. The signing secret goes straight
// into .env.local and is never shown.
const program = process.env.STRIPE_CLI || 'stripe'
const env = { ...process.env, STRIPE_API_KEY: requireTestKey(process.env.STRIPE_SECRET_KEY) }

const secret = execFileSync(program, ['listen', '--print-secret'], { env, encoding: 'utf8' }).trim()
if (!/^whsec_\w+$/.test(secret)) throw new Error('Stripe CLI did not return a signing secret')
saveLocalEnv({ STRIPE_WEBHOOK_SECRET: secret })

const events = [
  'checkout.session.completed', 'checkout.session.expired', 'refund.created', 'refund.updated', 'refund.failed',
  'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted',
  'customer.subscription.paused', 'customer.subscription.resumed', 'invoice.paid', 'invoice.payment_failed',
]
const listener = spawn(
  program,
  ['listen', '--events', events.join(','), '--forward-to', 'localhost:3000/api/stripe/webhook'],
  { env, stdio: ['ignore', 'pipe', 'pipe'] },
)
for (const stream of [listener.stdout, listener.stderr]) {
  stream.on('data', (data) => process.stdout.write(String(data).replaceAll(secret, 'whsec_…')))
}
listener.on('exit', (code) => process.exit(code ?? 1))
