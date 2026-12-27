import type { ReactNode } from 'react'
import { Icon } from '@/components/Icon'
import { formatMoney } from '@/lib/messages'
import { featureNames, type Spot } from '@/lib/venue'
import { SpotPicture } from './plan/FloorPlan'
import type { Look } from './plan/SpotModel'

export const seatsText = (spot: Spot) => (spot.seats === 1 ? '1 seat' : `${spot.seats} seats`)
export const priceText = (spot: Spot, currency: string) => (
  `${formatMoney(spot.price_cents, currency)} ${spot.price_type === 'hourly' ? 'per hour' : 'deposit'}`
)

/** Picture, name, price and what the place offers. The same in every card. */
export function SpotSummary({ spot, all, currency, look, badge }: {
  spot: Spot; all: Spot[]; currency: string; look?: Look; badge?: ReactNode
}) {
  return (
    <div className="flex gap-3">
      <SpotPicture spot={spot} all={all} look={look} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold">{spot.name} <span className="font-normal text-slate">({seatsText(spot)})</span></h3>
          {badge}
        </div>
        <p className="text-sm text-slate">{priceText(spot, currency)}</p>
        {spot.features.length > 0 && (
          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate">
            {spot.features.map((feature) => (
              <li key={feature} className="flex items-center gap-1"><Icon name={feature} className="size-3.5" />{featureNames[feature]}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

type Props = {
  spot: Spot
  all: Spot[]
  currency: string
  freeUntil: string
  button: string
  onChoose: () => void
  onHover: (id: number | null) => void
}

export function SpotCard({ spot, all, currency, freeUntil, button, onChoose, onHover }: Props) {
  return (
    <li
      className="rounded-xl border border-fog bg-white p-3 transition-colors hover:border-pine/50"
      onPointerEnter={(event) => event.pointerType === 'mouse' && onHover(spot.id)} onPointerLeave={() => onHover(null)}
    >
      <SpotSummary spot={spot} all={all} currency={currency} />
      <div className="mt-2.5 flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-sm text-slate"><Icon name="clock" />{freeUntil}</span>
        <button type="button" onClick={onChoose} aria-label={`${button} ${spot.name}`} className="button h-9 px-4 text-sm">{button}</button>
      </div>
    </li>
  )
}
