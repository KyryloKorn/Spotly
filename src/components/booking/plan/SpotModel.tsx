import { memo } from 'react'
import type { Spot, SpotState } from '@/lib/venue'
import { Box, Chair, paints, Screen, Table, type Paint, type Seat } from './Furniture'
import { floorPlane, project, shape } from './iso'

type State = SpotState | 'mine'
export type Look = State | 'chosen'

const looks: Record<Look, { table: Paint; chair: Paint | null; patch: string; badge: string; text: string }> = {
  free: { table: paints.wood, chair: null, patch: 'fill-mint/60 stroke-pine/45', badge: 'fill-white stroke-pine/50', text: 'fill-ink' },
  taken: { table: paints.grey, chair: paints.grey, patch: 'fill-slate/20 stroke-slate/40', badge: 'fill-fog stroke-slate/60', text: 'fill-slate' },
  unsuitable: { table: paints.pale, chair: paints.pale, patch: 'fill-none stroke-slate/50', badge: 'fill-white stroke-slate/50', text: 'fill-slate' },
  chosen: { table: paints.amber, chair: paints.amber, patch: 'fill-sun/30 stroke-sun', badge: 'fill-sun stroke-ink/60', text: 'fill-ink' },
  mine: { table: paints.green, chair: paints.green, patch: 'fill-pine/20 stroke-pine', badge: 'fill-pine stroke-pine', text: 'fill-white' },
}

/** A desk has its chair on the open side, so two rows of desks can stand back to back. */
function deskSide(spot: Spot, all: Spot[]): 'back' | 'front' {
  return all.some((other) => other.x === spot.x && other.y > spot.y && other.y - spot.y < spot.height * 2) ? 'back' : 'front'
}

function seatsOf({ x, y, width, height, seats, shape: outline }: Spot): Seat[] {
  if (outline === 'round') {
    const middle = y + height / 2
    return [{ x: x + width + 12, y: middle, side: 'right' }, { x: x - 12, y: middle, side: 'left' }]
  }
  const perSide = Math.ceil(seats / 2)
  return Array.from({ length: seats }, (_, i) => {
    const back = i < perSide
    // From right to left, because the left ones are nearer to the viewer.
    const place = x + (width * (perSide - (i % perSide) - 0.5)) / perSide
    return { x: place, y: back ? y - 12 : y + height + 12, side: back ? 'back' : 'front' }
  })
}

function Set({ seats, chair, children }: { seats: Seat[]; chair: Paint; children: React.ReactNode }) {
  const behind = seats.filter(({ side }) => side === 'back' || side === 'right')
  const before = seats.filter(({ side }) => side === 'front' || side === 'left')
  return (
    <>
      {behind.map((seat) => <Chair key={`${seat.x} ${seat.y}`} {...seat} paint={chair} />)}
      {children}
      {before.map((seat) => <Chair key={`${seat.x} ${seat.y}`} {...seat} paint={chair} />)}
    </>
  )
}

function Glass({ from, to }: { from: [number, number]; to: [number, number] }) {
  return (
    <polygon
      points={shape([...from, 0], [...to, 0], [...to, 96], [...from, 96])}
      fill="#dcebe6" fillOpacity="0.38" stroke="#7f9a90" strokeWidth="2" strokeLinejoin="round"
    />
  )
}

function Room({ spot, look }: { spot: Spot; look: Look }) {
  const { x, y, width: w, height: d, seats } = spot
  const { table, chair } = looks[look]
  const inner: Spot = { ...spot, x: x + 60, y: y + 90, width: w - 120, height: 62, shape: 'rect', seats }
  const door = y + d * 0.35
  return (
    <>
      <Glass from={[x, y]} to={[x + w, y]} />
      <Glass from={[x + w, y]} to={[x + w, y + d]} />
      <Set seats={seatsOf(inner)} chair={chair ?? paints.office}>
        <Table x={inner.x} y={inner.y} w={inner.width} d={inner.height} round={false} paint={table} />
      </Set>
      <Glass from={[x, y]} to={[x, door]} />
      <Glass from={[x, door + 62]} to={[x, y + d]} />
      <Glass from={[x, y + d]} to={[x + w, y + d]} />
    </>
  )
}

function Patch({ spot, look, side }: { spot: Spot; look: Look; side: 'back' | 'front' }) {
  const { x, y, width: w, height: d, type } = spot
  const style = {
    className: `spot-patch ${looks[look].patch}`, strokeWidth: look === 'chosen' ? 3 : 1.5,
    strokeDasharray: look === 'unsuitable' ? '7 6' : undefined, pointerEvents: 'all' as const,
  }
  if (type === 'room') return <rect x={x} y={y} width={w} height={d} rx="6" {...style} />
  if (type === 'workspace') return <rect x={x - 7} y={side === 'back' ? y - 34 : y} width={w + 14} height={d + 34} rx="14" {...style} />
  return <ellipse cx={x + w / 2} cy={y + d / 2} rx={w / 2 + 34} ry={d / 2 + 34} {...style} />
}

/** Everything that belongs to one place, drawn in the colours of its state. */
export const SpotModel = memo(function SpotModel({ spot, all, look }: { spot: Spot; all: Spot[]; look: Look }) {
  const side = deskSide(spot, all)
  const { table, chair } = looks[look]
  const { x, y, width: w, height: d } = spot
  return (
    <>
      <g transform={floorPlane}><Patch spot={spot} look={look} side={side} /></g>
      {spot.type === 'room' && <Room spot={spot} look={look} />}
      {spot.type === 'table' && (
        <Set seats={seatsOf(spot)} chair={chair ?? paints.seat}>
          <Table x={x} y={y} w={w} d={d} round={spot.shape === 'round'} paint={table} />
        </Set>
      )}
      {spot.type === 'workspace' && (
        <Set seats={[{ x: x + w / 2, y: side === 'back' ? y - 12 : y + d + 12, side }]} chair={chair ?? paints.office}>
          <Table x={x} y={y} w={w} d={d} round={false} paint={table} />
          <Screen x={x + w / 2 + 12} y={side === 'back' ? y + d - 14 : y + 14} faded={look === 'taken' || look === 'unsuitable'} />
          <Box x={x + 10} y={y + d / 2 - 8} w={14} d={18} z={43} h={2} paint={paints.stone} />
        </Set>
      )}
    </>
  )
})

/** The number of the place, or its whole name when it has no number. */
export function Badge({ spot, look }: { spot: Spot; look: Look }) {
  const text = /\d+$/.exec(spot.name)?.[0] ?? spot.name
  const at = project(spot.x + spot.width / 2 - (spot.type === 'workspace' ? 26 : 0), spot.y + spot.height / 2, 46)
  const width = Math.max(36, text.length * 11 + 16)
  const { badge, text: ink } = looks[look]
  return (
    <g>
      <rect
        x={at.x - width / 2} y={at.y - 18} width={width} height="36" rx="18" className={badge} strokeWidth="1.5"
        strokeDasharray={look === 'unsuitable' ? '4 3' : undefined}
      />
      <text x={at.x} y={at.y + 7} textAnchor="middle" fontSize="20" fontWeight="700" className={ink}>{text}</text>
      {look === 'taken' && <path d={`M${at.x - 12} ${at.y + 10}l24-20`} className="stroke-slate" strokeWidth="2" />}
    </g>
  )
}
