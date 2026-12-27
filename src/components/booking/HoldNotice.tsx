'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { releasePlace } from '@/app/actions/holds'
import { messageFor } from '@/lib/messages'

export type Hold = { id: string; spotId: number; startsAt: string; endsAt: string; title: string; until: string; expiresAt: string }

type Props = { hold: Hold; onReleased: () => void }

export function HoldNotice({ hold, onReleased }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [problem, setProblem] = useState<string>()

  useEffect(() => {
    const timer = setTimeout(() => router.refresh(), Math.max(Date.parse(hold.expiresAt) - Date.now(), 0) + 1000)
    return () => clearTimeout(timer)
  }, [hold.expiresAt, router])

  function release() {
    startTransition(async () => {
      const result = await releasePlace(hold.id)
      setProblem(result.ok ? undefined : messageFor(result.code))
      if (result.ok) {
        onReleased()
        router.refresh()
      }
    })
  }

  return (
    <section aria-label="Your place" className="rounded-xl bg-pine px-5 py-4 text-white">
      <p className="text-lg font-bold">{hold.title}</p>
      <p className="mt-1 text-mint">Kept for you until {hold.until}. Online payment is coming soon.</p>
      {problem && <p role="alert" className="mt-2 font-semibold text-sun">{problem}</p>}
      <button
        type="button" onClick={release} disabled={pending}
        className="mt-3 h-10 rounded-lg border border-mint px-4 font-semibold hover:bg-white hover:text-ink focus-visible:outline-sun disabled:opacity-60"
      >
        Release the place
      </button>
    </section>
  )
}
