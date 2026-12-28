import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Confirms the email address and nothing more. The link also opens a session, which is closed at once:
 * otherwise a link sent by someone else would sign people in to an account that is not theirs.
 * The client must not keep sessions in cookies.
 */
export async function confirmEmail(client: SupabaseClient, token: string): Promise<boolean> {
  const { error } = await client.auth.verifyOtp({ type: 'email', token_hash: token })
  if (error) return false
  await client.auth.signOut({ scope: 'local' })
  return true
}
