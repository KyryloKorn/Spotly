import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { PaymentButtons } from '@/components/booking/PaymentButtons'
import { TestCardNote } from '@/components/booking/TestCardNote'
import { WaitForPayment } from '@/components/booking/WaitForPayment'
import { describePeriod, parsePeriod, paymentDeadline } from '@/lib/booking'
import { formatMoney } from '@/lib/messages'
import { getViewer, userClient } from '@/lib/supabase/server'

export const metadata = { title: 'Your booking' }

export default async function BookingPage({ params, searchParams }: PageProps<'/bookings/[code]'>) {
  const [{ code }, { paid }, viewer, supabase] = await Promise.all([params, searchParams, getViewer(), userClient()])
  if (!viewer) redirect(`/sign-in?next=${encodeURIComponent(`/bookings/${code}`)}`)

  const [{ data: booking }, { data: settings }] = await Promise.all([
    supabase.from('bookings')
      .select('*, spots (name, type, zones (name)), payments (refunds (status))')
      .eq('code', code).maybeSingle().throwOnError(),
    supabase.from('settings').select('time_zone').single().throwOnError(),
  ])
  if (!booking) notFound()

  const { date, time } = describePeriod(parsePeriod(booking.period), settings.time_zone)
  const refund = booking.payments[0]?.refunds
  const waiting = booking.status === 'held' && paid === '1'
  const unpaid = booking.status === 'held' && !waiting

  const title = booking.status === 'confirmed' ? 'Your place is booked'
    : waiting ? 'We are confirming your payment'
      : unpaid ? 'Finish your payment'
        : refund ? 'This place was already taken'
          : 'This booking was not paid'

  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {waiting && <WaitForPayment />}
      {(booking.status === 'expired' || booking.status === 'cancelled') && (
        <p className="mt-3 text-slate">
          {!refund ? 'The place is free again, and nothing was charged.'
            : refund.status === 'failed'
              ? 'Your payment arrived too late, and the refund did not go through. We will contact you about the money.'
              : `Your payment arrived after the place was released. We ${refund.status === 'succeeded' ? 'have returned' : 'are returning'} the full amount to your card.`}
        </p>
      )}

      <div className="mt-6 overflow-hidden rounded-xl bg-white">
        <div className={`flex items-baseline justify-between px-6 py-4 ${booking.status === 'confirmed' ? 'bg-pine text-white' : 'bg-fog'}`}>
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
            <dt>{booking.status === 'confirmed' ? 'Paid' : 'Price'}{booking.spots.type === 'table' ? ' (deposit)' : ''}</dt>
            <dd>{formatMoney(booking.amount_cents, booking.currency)}</dd>
          </div>
        </dl>
        {booking.status === 'confirmed' && (
          <p className="border-t border-fog px-6 py-4 text-slate">Show the code when you arrive.</p>
        )}
      </div>

      {unpaid && viewer.id === booking.user_id && (
        <div className="mt-6">
          <PaymentButtons
            bookingId={booking.id} code={booking.code} expiresAt={booking.hold_expires_at}
            payUntil={paymentDeadline(booking.hold_expires_at).toISOString()}
          />
          <TestCardNote />
        </div>
      )}
      {!unpaid && !waiting && <Link href="/" className="button-quiet mt-6">Back to the map</Link>}
    </main>
  )
}
