import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '../database.types'
import { publicEnv } from '../env'
import { cookieOptions } from './cookies'

/** Tells that something changed. Everyone may listen, only the database may write. */
export function venueChannel() {
  return browserClient().channel('venue', { config: { private: true } })
}

/** Returns the same client every time. */
export function browserClient() {
  return createBrowserClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseKey, { cookieOptions: cookieOptions() })
}
