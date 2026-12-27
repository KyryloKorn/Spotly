'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { messageFor } from '@/lib/messages'
import type { Result } from '@/lib/payments'

type Props = {
  action: () => Promise<Result>
  children: string
  working?: string
  /** What the button is about, for people who hear the page instead of seeing it. */
  label?: string
  look?: 'main' | 'quiet' | 'link'
  /** Asked before anything happens. */
  confirm?: { question: string; text: string; yes: string; no: string }
}

const looks = { main: 'button', quiet: 'button-quiet', link: 'text-link disabled:text-slate' }

export function ActionButton({ action, children, working = 'Working…', label, look = 'quiet', confirm }: Props) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string>()
  const [pending, startTransition] = useTransition()
  const question = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (asking) question.current?.focus()
  }, [asking])

  function run() {
    startTransition(async () => {
      const result = await action().catch((): Result => ({ ok: false, code: '' }))
      setProblem(result.ok ? undefined : messageFor(result.code))
      if (result.ok) setAsking(false)
      router.refresh()
    })
  }

  const alert = problem && <p role="alert" className="mt-2 font-semibold text-brick">{problem}</p>

  if (confirm && asking) {
    return (
      <section className="w-full rounded-xl bg-white px-6 py-5">
        <h3 ref={question} tabIndex={-1} className="text-xl font-bold outline-none">{confirm.question}</h3>
        <p className="mt-2">{confirm.text}</p>
        {alert}
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button" onClick={run} disabled={pending}
            className="h-11 rounded-lg bg-brick px-5 font-semibold text-white transition-colors hover:bg-ink disabled:opacity-60"
          >
            {pending ? working : confirm.yes}
          </button>
          <button type="button" onClick={() => setAsking(false)} disabled={pending} className="button-quiet">{confirm.no}</button>
        </div>
      </section>
    )
  }

  return (
    <div>
      <button
        type="button" onClick={confirm ? () => setAsking(true) : run} disabled={pending}
        aria-label={label} className={looks[look]}
      >
        {pending ? working : children}
      </button>
      {alert}
    </div>
  )
}
