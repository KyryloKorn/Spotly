import Link from 'next/link'
import { getViewer } from '@/lib/supabase/server'
import { Icon } from './Icon'
import { SignOutButton } from './SignOutButton'

export async function Header() {
  const viewer = await getViewer()
  const staff = viewer !== null && viewer.role !== 'customer'

  return (
    <header className="border-b border-fog bg-white">
      <div className="flex min-h-[calc(4rem-1px)] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 lg:px-5">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
            <rect width="32" height="32" rx="8" className="fill-pine" />
            <circle cx="16" cy="16" r="6.5" className="fill-sun" />
            <path d="M11 5.5h10M11 26.5h10" className="stroke-mint" strokeWidth="3" strokeLinecap="round" />
          </svg>
          Spotly
        </Link>
        <p className="hidden items-center gap-1.5 border-l border-fog pl-5 text-sm md:flex">
          <Icon name="pin" />The Hub Café &amp; Coworking
        </p>
        <nav aria-label="Main" className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-sm [&_.text-link]:no-underline [&_.text-link]:hover:underline">
          {!staff && <Link href="/membership" className="text-link">Membership</Link>}
          {viewer?.role === 'customer' && <Link href="/bookings" className="text-link">My bookings</Link>}
          {staff && <Link href="/admin" className="text-link">Admin</Link>}
          {viewer ? (
            <>
              <span className="hidden max-w-48 items-center gap-2 sm:flex">
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-mint font-semibold text-pine">
                  {[...viewer.name][0]?.toUpperCase()}
                </span>
                <span className="truncate">{viewer.name}</span>
              </span>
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
