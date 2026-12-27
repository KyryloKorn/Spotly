'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { joinMembership, manageMembership } from '@/app/actions/membership'
import { messageFor } from '@/lib/messages'

type Props = { action: 'join' | 'manage'; children: string; quiet?: boolean }

/** Asks the server for a page of Stripe and goes there. */
export function StripeButton({ action, children, quiet = false }: Props) {
  const router = useRouter()
  const [problem, setProblem] = useState<string>()
  const [leaving, setLeaving] = useState(false)
  const [pending, startTransition] = useTransition()

  // The Back button of the browser can bring this page back exactly as it was left.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      setLeaving(false)
      router.refresh()
    }
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [router])

  function go() {
    startTransition(async () => {
      const result = await (action === 'join' ? joinMembership() : manageMembership())
      if (result.ok) {
        setLeaving(true)
        window.location.assign(result.url)
      } else {
        setProblem(messageFor(result.code))
        router.refresh()
      }
    })
  }

  return (
    <div>
      <button type="button" onClick={go} disabled={pending || leaving} className={quiet ? 'button-quiet' : 'button'}>
        {pending || leaving ? 'Opening Stripe…' : children}
      </button>
      {problem && <p role="alert" className="mt-3 font-semibold text-brick">{problem}</p>}
    </div>
  )
}
