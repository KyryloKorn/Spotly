'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { browserClient } from '@/lib/supabase/browser'

/** Loads the page again a moment after any booking has changed. */
export function LiveRefresh() {
  const router = useRouter()
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const supabase = browserClient()
    const channel = supabase.channel('venue')
      .on('broadcast', { event: 'taken-times' }, () => {
        clearTimeout(timer)
        timer = setTimeout(() => router.refresh(), 400)
      })
      .subscribe()
    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [router])
  return null
}
