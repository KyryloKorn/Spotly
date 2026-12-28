'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { cancelPaidBooking } from '@/app/actions/bookings'
import { messageFor } from '@/lib/messages'

type Props = {
  bookingId: string
  /** What has not been returned yet. Null when everything already was. */
  amount: string | null
  hours: number
  refund: boolean
  deadline: string
}

/** Shows what happens to the money before anything is cancelled. */
export function CancelBooking({ bookingId, amount, hours, refund, deadline }: Props) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string>()
  const [pending, startTransition] = useTransition()
  const question = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (asking) question.current?.focus()
  }, [asking])

  function cancel() {
    startTransition(async () => {
      const result = await cancelPaidBooking(bookingId, refund)
      setProblem(result.ok ? undefined : messageFor(result.code))
      router.refresh()
    })
  }

  if (!asking) {
    return (
      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-slate">
          {amount === null ? 'Your money has already been returned.' : refund ? <>Free cancellation until <span className="font-semibold text-ink">{deadline}</span></> : `Cancelling now does not return the money.`}
        </p>
        <button type="button" onClick={() => setAsking(true)} className="button-quiet">Cancel booking</button>
      </div>
    )
  }

  return (
    <section className="mt-6 rounded-xl bg-white px-6 py-5">
      <h2 ref={question} tabIndex={-1} className="text-xl font-bold outline-none">Cancel this booking?</h2>
      <p className="mt-2">
        {amount === null ? 'Your money has already been returned.' : refund
          ? `You get ${amount} back on the card you paid with.`
          : `The booking starts in less than ${hours} hours, so ${amount} will not be returned.`}
      </p>
      <p className="mt-1 text-slate">The place becomes free for others at once.</p>
      {problem && <p role="alert" className="mt-3 font-semibold text-brick">{problem}</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button" onClick={cancel} disabled={pending}
          className="h-11 rounded-lg bg-brick px-5 font-semibold text-white transition-colors hover:bg-ink disabled:opacity-60"
        >
          {pending ? 'Cancelling…' : amount === null ? 'Cancel booking' : refund ? `Cancel and get ${amount} back` : 'Cancel without a refund'}
        </button>
        <button type="button" onClick={() => setAsking(false)} disabled={pending} className="button-quiet">Keep the booking</button>
      </div>
    </section>
  )
}
