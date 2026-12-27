import { execSync } from 'node:child_process'
import { saveLocalEnv } from './env-file.ts'

// Saves the keys of the local database. They work only on this computer.
const status = JSON.parse(
  execSync('npx --no-install supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
) as Record<string, string>

saveLocalEnv({
  SITE_URL: 'http://localhost:3000',
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL ?? '',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY ?? '',
  SUPABASE_SECRET_KEY: status.SECRET_KEY ?? '',
})
console.log('Saved .env.local for the local database.')
