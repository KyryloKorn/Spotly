import assert from 'node:assert/strict'
import { startCheckout, type Deps } from '../../src/lib/payments.ts'
import { handleWebhook } from '../../src/lib/stripe-messages.ts'
import { startFakeStripe } from './fake-stripe.ts'
import { clearData, createCrowd, prague, server, spotId, sql } from './local.ts'

export const secret = 'whsec_only_for_tests'
export const place = { spotId: spotId('Desk 1'), start: prague(3, '12:00'), minutes: 120, guests: 1 }
export const fake = await startFakeStripe()
export const deps: Deps = { stripe: fake.stripe, db: server, siteUrl: 'http://spotly.test' }
let events = 0

/** Empties the test database and returns two new customers. */
export function startOver(): [string, string] {
  clearData()
  sql(`delete from auth.users where email like 'crowd-%'`)
  fake.reset()
  const [first = '', second = ''] = createCrowd(2)
  return [first, second]
}

export function message(type: string, object: unknown, extra: object = {}): string {
  events += 1
  return JSON.stringify({
    id: `evt_${process.pid}_${events}`, object: 'event', type, livemode: false, data: { object }, ...extra,
  })
}

export function deliver(body: string, sign: { secret?: string; timestamp?: number } = {}) {
  const signature = fake.stripe.webhooks.generateTestHeaderString({ payload: body, secret, ...sign })
  return handleWebhook(deps, secret, body, signature)
}

export async function open(userId: string, request = place) {
  const result = await startCheckout(deps, { id: userId }, request)
  assert.ok(result.ok, JSON.stringify(result))
  const [id = '', status, session = ''] = sql(
    `select id, status, checkout_session_id from public.bookings where user_id = '${userId}' order by created_at desc limit 1`,
  ).split('|')
  assert.equal(status, 'held')
  return { id, session, url: result.url }
}

export async function openAndPay(userId: string, request = place) {
  const booking = await open(userId, request)
  await deliver(message('checkout.session.completed', fake.pay(booking.session)))
  assert.equal(statusOf(booking.id), 'confirmed')
  return booking
}

export const statusOf = (id: string) => sql(`select status from public.bookings where id = '${id}'`)
export const count = (table: string) => Number(sql(`select count(*) from public.${table}`))
export const runOut = (id: string) => sql(`
  update public.bookings set hold_expires_at = now() - interval '1 second' where id = '${id}';
  select public.expire_holds();
`)
