'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { messageFor } from '@/lib/messages'
import type { Result } from '@/lib/payments'

type Props = {
  action: (form: FormData) => Promise<Result>
  button: string
  done?: string
  /** The demo viewer sees the form but cannot use it. */
  readOnly: boolean
  /** Empties the form after saving, for forms that add something. */
  clear?: boolean
  className?: string
  children: ReactNode
}

export function ActionForm({ action, button, done = 'Saved', readOnly, clear = false, className, children }: Props) {
  const router = useRouter()
  const [answer, setAnswer] = useState<Result>()
  const [pending, startTransition] = useTransition()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    startTransition(async () => {
      const result = await action(new FormData(form)).catch((): Result => ({ ok: false, code: '' }))
      setAnswer(result)
      if (!result.ok) return
      if (clear) form.reset()
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} onChange={() => setAnswer(undefined)}>
      <fieldset disabled={readOnly} className={className}>{children}</fieldset>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="submit" disabled={readOnly || pending} className="button">{pending ? 'Saving…' : button}</button>
        <p role="status" className={answer?.ok === false ? 'font-semibold text-brick' : 'text-slate'}>
          {answer && (answer.ok ? done : messageFor(answer.code))}
        </p>
      </div>
    </form>
  )
}
