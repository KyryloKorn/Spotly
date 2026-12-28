import Link from 'next/link'
import { Pager } from '@/components/admin/Pager'
import { describeActivity } from '@/lib/activity'
import { loadActivity, readPage } from '@/lib/admin'
import { requireStaff, userClient } from '@/lib/supabase/server'
import { formatMoment } from '@/lib/time'

export const metadata = { title: 'Activity' }

/** These entries can be written without a person: by the daily check, the make-admin script and messages from Stripe. */
const automatic = new Set(['stripe_checked', 'role_changed', 'returned_by_hand'])

export default async function AdminActivityPage({ searchParams }: PageProps<'/admin/activity'>) {
  const [, db, params] = await Promise.all([requireStaff(), userClient(), searchParams])
  const page = readPage(params)
  const [{ entries, total }, { data: settings }] = await Promise.all([
    loadActivity(db, page), db.from('settings').select('time_zone, currency').single().throwOnError(),
  ])

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Activity</h1>
      <p className="mt-2 mb-6 text-slate">Who changed what, the newest first. Nobody can edit this list on the website.</p>
      {entries.length === 0 ? <p>Nothing has happened yet.</p> : (
        <ol className="divide-y divide-fog overflow-hidden rounded-xl bg-white">
          {entries.map((entry) => {
            const { title, lines } = describeActivity(entry, settings.currency)
            return (
              <li key={entry.id} className="grid gap-x-6 gap-y-1 px-5 py-3 md:grid-cols-[12rem_12rem_1fr]">
                <span className="text-slate tabular-nums">{formatMoment(entry.created_at, settings.time_zone)}</span>
                <span className="truncate">
                  {entry.profiles?.name ?? (automatic.has(entry.action) ? 'Automatic' : 'Deleted account')}
                </span>
                <div>
                  <p className="font-semibold">
                    {title}
                    {entry.bookingCode && <>, <Link href={`/admin/bookings/${entry.bookingCode}`} className="text-link">{entry.bookingCode}</Link></>}
                  </p>
                  {lines.map((line) => <p key={line} className="text-slate">{line}</p>)}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      <Pager path="/admin/activity" filter={{}} page={page} total={total} />
    </>
  )
}
