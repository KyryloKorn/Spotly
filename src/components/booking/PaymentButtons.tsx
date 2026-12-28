'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { cancelPayment, continuePayment } from '@/app/actions/bookings'
import { messageFor } from '@/lib/messages'

type Props = {
  bookingId: string
  code: string
  payUntil: string
  expiresAt: string
  /** What happens to the money when the booking is cancelled later. */
  rule: string
  /** The buttons stand on a dark background. */
  dark?: boolean
  onCancelled?: () => void
}

function clock(ms: number): string {
  const seconds = Math.max(Math.ceil(ms / 1000), 0)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** Time left, a way back to the payment page and a way out. */
export function PaymentButtons({ bookingId, code, payUntil, expiresAt, rule, dark = false, onCancelled }: Props) {
  const router = useRouter()
  const [left, setLeft] = useState<number | null>(null)
  const [problem, setProblem] = useState<string>()
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    const tick = () => setLeft(Date.parse(payUntil) - Date.now())
    tick()
    const timer = setInterval(tick, 1000)
    const gone = setTimeout(() => router.refresh(), Math.max(Date.parse(expiresAt) - Date.now(), 0) + 1000)
    return () => {
      clearInterval(timer)
      clearTimeout(gone)
    }
  }, [payUntil, expiresAt, router])

  function pay() {
    startTransition(async () => {
      const result = await continuePayment(bookingId)
      if (result.ok) {
        window.location.assign(result.url)
      } else {
        setProblem(messageFor(result.code))
        router.refresh()
      }
    })
  }

  function cancel() {
    startTransition(async () => {
      const result = await cancelPayment(bookingId)
      if (result.ok) {
        onCancelled?.()
      } else if (result.code === 'already_paid') {
        router.push(`/bookings/${code}?paid=1`)
        return
      } else {
        setProblem(messageFor(result.code))
      }
      router.refresh()
    })
  }

  const over = left !== null && left <= 0
  const base = 'h-11 rounded-lg px-4 font-semibold transition-colors disabled:opacity-60'
  return (
    <div>
      <p className={dark ? 'text-mint' : 'text-slate'}>
        {over ? 'The time to pay is over. The place will be free again soon.' : (
          <>Kept for you, <span className="font-semibold tabular-nums">{left === null ? '–:––' : clock(left)}</span> left to pay.</>
        )}
      </p>
      {!over && <p className={`mt-1 text-sm ${dark ? 'text-mint' : 'text-slate'}`}>{rule}</p>}
      {problem && <p role="alert" className={`mt-2 font-semibold ${dark ? 'text-sun' : 'text-brick'}`}>{problem}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        {!over && (
          <button type="button" onClick={pay} disabled={pending} className={`${base} bg-sun text-ink hover:bg-white focus-visible:outline-sun`}>
            Continue to payment
          </button>
        )}
        <button
          type="button" onClick={cancel} disabled={pending}
          className={`${base} border ${dark ? 'border-mint hover:bg-white hover:text-ink focus-visible:outline-sun' : 'border-pine text-pine hover:bg-mint'}`}
        >
          Cancel payment
        </button>
      </div>
    </div>
  )
}
