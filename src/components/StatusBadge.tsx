import type { BookingView } from '@/lib/booking-status'

const looks: Record<BookingView['tone'] | 'bad', string> = {
  good: 'bg-pine text-white',
  waiting: 'bg-sun text-ink',
  over: 'bg-fog text-ink',
  bad: 'bg-brick text-white',
}

export function StatusBadge({ tone, children, className = '' }: { tone: keyof typeof looks; children: string; className?: string }) {
  return (
    <span className={`rounded-full px-3 py-1 text-center text-sm font-semibold whitespace-nowrap ${looks[tone]} ${className}`}>
      {children}
    </span>
  )
}
