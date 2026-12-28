import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { CancelBooking } from '@/components/booking/CancelBooking'
import { KeepFresh } from '@/components/booking/KeepFresh'
import { PaymentButtons } from '@/components/booking/PaymentButtons'
import { TestCardNote } from '@/components/booking/TestCardNote'
import { describePeriod, paymentDeadline } from '@/lib/booking'
import { cancelDeadline, describeBooking, refundRule } from '@/lib/booking-status'
import { formatMoney } from '@/lib/messages'
import { loadBooking } from '@/lib/my-bookings'
import { checkReturn } from '@/lib/payments'
import { getViewer, paymentDeps, userClient, withinLimit } from '@/lib/supabase/server'
import { formatDate, formatTime, localTime } from '@/lib/time'

export const metadata = { title: 'Your booking' }

export default async function BookingPage({ params, searchParams }: PageProps<'/bookings/[code]'>) {
  const [{ code }, { paid }, viewer, supabase] = await Promise.all([params, searchParams, getViewer(), userClient()])
  if (!viewer) redirect(`/sign-in?next=${encodeURIComponent(`/bookings/${code}`)}`)

  const [found, { data: settings }] = await Promise.all([
    loadBooking(supabase, code),
    supabase.from('settings').select('time_zone').single().throwOnError(),
  ])
  if (!found) notFound()

  // The customer came back from Stripe, but its message has not arrived yet.
  const mine = viewer.id === found.user_id
  const waiting = paid === '1' && mine && !found.payment && (found.status === 'held' || found.status === 'expired')
  const answer = !waiting ? null
    : await withinLimit('return', viewer.id) ? await checkReturn(paymentDeps(), found.id) : 'unknown'
  const booking = (answer === 'paid' ? await loadBooking(supabase, code) : null) ?? found

  const now = new Date()
  const amount = formatMoney(booking.amount_cents, booking.currency)
  const view = describeBooking(booking, now)
  const { date, time } = describePeriod(booking, settings.time_zone)
  const active = booking.status === 'confirmed' && view.upcoming
  const confirming = answer === 'unknown'
  const left = booking.amount_cents - (booking.payment?.returned_by_hand_cents ?? 0)

  const deadline = cancelDeadline(booking.startsAt, booking.cancel_hours)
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
      {booking.payment?.refund?.status === 'requested' && booking.payment.refund.amount_cents > 0 && <KeepFresh />}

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
            rule={refundRule(booking.startsAt, booking.cancel_hours, settings.time_zone, now)}
          />
          <TestCardNote />
        </div>
      )}
      {active && mine && Date.parse(booking.startsAt) > now.getTime() && (
        <CancelBooking
          bookingId={booking.id} amount={left > 0 ? formatMoney(left, booking.currency) : null} hours={booking.cancel_hours}
          refund={deadline > now} deadline={`${formatDate(deadlineHere.date)}, ${formatTime(deadlineHere.minutes)}`}
        />
      )}
    </main>
  )
}
