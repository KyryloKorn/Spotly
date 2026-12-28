import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cancelWithRefund } from '@/app/actions/admin'
import { ActionButton } from '@/components/admin/ActionButton'
import { Attendance } from '@/components/admin/Attendance'
import { AdminBadge } from '@/components/admin/BookingRows'
import { LiveRefresh } from '@/components/admin/LiveRefresh'
import { describeActivity } from '@/lib/activity'
import { loadAdminBooking, loadBookingHistory } from '@/lib/admin'
import { describePeriod } from '@/lib/booking'
import { formatMoney } from '@/lib/messages'
import { requireStaff, secretClient, userClient } from '@/lib/supabase/server'
import { formatMoment } from '@/lib/time'

export const metadata = { title: 'Booking' }

const reasons = {
  customer_cancelled: 'the customer cancelled in time', admin_cancelled: 'an administrator cancelled',
  late_payment: 'the payment came after the place was given to someone else',
}
const refundStates = { requested: 'On its way', succeeded: 'Returned to the card', failed: 'Failed' }

export default async function AdminBookingPage({ params }: PageProps<'/admin/bookings/[code]'>) {
  const [viewer, db, { code }] = await Promise.all([requireStaff(), userClient(), params])
  const [booking, { data: settings }] = await Promise.all([
    loadAdminBooking(db, code), db.from('settings').select('time_zone').single().throwOnError(),
  ])
  if (!booking) notFound()

  const admin = viewer.role === 'admin'
  const [history, email] = await Promise.all([
    loadBookingHistory(db, booking.id),
    // Only administrators see addresses. The demo viewer is a stranger.
    admin && booking.user_id
      ? secretClient().auth.admin.getUserById(booking.user_id).then(({ data }) => data.user?.email ?? null)
      : null,
  ])

  const when = (moment: string) => formatMoment(moment, settings.time_zone)
  const money = (cents: number) => formatMoney(cents, booking.currency)
  const { date, time } = describePeriod(booking, settings.time_zone)
  const { payment } = booking
  const byHand = payment?.returned_by_hand_cents ?? 0
  const left = booking.amount_cents - byHand
  const person = booking.profiles?.name ?? 'The customer'
  const events = [
    { at: booking.created_at, title: 'Place chosen', by: booking.profiles?.name },
    ...(payment ? [{ at: payment.paid_at, title: `${money(payment.amount_cents)} paid`, by: 'Stripe' }] : []),
    ...history.map((entry) => ({
      at: entry.created_at, title: describeActivity(entry, booking.currency).title,
      by: entry.action === 'returned_by_hand' ? 'Stripe' : entry.profiles?.name,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at))

  return (
    <div className="max-w-4xl">
      <LiveRefresh />
      <Link href="/admin/bookings" className="text-link">Bookings</Link>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{booking.spots.name}, {date} {time}</h1>
        <AdminBadge booking={booking} />
      </div>

      <dl className="mt-6 grid gap-x-8 gap-y-5 rounded-xl bg-white px-6 py-5 sm:grid-cols-3 [&_dd]:font-semibold [&_dd]:break-words [&_dt]:text-sm [&_dt]:text-slate">
        <div><dt>Booking code</dt><dd className="tracking-widest">{booking.code}</dd></div>
        <div><dt>Customer</dt><dd>{booking.profiles?.name ?? 'Deleted account'}</dd></div>
        {email && <div><dt>Email</dt><dd>{email}</dd></div>}
        <div><dt>Zone</dt><dd>{booking.spots.zones.name}</dd></div>
        <div><dt>People</dt><dd>{booking.guests}</dd></div>
        <div>
          <dt>{booking.spots.type === 'table' ? 'Deposit' : 'Price'}</dt>
          <dd>
            {money(booking.amount_cents)}
            {booking.discount_cents > 0 && <span className="font-normal text-slate"> after {money(booking.discount_cents)} member discount</span>}
          </dd>
        </div>
        {byHand > 0 && <div><dt>Returned by hand in Stripe</dt><dd>{money(byHand)}</dd></div>}
        {payment?.refund && payment.refund.amount_cents > 0 && (
          <div className="sm:col-span-2">
            <dt>Refund of {money(payment.refund.amount_cents)}</dt>
            <dd>
              {payment.refund.settled_at ? 'Returned outside Stripe' : refundStates[payment.refund.status]}
              <span className="font-normal text-slate">, because {reasons[payment.refund.reason]}</span>
            </dd>
          </div>
        )}
        {admin && payment?.stripe_payment_intent_id && (
          <div>
            <dt>Payment</dt>
            <dd>
              <a href={`https://dashboard.stripe.com/test/payments/${payment.stripe_payment_intent_id}`} target="_blank" rel="noreferrer" className="text-link">
                Open in Stripe
              </a>
            </dd>
          </div>
        )}
      </dl>

      {booking.status === 'held' && (
        <p className="mt-6 text-slate">The customer is paying now. Without a payment the place becomes free by itself at {when(booking.hold_expires_at)}.</p>
      )}
      {admin && booking.status === 'confirmed' && (
        <div className="mt-6 flex flex-wrap items-start gap-3">
          <Attendance booking={booking} look="quiet" />
          {Date.parse(booking.endsAt) > Date.now() && (
            <ActionButton
              action={cancelWithRefund.bind(null, booking.id)} working="Cancelling…"
              confirm={{
                question: 'Cancel this booking?', no: 'Keep the booking',
                text: `${left === 0 ? 'All the money was already returned in Stripe.' : `${person} gets ${byHand > 0 ? 'the remaining' : 'the full'} ${money(left)} back.`} The place becomes free at once. Spotly does not send emails, so tell the customer yourself.`,
                yes: left === 0 ? 'Cancel the booking' : `Cancel and return ${money(left)}`,
              }}
            >
              {left === 0 ? 'Cancel booking' : 'Cancel and refund'}
            </ActionButton>
          )}
        </div>
      )}

      <h2 className="mt-10 text-xl font-bold">History</h2>
      <ol className="mt-3 divide-y divide-fog border-y border-fog">
        {events.map((event) => (
          <li key={`${event.at} ${event.title}`} className="grid gap-x-6 py-2.5 sm:grid-cols-[12rem_1fr_auto]">
            <span className="text-slate tabular-nums">{when(event.at)}</span>
            <span className="font-semibold">{event.title}</span>
            <span className="text-slate">{event.by ?? 'Deleted account'}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
