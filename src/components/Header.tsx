import Link from 'next/link'
import { getViewer } from '@/lib/supabase/server'
import { SignOutButton } from './SignOutButton'

export async function Header() {
  const viewer = await getViewer()
  const staff = viewer !== null && viewer.role !== 'customer'

  return (
    <header className="border-b border-fog">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
            <rect width="32" height="32" rx="8" className="fill-pine" />
            <circle cx="16" cy="16" r="6.5" className="fill-sun" />
            <path d="M11 5.5h10M11 26.5h10" className="stroke-mint" strokeWidth="3" strokeLinecap="round" />
          </svg>
          Spotly
        </Link>
        <nav aria-label="Main" className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          {!staff && <Link href="/membership" className="text-link">Membership</Link>}
          {viewer?.role === 'customer' && <Link href="/bookings" className="text-link">My bookings</Link>}
          {staff && <Link href="/admin" className="text-link">Admin</Link>}
          {viewer ? (
            <>
              <span className="hidden max-w-40 truncate text-slate sm:inline">{viewer.name}</span>
              <SignOutButton />
            </>
          ) : (
            <>
              <Link href="/sign-in" className="text-link">Sign in</Link>
              <Link href="/sign-up" className="text-link">Create account</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
