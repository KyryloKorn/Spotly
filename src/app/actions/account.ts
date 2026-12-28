'use server'

import { createClient } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'
import { confirmEmail } from '@/lib/confirm-email'
import { publicEnv } from '@/lib/env'

export async function confirmAccount(form: FormData): Promise<void> {
  const token = form.get('token')
  const client = createClient(publicEnv.supabaseUrl, publicEnv.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const confirmed = typeof token === 'string' && await confirmEmail(client, token)
  redirect(`/sign-in?link=${confirmed ? 'confirmed' : 'expired'}`)
}
