import Link from 'next/link'
import { redirect } from 'next/navigation'
import { describePeriod } from '@/lib/booking'
import { describeBooking, type BookingView } from '@/lib/booking-status'
import { formatMoney } from '@/lib/messages'
import { loadBookings } from '@/lib/my-bookings'
import { getViewer, userClient } from '@/lib/supabase/server'

export const metadata = { title: 'My bookings' }

const badges: Record<BookingView['tone'], string> = {
  good: 'bg-pine text-white',
  waiting: 'bg-sun text-ink',
  over: 'bg-fog text-ink',
}

export default async function BookingsPage() {
  const viewer = await getViewer()
  if (!viewer) redirect('/sign-in?next=%2Fbookings')

  const supabase = await userClient()
  const [bookings, { data: settings }] = await Promise.all([
    loadBookings(supabase, viewer.id),
    supabase.from('settings').select('time_zone').single().throwOnError(),
  ])
  const now = new Date()
  const items = bookings.map((booking) => {
    const amount = formatMoney(booking.amount_cents, booking.currency)
    return {
      booking, amount,
      view: describeBooking(booking, amount, now),
      ...describePeriod(booking, settings.time_zone),
    }
  })
  // The next visit comes first, past ones start with the latest.
  const upcoming = items.filter(({ view }) => view.upcoming).reverse()
  const past = items.filter(({ view }) => !view.upcoming)

  const list = (entries: typeof items) => (
    <ul className="mt-3 divide-y divide-fog overflow-hidden rounded-xl bg-white">
      {entries.map(({ booking, amount, view, date, time }) => (
        <li key={booking.id}>
          <Link
            href={`/bookings/${booking.code}`}
            className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-4 -outline-offset-2 hover:bg-mint/50 sm:grid-cols-[13rem_1fr_4rem_auto]"
          >
            <span className="font-semibold">{date}, {time}</span>
            <span className="col-start-1 text-slate sm:col-start-auto">{booking.spots.name}, {booking.spots.zones.name}</span>
            <span className="col-start-1 tabular-nums sm:col-start-auto sm:text-right">{amount}</span>
            <span className={`col-start-2 row-span-3 row-start-1 rounded-full px-3 py-1 text-center text-sm font-semibold sm:col-start-auto sm:row-span-1 ${badges[view.tone]}`}>
              {view.label}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">My bookings</h1>
      <section className="mt-8">
        <h2 className="text-xl font-bold">Upcoming</h2>
        {upcoming.length > 0 ? list(upcoming) : (
          <p className="mt-2 text-slate">
            Nothing planned yet. <Link href="/" className="text-link">Choose a place on the map</Link>
          </p>
        )}
      </section>
      {past.length > 0 && (
        <section className="mt-10">
          <h2 className="text-xl font-bold">Past and cancelled</h2>
          {list(past)}
        </section>
      )}
    </main>
  )
}
