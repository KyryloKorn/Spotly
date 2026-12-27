import { z } from 'zod'

// Next.js puts NEXT_PUBLIC_ values into the browser code only when they are written out like this.
export const publicEnv = z
  .object({ supabaseUrl: z.url(), supabaseKey: z.string().min(1) })
  .parse({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  })
