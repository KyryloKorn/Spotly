import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies, headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import type { Database } from '../database.types'
import { publicEnv } from '../env'
import type { Deps } from '../payments'
import { addressOf, mayTry, type limits } from '../rate-limit'
import { stripeClient } from '../stripe'
import { cookieOptions } from './cookies'

/** Acts as the person who opened the page, so the access rules of the database apply. */
export async function userClient() {
  const store = await cookies()
  return createServerClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseKey, {
    cookieOptions: cookieOptions(),
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options)
        } catch {
          // Pages cannot set cookies while they render. The proxy has already refreshed the session.
        }
      },
    },
  })
}

/** Uses the secret key and may call the functions that change bookings. */
export function secretClient() {
  const key = process.env.SUPABASE_SECRET_KEY
  if (!key) throw new Error('SUPABASE_SECRET_KEY is missing')
  return createClient<Database>(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function paymentDeps(): Deps {
  const siteUrl = process.env.SITE_URL
  if (!siteUrl) throw new Error('SITE_URL is missing')
  return { stripe: stripeClient(), db: secretClient(), siteUrl: siteUrl.replace(/\/+$/, '') }
}

/** Counts one attempt of this visitor. False means that they have to wait. */
export async function withinLimit(action: keyof typeof limits, viewerId: string): Promise<boolean> {
  return mayTry(secretClient(), action, viewerId, addressOf((await headers()).get('x-forwarded-for')))
}

export async function viewerEmail(): Promise<string | undefined> {
  const supabase = await userClient()
  const { data } = await supabase.auth.getClaims()
  return data?.claims.email || undefined
}

export const getViewer = cache(async () => {
  const supabase = await userClient()
  const { data } = await supabase.auth.getClaims()
  if (!data) return null
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, name, role')
    .eq('id', data.claims.sub)
    .maybeSingle()
  return profile
})

/** Every admin page calls this. Customers and visitors see "page not found". */
export async function requireStaff() {
  const viewer = await getViewer()
  if (!viewer || viewer.role === 'customer') notFound()
  return viewer
}
