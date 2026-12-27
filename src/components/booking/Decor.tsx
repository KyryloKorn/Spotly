import type { Zone } from '@/lib/venue'

const label = { fontSize: 17, fontWeight: 600, textAnchor: 'middle', className: 'fill-slate' } as const

function Plant({ x, y }: { x: number; y: number }) {
  return (
    <g className="fill-pine/25">
      {[0, 60, 120].map((angle) => (
        <ellipse key={angle} cx={x} cy={y} rx="22" ry="8" transform={`rotate(${angle} ${x} ${y})`} />
      ))}
      <circle cx={x} cy={y} r="6" className="fill-pine/50" />
    </g>
  )
}

function Windows({ from, to }: { from: number; to: number }) {
  const width = 130
  const count = Math.floor((to - from) / (width + 20))
  return Array.from({ length: count }, (_, i) => (
    <rect key={i} x={from + i * (width + 20)} y="-5" width={width} height="10" className="fill-white stroke-pine" strokeWidth="2" />
  ))
}

function Entrance({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y - 6} width="70" height="12" className="fill-paper" />
      <path d={`M${x} ${y - 4} v-66 a70 70 0 0 1 70 66`} className="fill-none stroke-slate/60" strokeWidth="2" strokeDasharray="5 5" />
      <text x={x + 78} y={y - 16} {...label} textAnchor="start">Entrance</text>
    </g>
  )
}

function Cafe() {
  return (
    <>
      <Windows from={40} to={700} />
      <path d="M740 40 h210 v110 h-60 v-50 h-150 z" className="fill-ink" strokeLinejoin="round" />
      <text x="845" y="77" {...label} className="fill-white">Counter</text>
      <Plant x={45} y={555} />
      <Plant x={955} y={350} />
      <Entrance x={390} y={600} />
    </>
  )
}

function Coworking() {
  return (
    <>
      <Windows from={40} to={560} />
      <rect x="640" y="370" width="150" height="120" rx="10" className="fill-ink" />
      <text x="715" y="436" {...label} className="fill-white">Kitchen</text>
      <rect x="835" y="380" width="105" height="44" rx="20" className="fill-pine/20" />
      <rect x="835" y="446" width="105" height="44" rx="20" className="fill-pine/20" />
      <text x="887" y="518" {...label}>Lounge</text>
      <Plant x={575} y={95} />
      <Plant x={480} y={410} />
      <Entrance x={500} y={600} />
    </>
  )
}

/** Walls and furniture that cannot be booked. A zone without its own drawing gets only walls. */
export function Decor({ zone }: { zone: Zone }) {
  return (
    <g aria-hidden="true">
      <rect width={zone.map_width} height={zone.map_height} rx="6" className="fill-white stroke-ink" strokeWidth="8" />
      {zone.name === 'Café' && <Cafe />}
      {zone.name === 'Coworking' && <Coworking />}
    </g>
  )
}
