import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { CancelBooking } from '@/components/booking/CancelBooking'
import { KeepFresh } from '@/components/booking/KeepFresh'
import { PaymentButtons } from '@/components/booking/PaymentButtons'
import { TestCardNote } from '@/components/booking/TestCardNote'
import { describePeriod, paymentDeadline } from '@/lib/booking'
import { cancelDeadline, describeBooking } from '@/lib/booking-status'
import { formatMoney } from '@/lib/messages'
import { loadBooking } from '@/lib/my-bookings'
import { getViewer, userClient } from '@/lib/supabase/server'
import { formatDate, formatTime, localTime } from '@/lib/time'

export const metadata = { title: 'Your booking' }

export default async function BookingPage({ params, searchParams }: PageProps<'/bookings/[code]'>) {
  const [{ code }, { paid }, viewer, supabase] = await Promise.all([params, searchParams, getViewer(), userClient()])
  if (!viewer) redirect(`/sign-in?next=${encodeURIComponent(`/bookings/${code}`)}`)

  const [booking, { data: settings }] = await Promise.all([
    loadBooking(supabase, code),
    supabase.from('settings').select('time_zone, cancel_hours').single().throwOnError(),
  ])
  if (!booking) notFound()

  const now = new Date()
  const amount = formatMoney(booking.amount_cents, booking.currency)
  const view = describeBooking(booking, amount, now)
  const { date, time } = describePeriod(booking, settings.time_zone)
  const mine = viewer.id === booking.user_id
  const active = booking.status === 'confirmed' && view.upcoming
  // The customer came back from Stripe, but its message has not arrived yet.
  const confirming = booking.status === 'held' && paid === '1'

  const deadline = cancelDeadline(booking.startsAt, settings.cancel_hours)
  const deadlineHere = localTime(deadline, settings.time_zone)

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <Link href="/bookings" className="text-link">My bookings</Link>
      <h1 className="mt-4 text-3xl font-bold tracking-tight">{confirming ? 'We are confirming your payment' : view.title}</h1>
      {confirming && (
        <KeepFresh
          quick="This usually takes a few seconds. The page changes by itself."
          slow="This takes longer than usual. Your payment is safe: you can close this page, and we will confirm the booking or return the money."
        />
      )}
      {view.note && !confirming && <p className="mt-3 text-slate">{view.note}</p>}
      {booking.payment?.refund?.status === 'requested' && <KeepFresh />}

      <div className="mt-6 overflow-hidden rounded-xl bg-white">
        <div className={`flex items-baseline justify-between px-6 py-4 ${active ? 'bg-pine text-white' : 'bg-fog'}`}>
          <span className="font-semibold">Booking code</span>
          <span className="text-2xl font-bold tracking-widest tabular-nums">{booking.code}</span>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-6 py-5 [&_dd]:text-lg [&_dd]:font-semibold [&_dt]:text-sm [&_dt]:text-slate">
          <div><dt>Place</dt><dd>{booking.spots.name}</dd></div>
          <div><dt>Zone</dt><dd>{booking.spots.zones.name}</dd></div>
          <div><dt>Date</dt><dd>{date}</dd></div>
          <div><dt>Time</dt><dd>{time}</dd></div>
          <div><dt>People</dt><dd>{booking.guests}</dd></div>
          <div>
            <dt>{booking.payment ? 'Paid' : 'Price'}{booking.spots.type === 'table' ? ' (deposit)' : ''}</dt>
            <dd>{amount}</dd>
          </div>
        </dl>
        {active && <p className="border-t border-fog px-6 py-4 text-slate">Show the code when you arrive.</p>}
      </div>

      {booking.status === 'held' && !confirming && mine && (
        <div className="mt-6">
          <PaymentButtons
            bookingId={booking.id} code={booking.code} expiresAt={booking.hold_expires_at}
            payUntil={paymentDeadline(booking.hold_expires_at).toISOString()}
          />
          <TestCardNote />
        </div>
      )}
      {active && mine && Date.parse(booking.startsAt) > now.getTime() && (
        <CancelBooking
          bookingId={booking.id} amount={amount} hours={settings.cancel_hours}
          refund={deadline > now} deadline={`${formatDate(deadlineHere.date)}, ${formatTime(deadlineHere.minutes)}`}
        />
      )}
    </main>
  )
}
