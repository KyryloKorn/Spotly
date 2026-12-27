import { useMemo, type KeyboardEvent } from 'react'
import type { Spot, Zone } from '@/lib/venue'
import type { SpotView } from '../FloorMap'
import { depth, project } from './iso'
import { RoomBack, RoomFront, thingsIn, type Thing } from './Room'
import { Badge, SpotModel, type Look } from './SpotModel'

export type Tip = { title: string; state: string; time: string | null; price: string }

type Props = {
  zone: Zone
  views: SpotView[]
  selectedId: number | null
  hoveredId: number | null
  onSelect: (id: number) => void
  onHover: (id: number | null) => void
  tipFor: (view: SpotView) => Tip
  className: string
}

const dots: Record<Look, string> = {
  free: 'fill-pine', chosen: 'fill-sun', taken: 'fill-slate', unsuitable: 'fill-white stroke-slate', mine: 'fill-pine',
}

function TipCard({ spot, look, tip, zone }: { spot: Spot; look: Look; tip: Tip; zone: Zone }) {
  const at = project(spot.x + spot.width / 2, spot.y + spot.height / 2, spot.type === 'workspace' ? 96 : 78)
  const width = Math.max(236, tip.title.length * 11 + 40)
  const height = tip.time ? 130 : 102
  const right = project(zone.map_width, zone.map_height).x
  const x = Math.min(Math.max(at.x - width / 2, 0), right - width)
  const y = at.y - height
  return (
    <g pointerEvents="none" aria-hidden="true" fontSize="19">
      <path d={`M${at.x - 9} ${at.y - 1}h18l-9 10z`} className="fill-white" />
      <rect x={x} y={y + 3} width={width} height={height} rx="12" fill="#12261f" fillOpacity="0.12" />
      <rect x={x} y={y} width={width} height={height} rx="12" className="fill-white" />
      <text x={x + 18} y={y + 32} fontSize="21" fontWeight="700" className="fill-ink">{tip.title}</text>
      <circle cx={x + 24} cy={y + 55} r="5.5" className={dots[look]} />
      <text x={x + 38} y={y + 61} className="fill-ink" fontWeight="600">{tip.state}</text>
      {tip.time && <text x={x + 18} y={y + 89} className="fill-slate">{tip.time}</text>}
      <text x={x + 18} y={y + height - 14} className="fill-ink">{tip.price}</text>
    </g>
  )
}

/** The zone as a room seen from above. Places keep the positions of the flat map. */
export function FloorPlan({ zone, views, selectedId, hoveredId, onSelect, onHover, tipFor, className }: Props) {
  // The models are drawn again only when the place itself changes, not on every movement of the mouse.
  const spotsKey = views[0]?.spot
  const all = useMemo(() => views.map(({ spot }) => spot), [spotsKey, views.length])
  const lookOf = ({ spot, state }: SpotView): Look => (spot.id === selectedId && state === 'free' ? 'chosen' : state)

  const places = views.map((view): Thing => {
    const { spot, note } = view
    const look = lookOf(view)
    const selected = spot.id === selectedId
    return {
      key: `spot-${spot.id}`,
      depth: depth({ x: spot.x + spot.width / 2, y: spot.y + spot.height / 2 }),
      node: (
        <g
          role="button" tabIndex={0} className="spot" data-state={look} data-lit={selected || spot.id === hoveredId || undefined}
          aria-pressed={selected}
          aria-label={`${spot.name}, ${spot.seats === 1 ? '1 seat' : `${spot.seats} seats`}, ${note}`}
          onClick={() => onSelect(spot.id)}
          onPointerEnter={(event) => event.pointerType === 'mouse' && onHover(spot.id)}
          onPointerLeave={() => onHover(null)}
          onFocus={() => onHover(spot.id)}
          onBlur={() => onHover(null)}
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onSelect(spot.id)
            }
          }}
        >
          <SpotModel spot={spot} all={all} look={look} />
          <Badge spot={spot} look={look} />
        </g>
      ),
    }
  })
  const things = [...thingsIn(zone), ...places].sort((a, b) => a.depth - b.depth)
  const pointed = views.find(({ spot }) => spot.id === (hoveredId ?? selectedId))

  const [left, right] = [project(-12, -12).x, project(zone.map_width + 12, zone.map_height + 12).x]
  const [top, bottom] = [project(zone.map_width + 12, -12, 176).y, project(-12, zone.map_height + 12).y]
  return (
    <svg
      viewBox={`${left - 14} ${top - 34} ${right - left + 28} ${bottom - top + 64}`}
      className={`select-none ${className}`} role="group" aria-label={`Plan of the ${zone.name} zone`}
    >
      <g aria-hidden="true"><RoomBack zone={zone} /></g>
      {things.map(({ key, node }) => <g key={key} aria-hidden={key.startsWith('spot-') ? undefined : true}>{node}</g>)}
      <g aria-hidden="true" pointerEvents="none"><RoomFront zone={zone} /></g>
      {pointed && <TipCard spot={pointed.spot} look={lookOf(pointed)} tip={tipFor(pointed)} zone={zone} />}
    </svg>
  )
}

/** A small picture of one place, cut out of the same drawing. */
export function SpotPicture({ spot, all, look = 'free' }: { spot: Spot; all: Spot[]; look?: Look }) {
  const center = project(spot.x + spot.width / 2, spot.y + spot.height / 2, 22)
  const size = Math.max(spot.width + spot.height, 150) * 1.05
  return (
    <svg
      viewBox={`${Math.round(center.x - size / 2)} ${Math.round(center.y - size / 2)} ${Math.round(size)} ${Math.round(size)}`}
      className="size-16 shrink-0 rounded-lg bg-[#efe8dc]" aria-hidden="true"
    >
      <SpotModel spot={spot} all={all} look={look} />
    </svg>
  )
}
