import { markAttendance } from '@/app/actions/admin'
import type { Enums } from '@/lib/database.types'
import { ActionButton } from './ActionButton'

type Props = {
  booking: { id: string; code: string; status: Enums<'booking_status'>; attendance: Enums<'attendance'> | null; startsAt: string }
  look?: 'quiet' | 'link'
}

/** The buttons appear when the database accepts them: arrived from one hour before the start, no-show after it. */
export function Attendance({ booking, look = 'link' }: Props) {
  if (booking.status !== 'confirmed') return null
  const untilStart = Date.parse(booking.startsAt) - Date.now()
  if (!booking.attendance && untilStart > 3_600_000) return null
  const button = (mark: 'arrived' | 'no_show' | null, text: string) => (
    <ActionButton action={markAttendance.bind(null, booking.id, mark)} look={look} label={`${text}, ${booking.code}`}>{text}</ActionButton>
  )
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {booking.attendance ? button(null, 'Remove mark') : (
        <>
          {button('arrived', 'Arrived')}
          {untilStart <= 0 && button('no_show', 'No-show')}
        </>
      )}
    </div>
  )
}
