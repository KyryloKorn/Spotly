'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { browserClient, venueChannel } from '@/lib/supabase/browser'

/** Loads the page again a moment after any booking has changed. */
export function LiveRefresh() {
  const router = useRouter()
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const supabase = browserClient()
    const channel = venueChannel()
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
