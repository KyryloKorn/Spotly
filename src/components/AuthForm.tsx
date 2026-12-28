'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { isEasyToGuess } from '@/lib/password'
import { browserClient } from '@/lib/supabase/browser'

const problems: Record<string, string> = {
  invalid_credentials: 'The email or password is not right.',
  email_not_confirmed: 'Confirm your email first. The link is in the message we sent you.',
  weak_password: 'Choose a password with at least 12 characters.',
  easy_password: 'This password is easy to guess. Try a few words that do not belong together.',
  email_address_invalid: 'This email address does not look right.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  over_email_send_rate_limit: 'Too many emails were sent. Wait a while and try again.',
  signup_disabled: 'New accounts are closed at the moment.',
}

type Props = { mode: 'sign-in' | 'sign-up'; next: string; notice?: string }

// Signing in happens in the browser, so Supabase counts attempts per visitor and not per server.
export function AuthForm({ mode, next, notice }: Props) {
  const router = useRouter()
  const [problem, setProblem] = useState<string>()
  const [sentTo, setSentTo] = useState<string>()
  const [busy, setBusy] = useState(false)
  const joining = mode === 'sign-up'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    if (joining && isEasyToGuess(password, email)) {
      setProblem(problems.easy_password)
      return
    }
    setBusy(true)
    setProblem(undefined)

    const { auth } = browserClient()
    const { data, error } = joining
      ? await auth.signUp({ email, password, options: { data: { name: String(form.get('name')).trim() } } })
      : await auth.signInWithPassword({ email, password })

    if (error) {
      setProblem(problems[error.code ?? ''] ?? 'That did not work. Check your connection and try again.')
      setBusy(false)
    } else if (data.session) {
      router.replace(next)
      router.refresh()
    } else {
      setSentTo(email)
    }
  }

  if (sentTo) {
    return (
      <div role="status">
        <h1 className="text-3xl font-bold tracking-tight">Check your email</h1>
        <p className="mt-3 text-slate">
          We sent a link to <strong className="text-ink">{sentTo}</strong>. Open it to finish your account.
        </p>
      </div>
    )
  }

  const other = `/${joining ? 'sign-in' : 'sign-up'}${next === '/' ? '' : `?next=${encodeURIComponent(next)}`}`
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">{joining ? 'Create your account' : 'Sign in'}</h1>
      {notice && <p role="status" className="mt-4 rounded-lg bg-mint px-4 py-3">{notice}</p>}
      <form onSubmit={submit} method="post" className="mt-6 grid gap-4">
        {joining && (
          <label className="grid gap-1.5 font-semibold">
            Name
            <input name="name" required maxLength={80} autoComplete="name" className="field font-normal" />
          </label>
        )}
        <label className="grid gap-1.5 font-semibold">
          Email
          <input name="email" type="email" required autoComplete="email" className="field font-normal" />
        </label>
        <label className="grid gap-1.5 font-semibold">
          Password
          <input
            name="password" type="password" required minLength={joining ? 12 : undefined}
            autoComplete={joining ? 'new-password' : 'current-password'} className="field font-normal"
          />
          {joining && <span className="text-sm font-normal text-slate">At least 12 characters</span>}
        </label>
        {problem && <p role="alert" className="font-semibold text-brick">{problem}</p>}
        <button className="button" disabled={busy}>{joining ? 'Create account' : 'Sign in'}</button>
      </form>
      <p className="mt-6 text-slate">
        {joining ? 'Already have an account?' : 'New here?'}{' '}
        <Link href={other} className="text-link">{joining ? 'Sign in' : 'Create account'}</Link>
      </p>
    </>
  )
}
