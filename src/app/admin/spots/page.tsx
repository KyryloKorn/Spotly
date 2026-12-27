import { saveSpot } from '@/app/actions/admin'
import { ActionForm } from '@/components/admin/ActionForm'
import { ConflictNote } from '@/components/admin/ConflictNote'
import { Icon } from '@/components/Icon'
import { StatusBadge } from '@/components/StatusBadge'
import { formatMoney } from '@/lib/messages'
import { requireStaff, userClient } from '@/lib/supabase/server'
import { featureNames, features } from '@/lib/venue'

export const metadata = { title: 'Places' }

export default async function AdminSpotsPage() {
  const [viewer, db] = await Promise.all([requireStaff(), userClient()])
  const [{ data: zones }, { data: settings }] = await Promise.all([
    db.from('zones').select('id, name, spots (id, name, type, seats, price_cents, price_type, active, features)')
      .order('position').order('id', { referencedTable: 'spots' }).throwOnError(),
    db.from('settings').select('currency').single().throwOnError(),
  ])

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Places</h1>
      <p className="mt-2 mb-6 text-slate">New prices apply to new bookings only. Open maps change at once.</p>
      <ConflictNote />
      <div className="grid items-start gap-8 lg:grid-cols-2">
        {zones.map((zone) => (
          <section key={zone.id}>
            <h2 className="mb-3 text-xl font-bold">{zone.name}</h2>
            <ul className="divide-y divide-fog overflow-hidden rounded-xl bg-white">
              {zone.spots.map((spot) => (
                <li key={spot.id}>
                  <details>
                    <summary className="flex cursor-pointer items-center gap-4 px-5 py-3 -outline-offset-2 hover:bg-mint/50">
                      <span className="flex-1 font-semibold">{spot.name}</span>
                      {spot.features.length > 0 && (
                        <span className="hidden gap-1.5 text-slate sm:flex">
                          {spot.features.map((feature) => (
                            <span key={feature} title={featureNames[feature]}><Icon name={feature} /><span className="sr-only">{featureNames[feature]}</span></span>
                          ))}
                        </span>
                      )}
                      {!spot.active && <StatusBadge tone="waiting">Switched off</StatusBadge>}
                      <span className="whitespace-nowrap text-slate">{spot.seats === 1 ? '1 seat' : `${spot.seats} seats`}</span>
                      <span className="text-right whitespace-nowrap tabular-nums sm:w-24">
                        {formatMoney(spot.price_cents, settings.currency)}{spot.price_type === 'hourly' && ' / hour'}
                      </span>
                      <span className="text-link">{viewer.role === 'admin' ? 'Edit' : 'View'}</span>
                    </summary>
                    <div className="border-t border-fog bg-paper/50 px-5 py-4">
                      <ActionForm
                        action={saveSpot.bind(null, spot.id)} button="Save" readOnly={viewer.role !== 'admin'}
                        className="grid gap-4 sm:grid-cols-[1fr_6rem_8rem]"
                      >
                        <label className="text-sm font-semibold">
                          Name
                          <input name="name" defaultValue={spot.name} required maxLength={30} className="field mt-1 font-normal" />
                        </label>
                        <label className="text-sm font-semibold">
                          Seats
                          <input name="seats" type="number" min={1} max={50} defaultValue={spot.seats} required className="field mt-1 font-normal" />
                        </label>
                        <label className="text-sm font-semibold">
                          {spot.price_type === 'hourly' ? 'Price per hour, €' : 'Deposit, €'}
                          <input name="price" inputMode="decimal" defaultValue={(spot.price_cents / 100).toString()} required maxLength={8} className="field mt-1 font-normal" />
                        </label>
                        <div role="group" aria-label="Features" className="flex flex-wrap gap-x-6 gap-y-2 sm:col-span-3">
                          {features.map((feature) => (
                            <label key={feature} className="flex items-center gap-2">
                              <input
                                name="features" value={feature} type="checkbox" defaultChecked={spot.features.includes(feature)}
                                className="size-5 accent-pine"
                              />
                              <Icon name={feature} />{featureNames[feature]}
                            </label>
                          ))}
                        </div>
                        <label className="flex items-center gap-3 sm:col-span-3">
                          <input name="active" type="checkbox" defaultChecked={spot.active} className="size-5 accent-pine" />
                          Can be booked. Switch it off during a repair.
                        </label>
                      </ActionForm>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
