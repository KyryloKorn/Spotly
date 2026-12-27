import { closeDay, openDay, saveHours, saveRules } from '@/app/actions/admin'
import { ActionButton } from '@/components/admin/ActionButton'
import { ActionForm } from '@/components/admin/ActionForm'
import { ConflictNote } from '@/components/admin/ConflictNote'
import { requireStaff, userClient } from '@/lib/supabase/server'
import { formatDate, localTime } from '@/lib/time'

export const metadata = { title: 'Hours and rules' }

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export default async function AdminSettingsPage() {
  const [viewer, db] = await Promise.all([requireStaff(), userClient()])
  const { data: settings } = await db.from('settings').select('*').single().throwOnError()
  const today = localTime(new Date(), settings.time_zone).date
  const [{ data: hours }, { data: closedDays }] = await Promise.all([
    db.from('opening_hours').select('*').throwOnError(),
    db.from('closed_days').select('*').gte('day', today).order('day').throwOnError(),
  ])
  const readOnly = viewer.role !== 'admin'

  const rules = [
    ['window', 'Booking ahead, days', settings.booking_window_days, 1, 365],
    ['memberWindow', 'Booking ahead for members, days', settings.member_window_days, 1, 365],
    ['discount', 'Member discount on desks and the room, %', settings.member_discount_percent, 0, 90],
    ['cancelHours', 'Full refund until this many hours before the start', settings.cancel_hours, 0, 720],
  ] as const

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">Hours and rules</h1>
      <ConflictNote />
      <div className="grid items-start gap-8 lg:grid-cols-2">
        <section className="rounded-xl bg-white p-5 sm:p-6">
          <h2 className="mb-4 text-xl font-bold">Opening hours</h2>
          <ActionForm action={saveHours} button="Save hours" readOnly={readOnly} className="divide-y divide-fog">
            {weekdays.map((name, index) => {
              const weekday = index + 1
              const day = hours.find((entry) => entry.weekday === weekday)
              return (
                <div key={name} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 py-2 sm:gap-3">
                  <label className="flex items-center gap-3">
                    <input name={`open-${weekday}`} type="checkbox" defaultChecked={day !== undefined} className="size-5 accent-pine" />
                    {name}
                  </label>
                  <input name={`opens-${weekday}`} type="time" step={1800} defaultValue={day?.opens.slice(0, 5) ?? '08:00'} aria-label={`${name}, opens`} className="field w-auto px-2" />
                  <input name={`closes-${weekday}`} type="time" step={1800} defaultValue={day?.closes.slice(0, 5) ?? '22:00'} aria-label={`${name}, closes`} className="field w-auto px-2" />
                </div>
              )
            })}
          </ActionForm>
          <p className="mt-4 text-sm text-slate">A day without a tick is closed every week.</p>
        </section>

        <div className="grid gap-8">
          <section className="rounded-xl bg-white p-5 sm:p-6">
            <h2 className="mb-4 text-xl font-bold">Closed days</h2>
            {closedDays.length > 0 && (
              <ul className="mb-5 divide-y divide-fog border-y border-fog">
                {closedDays.map(({ day, reason }) => (
                  <li key={day} className="flex items-center justify-between gap-4 py-2">
                    <span><span className="font-semibold">{formatDate(day)} {day.slice(0, 4)}</span>{reason && <span className="text-slate">, {reason}</span>}</span>
                    {!readOnly && <ActionButton action={openDay.bind(null, day)} look="link" label={`Open again on ${formatDate(day)}`}>Open again</ActionButton>}
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={closeDay} button="Close this day" done="Added" clear readOnly={readOnly} className="grid gap-4 sm:grid-cols-[11rem_1fr]">
              <label className="text-sm font-semibold">
                Date
                <input name="day" type="date" min={today} required className="field mt-1 font-normal" />
              </label>
              <label className="text-sm font-semibold">
                Reason, visible to everyone
                <input name="reason" maxLength={200} className="field mt-1 font-normal" />
              </label>
            </ActionForm>
          </section>

          <section className="rounded-xl bg-white p-5 sm:p-6">
            <h2 className="mb-4 text-xl font-bold">Booking rules</h2>
            <ActionForm action={saveRules} button="Save rules" readOnly={readOnly} className="grid gap-4">
              {rules.map(([name, label, value, min, max]) => (
                <label key={name} className="grid grid-cols-[1fr_6rem] items-center gap-4">
                  {label}
                  <input name={name} type="number" min={min} max={max} defaultValue={value} required className="field" />
                </label>
              ))}
            </ActionForm>
            <p className="mt-4 text-sm text-slate">Bookings that already exist keep their price and their refund rule.</p>
          </section>
        </div>
      </div>
    </>
  )
}
