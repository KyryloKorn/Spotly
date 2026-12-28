import Form from 'next/form'
import Link from 'next/link'
import { BookingRows } from '@/components/admin/BookingRows'
import { LiveRefresh } from '@/components/admin/LiveRefresh'
import { Pager } from '@/components/admin/Pager'
import { filterLink, findBookings, readBookingFilter, type BookingFilter } from '@/lib/admin'
import { requireStaff, userClient } from '@/lib/supabase/server'
import { localTime } from '@/lib/time'

export const metadata = { title: 'Bookings' }

const whenNames: Record<BookingFilter['when'], string> = {
  upcoming: 'From now on', today: 'Today', past: 'Past', any: 'Any time',
}
const stateNames: Record<BookingFilter['state'], string> = {
  all: 'Paid and waiting', booked: 'Booked', waiting: 'Waiting for payment', arrived: 'Arrived', no_show: 'No-show',
  cancelled: 'Cancelled', unpaid: 'Never paid',
}
const options = (names: Record<string, string>) => (
  Object.entries(names).map(([value, name]) => <option key={value} value={value}>{name}</option>)
)

export default async function AdminBookingsPage({ searchParams }: PageProps<'/admin/bookings'>) {
  const [viewer, db, params] = await Promise.all([requireStaff(), userClient(), searchParams])
  const filter = readBookingFilter(params)
  const { data: settings } = await db.from('settings').select('time_zone').single().throwOnError()
  const today = localTime(new Date(), settings.time_zone).date
  const { bookings, total } = await findBookings(db, filter, today, settings.time_zone)

  return (
    <>
      <LiveRefresh />
      <h1 className="text-3xl font-bold tracking-tight">Bookings</h1>
      <Form key={JSON.stringify(filter)} action="/admin/bookings" className="mt-6 grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_14rem_auto]">
        <label className="text-sm font-semibold">
          {viewer.role === 'admin' ? 'Name or booking code' : 'Booking code'}
          <input type="search" name="q" defaultValue={filter.q} maxLength={80} className="field mt-1 font-normal" />
        </label>
        <label className="text-sm font-semibold">
          When
          <select name="when" defaultValue={filter.when} className="field mt-1 font-normal">{options(whenNames)}</select>
        </label>
        <label className="text-sm font-semibold">
          Status
          <select name="state" defaultValue={filter.state} className="field mt-1 font-normal">{options(stateNames)}</select>
        </label>
        <button type="submit" className="button">Show</button>
      </Form>

      <p className="mt-6 mb-3 text-slate">{total === 1 ? '1 booking' : `${total} bookings`}</p>
      {bookings.length > 0
        ? <BookingRows bookings={bookings} timeZone={settings.time_zone} canChange={viewer.role === 'admin'} />
        : filter.when !== 'any' && (
          <p>
            Nothing found for this time.{' '}
            <Link href={filterLink('/admin/bookings', { ...filter, when: 'any', page: 1 })} className="text-link">Look at any time</Link>
          </p>
        )}
      <Pager path="/admin/bookings" filter={filter} page={filter.page} total={total} />
    </>
  )
}
