'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { browserClient } from '@/lib/supabase/browser'

/** Reloads the page until the message from Stripe has arrived and the booking is confirmed. */
export function WaitForPayment() {
  const router = useRouter()
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const supabase = browserClient()
    const channel = supabase.channel('venue')
      .on('broadcast', { event: 'taken-times' }, () => router.refresh())
      .subscribe()
    const timer = setInterval(() => router.refresh(), 3000)
    const patience = setTimeout(() => setSlow(true), 20_000)
    return () => {
      clearInterval(timer)
      clearTimeout(patience)
      void supabase.removeChannel(channel)
    }
  }, [router])

  return (
    <p role="status" className="mt-3 text-slate">
      {slow
        ? 'This takes longer than usual. Your payment is safe: you can close this page, and we will confirm the booking or return the money.'
        : 'This usually takes a few seconds. The page changes by itself.'}
    </p>
  )
}
