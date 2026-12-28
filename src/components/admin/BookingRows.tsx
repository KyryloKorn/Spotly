import Link from 'next/link'
import { StatusBadge } from '@/components/StatusBadge'
import type { AdminBooking } from '@/lib/admin'
import { describePeriod } from '@/lib/booking'
import { describeBooking } from '@/lib/booking-status'
import { formatMoney } from '@/lib/messages'
import { Attendance } from './Attendance'

type Facts = Pick<AdminBooking, 'status' | 'startsAt' | 'endsAt' | 'payment' | 'attendance' | 'currency'>

export function AdminBadge({ booking, className }: { booking: Facts; className?: string }) {
  if (booking.attendance) {
    return (
      <StatusBadge tone={booking.attendance === 'arrived' ? 'good' : 'bad'} className={className}>
        {booking.attendance === 'arrived' ? 'Arrived' : 'No-show'}
      </StatusBadge>
    )
  }
  const view = describeBooking(booking, new Date())
  const refund = booking.payment?.refund
  const failed = refund?.status === 'failed' && !refund.settled_at && refund.amount_cents > 0
  return <StatusBadge tone={failed ? 'bad' : view.tone} className={className}>{view.label}</StatusBadge>
}

type Props = { bookings: AdminBooking[]; timeZone: string; canChange: boolean; showDate?: boolean }

export function BookingRows({ bookings, timeZone, canChange, showDate = true }: Props) {
  return (
    <ul className="divide-y divide-fog overflow-hidden rounded-xl bg-white">
      {bookings.map((booking) => {
        const { date, time } = describePeriod(booking, timeZone)
        return (
          <li
            key={booking.id}
            className={`grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 px-5 py-3 ${showDate ? 'lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1.6fr)_4rem_10rem_9rem]' : 'lg:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1.6fr)_4rem_7rem_9rem]'}`}
          >
            <Link href={`/admin/bookings/${booking.code}`} className="text-link">
              {showDate ? `${date}, ${time}` : time}
            </Link>
            <span className="col-start-1 lg:col-start-auto">{booking.spots.name}</span>
            <span className="col-start-1 truncate text-slate lg:col-start-auto">
              {booking.profiles?.name ?? 'Deleted account'}, {booking.guests === 1 ? '1 person' : `${booking.guests} people`}
            </span>
            <span className="col-start-1 tabular-nums lg:col-start-auto lg:text-right">
              {formatMoney(booking.amount_cents, booking.currency)}
            </span>
            <AdminBadge booking={booking} className="col-start-2 row-start-1 lg:col-start-auto lg:row-start-auto lg:justify-self-start" />
            <div className="col-span-2 lg:col-span-1">{canChange && <Attendance booking={booking} />}</div>
          </li>
        )
      })}
    </ul>
  )
}
