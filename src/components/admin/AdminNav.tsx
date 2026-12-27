'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const pages = [
  ['/admin', 'Overview'], ['/admin/bookings', 'Bookings'], ['/admin/payments', 'Payments'],
  ['/admin/spots', 'Places'], ['/admin/settings', 'Hours and rules'], ['/admin/activity', 'Activity'],
] as const

export function AdminNav() {
  const path = usePathname()
  return (
    <nav aria-label="Admin" className="flex flex-wrap gap-x-5 border-b border-fog sm:gap-x-6">
      {pages.map(([href, name]) => {
        const here = href === '/admin' ? path === href : path.startsWith(href)
        return (
          <Link
            key={href} href={href} aria-current={here ? 'page' : undefined}
            className={`-outline-offset-2 border-b-3 py-2 whitespace-nowrap ${here ? 'border-pine font-semibold' : 'border-transparent text-slate hover:text-ink'}`}
          >
            {name}
          </Link>
        )
      })}
    </nav>
  )
}
