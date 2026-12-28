import assert from 'node:assert/strict'
import { execFileSync, execSync } from 'node:child_process'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../src/lib/database.types.ts'

export type Client = SupabaseClient<Database>

// The second local Supabase from scripts/test-db.ts, never the one with real test accounts.
const status = JSON.parse(
  execSync('npx --no-install supabase status -o json --workdir .test-stack', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
) as Record<string, string>

const url = status.API_URL ?? ''
const publishableKey = status.PUBLISHABLE_KEY ?? ''
const secretKey = status.SECRET_KEY ?? ''
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost):55321$/, 'These tests delete data. Start them with npm run test:db')

function connect(key: string): Client {
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export const newVisitor = () => connect(publishableKey)
export const visitor = newVisitor()
export const server = connect(secretKey)

/** Runs SQL as the database owner and returns the rows as text. */
export function sql(query: string): string {
  return execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_spotly-test', 'psql', '-U', 'postgres', '-d', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1'],
    { input: query, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim()
}

export function clearData(): void {
  sql(`
    truncate public.refunds, public.payments, public.memberships, public.bookings, public.closed_days,
      public.activity_log, public.stripe_events, private.rate_limits;
    delete from auth.users where email like '%@test.example';
    update public.spots set active = true;
  `)
}

const password = 'only-for-local-tests'
let people = 0

export async function createPerson(role: 'customer' | 'viewer' | 'admin' = 'customer') {
  people += 1
  const email = `person-${process.pid}-${people}@test.example`
  const { data, error } = await server.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: `Person ${people}`, role: 'admin' },
  })
  if (error) throw error
  if (role !== 'customer') sql(`update public.profiles set role = '${role}' where id = '${data.user.id}'`)
  return { id: data.user.id, email }
}

export async function signIn(email: string): Promise<Client> {
  const client = connect(publishableKey)
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

/** Adds many customers at once. They have no password, so they cannot sign in. */
export function createCrowd(count: number): string[] {
  return sql(`
    insert into auth.users (id, email)
    select gen_random_uuid(), 'crowd-' || gen_random_uuid() || '@test.example' from generate_series(1, ${count})
    returning id
  `).split('\n')
}

const pragueClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Prague', dateStyle: 'short', timeStyle: 'medium',
})

/** A moment in Prague time, some days from today. */
export function prague(days: number, time: string): string {
  const day = new Date(`${pragueClock.format(new Date()).slice(0, 10)}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  const wanted = `${day.toISOString().slice(0, 10)} ${time.length === 5 ? `${time}:00` : time}`
  for (const offset of ['+01:00', '+02:00']) {
    const moment = new Date(wanted.replace(' ', 'T') + offset)
    if (pragueClock.format(moment) === wanted) return moment.toISOString()
  }
  throw new Error(`${wanted} does not exist in Prague`)
}

const spots = new Map(
  sql('select name, id from public.spots').split('\n').map((row) => row.split('|') as [string, string]),
)

export function spotId(name: string): number {
  const id = spots.get(name)
  assert.ok(id, `No place called ${name}`)
  return Number(id)
}

export type Request = { spot: number; start: string; minutes: number; guests: number }

export function hold(userId: string, request: Request) {
  return server.rpc('create_hold', {
    p_user_id: userId,
    p_spot_id: request.spot,
    p_start: request.start,
    p_minutes: request.minutes,
    p_guests: request.guests,
  })
}

export function quote(client: Client, request: Request) {
  return client.rpc('quote_booking', {
    p_spot_id: request.spot,
    p_start: request.start,
    p_minutes: request.minutes,
    p_guests: request.guests,
  })
}
