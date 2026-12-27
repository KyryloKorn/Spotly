import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '../database.types'
import { publicEnv } from '../env'

/** Returns the same client every time. */
export function browserClient() {
  return createBrowserClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseKey)
}
