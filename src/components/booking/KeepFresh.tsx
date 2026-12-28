'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { browserClient, venueChannel } from '@/lib/supabase/browser'

type Props = { quick?: string; slow?: string }

/** Reloads the data of the page until the message from Stripe has arrived. */
export function KeepFresh({ quick, slow }: Props) {
  const router = useRouter()
  const [late, setLate] = useState(false)

  useEffect(() => {
    const supabase = browserClient()
    const channel = venueChannel()
      .on('broadcast', { event: 'taken-times' }, () => router.refresh())
      .subscribe()
    const timer = setInterval(() => router.refresh(), late ? 15_000 : 3000)
    const patience = setTimeout(() => setLate(true), 20_000)
    return () => {
      clearInterval(timer)
      clearTimeout(patience)
      void supabase.removeChannel(channel)
    }
  }, [router, late])

  const text = late ? slow : quick
  return text ? <p role="status" className="mt-3 text-slate">{text}</p> : null
}
