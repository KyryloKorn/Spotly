import Link from 'next/link'
import { BookingRows } from '@/components/admin/BookingRows'
import { chartColors, Swatch } from '@/components/admin/chart-parts'
import { OccupancyChart, RevenueChart } from '@/components/admin/Charts'
import { LiveRefresh } from '@/components/admin/LiveRefresh'
import { ProblemList } from '@/components/admin/ProblemList'
import { filterLink, findBookings, loadOverview, loadProblems, occupancy } from '@/lib/admin'
import { formatMoney } from '@/lib/messages'
import { requireStaff, userClient } from '@/lib/supabase/server'
import { formatDate, formatMonth } from '@/lib/time'

export const metadata = { title: 'Admin' }

const table = 'mt-3 w-full text-sm [&_td]:border-t [&_td]:border-fog [&_td]:py-1.5 [&_td]:tabular-nums [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold [&_:is(td,th):not(:first-child)]:text-right'
const visitsShown = 50

export default async function AdminPage() {
  const [viewer, db] = await Promise.all([requireStaff(), userClient()])
  const [overview, problems, { data: settings }] = await Promise.all([
    loadOverview(db), loadProblems(db), db.from('settings').select('time_zone, currency').single().throwOnError(),
  ])
  const { time_zone: timeZone, currency } = settings
  const visits = await findBookings(db, { q: '', when: 'today', state: 'booked', page: 1 }, overview.today, timeZone, visitsShown)

  const money = (cents: number) => formatMoney(cents, currency)
  const month = overview.months.at(-1)
  const today = overview.days.find(({ day }) => day === overview.today)
  const days = overview.days.map((day) => {
    const share = occupancy(day)
    return {
      day: day.day, label: formatDate(day.day), share, bookings: day.bookings,
      text: share === null ? 'Closed' : `${(share * 100).toFixed(share > 0 && share < 0.1 ? 1 : 0)}%`,
    }
  })
  const figures: [string, string][] = [
    ['Bookings today', String(today?.bookings ?? 0)],
    ['People today', String(today?.guests ?? 0)],
    ['Booked today', days.find(({ day }) => day === overview.today)?.text ?? '–'],
    ['Returned this month', money(month?.refunded ?? 0)],
    ['Active members', String(overview.members)],
  ]

  return (
    <>
      <LiveRefresh />
      <h1 className="text-3xl font-bold tracking-tight">{formatDate(overview.today)}</h1>
      <div className="mt-6 grid gap-x-10 gap-y-6 rounded-xl bg-pine px-6 py-5 text-white lg:grid-cols-[auto_1fr]">
        <div>
          <p className="text-mint">Revenue this month, after refunds</p>
          <p className="text-5xl font-bold tracking-tight">{money((month?.bookings ?? 0) + (month?.memberships ?? 0))}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 self-end sm:grid-cols-3 xl:grid-cols-5">
          {figures.map(([name, value]) => (
            <div key={name} className="flex flex-col-reverse">
              <dt className="text-sm text-mint">{name}</dt>
              <dd className="text-2xl font-bold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {problems.length > 0 && (
        <div className="mt-8"><ProblemList problems={problems} timeZone={timeZone} canChange={viewer.role === 'admin'} /></div>
      )}

      <section className="mt-10">
        <h2 className="mb-3 text-xl font-bold">Visits today</h2>
        {visits.bookings.length > 0
          ? <BookingRows bookings={visits.bookings} timeZone={timeZone} canChange={viewer.role === 'admin'} showDate={false} />
          : <p className="text-slate">Nobody is expected today. <Link href="/admin/bookings" className="text-link">See the coming bookings</Link></p>}
        {visits.total > visitsShown && (
          <p className="mt-3"><Link href={filterLink('/admin/bookings', { when: 'today' })} className="text-link">See all {visits.total} visits</Link></p>
        )}
      </section>

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <section className="min-w-0 rounded-xl bg-white p-6">
          <h2 className="text-xl font-bold">Revenue by month</h2>
          <p className="mt-1 text-slate">Refunds are taken off the month of the payment.</p>
          <ul className="mt-3 mb-2 flex gap-5 text-sm">
            <li className="flex items-center gap-2"><Swatch color={chartColors.first} />Bookings</li>
            <li className="flex items-center gap-2"><Swatch color={chartColors.second} />Memberships</li>
          </ul>
          <RevenueChart months={overview.months} currency={currency} />
          <details className="mt-3">
            <summary className="text-link">Show as a table</summary>
            <table className={table}>
              <thead><tr><th>Month</th><th>Bookings</th><th>Memberships</th><th>Returned</th></tr></thead>
              <tbody>
                {overview.months.toReversed().map((row) => (
                  <tr key={row.month}>
                    <td><Link href={filterLink('/admin/payments', { month: row.month })} className="text-link">{formatMonth(row.month)}</Link></td>
                    <td>{money(row.bookings)}</td><td>{money(row.memberships)}</td><td>{money(row.refunded)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>

        <section className="min-w-0 rounded-xl bg-white p-6">
          <h2 className="text-xl font-bold">How full we are</h2>
          <p className="mt-1 mb-4 text-slate">Booked hours out of all open hours of all places, one week back and ahead.</p>
          <OccupancyChart days={days} today={overview.today} />
          <details className="mt-3">
            <summary className="text-link">Show as a table</summary>
            <table className={table}>
              <thead><tr><th>Day</th><th>Booked</th><th>Bookings</th></tr></thead>
              <tbody>
                {days.map((day) => <tr key={day.day}><td>{day.label}</td><td>{day.text}</td><td>{day.bookings}</td></tr>)}
              </tbody>
            </table>
          </details>
        </section>
      </div>
    </>
  )
}
