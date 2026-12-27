'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { browserClient } from '@/lib/supabase/browser'

export function SignOutButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function signOut() {
    setBusy(true)
    await browserClient().auth.signOut({ scope: 'local' })
    router.replace('/')
    router.refresh()
    setBusy(false)
  }

  return (
    <button type="button" onClick={signOut} disabled={busy} className="text-link">
      Sign out
    </button>
  )
}
