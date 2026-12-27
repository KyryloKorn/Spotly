import type { KeyboardEvent } from 'react'
import type { Spot, SpotState, Zone } from '@/lib/venue'
import { Decor } from './Decor'

export type SpotView = { spot: Spot; state: SpotState | 'mine'; note: string }

const looks: Record<SpotView['state'], { shape: string; text: string }> = {
  free: { shape: 'fill-mint stroke-pine', text: 'fill-ink' },
  taken: { shape: 'stroke-slate/70', text: 'fill-ink' },
  unsuitable: { shape: 'fill-white stroke-slate/50', text: 'fill-slate' },
  mine: { shape: 'fill-pine stroke-pine', text: 'fill-white' },
}

/** Chairs around a table; a desk has one chair on its open side. */
function chairs(spot: Spot, all: Spot[]): { x: number; y: number }[] {
  const { x, y, width, height, seats, type } = spot
  if (type === 'room') return []
  if (type === 'workspace') {
    const deskBelow = all.some((other) => other.x === x && other.y > y && other.y - y < height * 2)
    return [{ x: x + width / 2, y: deskBelow ? y - 13 : y + height + 13 }]
  }
  if (spot.shape === 'round') {
    return [{ x: x - 13, y: y + height / 2 }, { x: x + width + 13, y: y + height / 2 }]
  }
  const perSide = Math.ceil(seats / 2)
  return Array.from({ length: seats }, (_, i) => ({
    x: x + (width * ((i % perSide) + 0.5)) / perSide,
    y: i < perSide ? y - 13 : y + height + 13,
  }))
}

function RoomTable({ spot }: { spot: Spot }) {
  const table = { x: spot.x + 60, y: spot.y + 128, width: spot.width - 120, height: 58 }
  const perSide = spot.seats / 2
  return (
    <g className="fill-white stroke-slate/60" strokeWidth="2">
      {Array.from({ length: spot.seats }, (_, i) => (
        <circle
          key={i} r="9"
          cx={table.x + (table.width * ((i % perSide) + 0.5)) / perSide}
          cy={i < perSide ? table.y - 13 : table.y + table.height + 13}
        />
      ))}
      <rect {...table} rx="8" />
    </g>
  )
}

type Props = {
  zone: Zone
  views: SpotView[]
  selectedId: number | null
  onSelect: (id: number) => void
  className: string
}

export function FloorMap({ zone, views, selectedId, onSelect, className }: Props) {
  const spots = views.map((view) => view.spot)

  return (
    <svg
      viewBox={`-8 -8 ${zone.map_width + 16} ${zone.map_height + 16}`}
      className={`select-none ${className}`}
      role="group"
      aria-label={`Map of the ${zone.name} zone`}
    >
      <defs>
        <pattern id="taken" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="10" height="10" className="fill-fog" />
          <rect width="4" height="10" className="fill-slate/25" />
        </pattern>
      </defs>
      <Decor zone={zone} />

      {views.map(({ spot, state, note }) => {
        const selected = spot.id === selectedId
        const look = looks[state]
        const middle = { x: spot.x + spot.width / 2, y: spot.type === 'room' ? spot.y + 52 : spot.y + spot.height / 2 }
        const fill = selected && state !== 'mine' ? 'fill-sun stroke-ink' : look.shape
        const shape = {
          className: `spot-shape ${fill}`,
          strokeWidth: selected ? 5 : 3,
          strokeDasharray: state === 'unsuitable' && !selected ? '7 6' : undefined,
          fill: state === 'taken' && !selected ? 'url(#taken)' : undefined,
        }
        return (
          <g
            key={spot.id}
            role="button"
            tabIndex={0}
            className="spot"
            data-state={state}
            aria-pressed={selected}
            aria-label={`${spot.name}, ${spot.seats === 1 ? '1 seat' : `${spot.seats} seats`}, ${note}`}
            onClick={() => onSelect(spot.id)}
            onKeyDown={(event: KeyboardEvent) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onSelect(spot.id)
              }
            }}
          >
            {chairs(spot, spots).map((chair) => (
              <circle key={`${chair.x} ${chair.y}`} cx={chair.x} cy={chair.y} r="9" className="fill-white stroke-slate/60" strokeWidth="2" />
            ))}
            {spot.shape === 'round' ? (
              <circle cx={middle.x} cy={middle.y} r={spot.width / 2} {...shape} />
            ) : (
              <rect x={spot.x} y={spot.y} width={spot.width} height={spot.height} rx="10" {...shape} />
            )}
            {spot.type === 'room' && <RoomTable spot={spot} />}
            <text x={middle.x} y={middle.y - 3} textAnchor="middle" fontSize="18" fontWeight="700" className={selected && state !== 'mine' ? 'fill-ink' : look.text}>
              {spot.name}
            </text>
            <text x={middle.x} y={middle.y + 17} textAnchor="middle" fontSize="16" className={selected && state !== 'mine' ? 'fill-ink' : look.text}>
              {state === 'free' ? (spot.seats === 1 ? 'Free' : `${spot.seats} seats`) : note}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
