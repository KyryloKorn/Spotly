import { createClient } from '@supabase/supabase-js'
import type { Database } from '../src/lib/database.types.ts'

const [email, role = 'admin'] = process.argv.slice(2)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY

if (!email || (role !== 'admin' && role !== 'viewer' && role !== 'customer')) {
  console.error('Usage: npm run make-admin -- you@example.com [admin | viewer | customer]')
  process.exit(1)
}
if (!url || !key) {
  console.error('Supabase settings are missing. For the local database run: npm run env:local')
  process.exit(1)
}

const supabase = createClient<Database>(url, key, { auth: { persistSession: false } })
const { data, error } = await supabase.rpc('set_user_role', { p_email: email, p_role: role })
if (error) throw error
console.log(data ? `${email} is now ${role} on ${new URL(url).host}.` : `No account with the email ${email}.`)
process.exitCode = data ? 0 : 1
