import { redirect } from 'next/navigation'
import type { NextRequest } from 'next/server'
import { userClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token_hash')
  if (token) {
    const supabase = await userClient()
    const { error } = await supabase.auth.verifyOtp({ type: 'email', token_hash: token })
    if (!error) redirect('/')
  }
  redirect('/sign-in?link=expired')
}
