import { project, shape, type Point } from './iso'

/** One material: its lit top, the side to the left, the side to the right and the outline. */
export type Paint = { top: string; left: string; right: string; line: string }

export const paints = {
  wood: { top: '#dcb88d', left: '#c79d6d', right: '#ae8558', line: '#7b5d3f' },
  amber: { top: '#f8ca5f', left: '#eab03a', right: '#d39423', line: '#8f600f' },
  grey: { top: '#d8d6d0', left: '#c3c1ba', right: '#aeaca5', line: '#84827b' },
  pale: { top: '#f3f0e9', left: '#ebe7de', right: '#e1dcd1', line: '#bdb7aa' },
  green: { top: '#3b8a6d', left: '#246a52', right: '#0d4f3c', line: '#08352a' },
  seat: { top: '#b98f64', left: '#a27a52', right: '#8c6744', line: '#66492f' },
  office: { top: '#5f7a70', left: '#4d675e', right: '#3f564e', line: '#2a3b35' },
  stone: { top: '#f1ede5', left: '#dcd5c8', right: '#cbc3b4', line: '#9b9283' },
  metal: { top: '#c9ced0', left: '#a9b0b3', right: '#8e9699', line: '#5f676a' },
  dark: { top: '#4b5654', left: '#3b4543', right: '#2f3836', line: '#1f2725' },
  sofa: { top: '#a9c4b5', left: '#8fae9e', right: '#7a9a8a', line: '#55705f' },
  pot: { top: '#e9e4da', left: '#d5cec1', right: '#c2baab', line: '#948b7b' },
} satisfies Record<string, Paint>

type BoxProps = { x: number; y: number; w: number; d: number; z?: number; h: number; paint: Paint }

export function Box({ x, y, w, d, z = 0, h, paint }: BoxProps) {
  const top = z + h
  return (
    <g stroke={paint.line} strokeWidth="1" strokeLinejoin="round">
      <polygon points={shape([x, y, z], [x, y + d, z], [x, y + d, top], [x, y, top])} fill={paint.left} />
      <polygon points={shape([x, y + d, z], [x + w, y + d, z], [x + w, y + d, top], [x, y + d, top])} fill={paint.right} />
      <polygon points={shape([x, y, top], [x + w, y, top], [x + w, y + d, top], [x, y + d, top])} fill={paint.top} />
    </g>
  )
}

/** An upright cylinder. A circle on the floor looks 1.73 times wider than high. */
export function Drum({ x, y, r, z = 0, h, paint }: { x: number; y: number; r: number; z?: number; h: number; paint: Paint }) {
  const foot = project(x, y, z)
  const head = project(x, y, z + h)
  const rx = Math.round(r * 12.247) / 10
  const ry = Math.round(r * 7.071) / 10
  return (
    <g stroke={paint.line} strokeWidth="1">
      <path d={`M${foot.x - rx} ${head.y}V${foot.y}A${rx} ${ry} 0 0 0 ${foot.x + rx} ${foot.y}V${head.y}Z`} fill={paint.right} />
      <ellipse cx={head.x} cy={head.y} rx={rx} ry={ry} fill={paint.top} />
    </g>
  )
}

function Legs({ at, h, paint, width = 4 }: { at: [x: number, y: number][]; h: number; paint: Paint; width?: number }) {
  const d = at.map(([x, y]) => {
    const foot = project(x, y)
    return `M${foot.x} ${foot.y}v${-h}`
  }).join('')
  return (
    <>
      <path d={d} stroke={paint.line} strokeWidth={width + 1.5} />
      <path d={d} stroke={paint.right} strokeWidth={width - 0.5} />
    </>
  )
}

const corners = (x: number, y: number, w: number, d: number, inset: number): [number, number][] => [
  [x + w - inset, y + inset], [x + inset, y + inset], [x + w - inset, y + d - inset], [x + inset, y + d - inset],
]

/** The side of the table on which the chair stands. Its back is always away from the table. */
export type Side = 'back' | 'front' | 'left' | 'right'
export type Seat = Point & { side: Side }

export function Chair({ x, y, side, paint }: Seat & { paint: Paint }) {
  const size = 28
  const [x0, y0] = [x - size / 2, y - size / 2]
  const rest = {
    back: <Box x={x0} y={y0} w={size} d={4} z={24} h={30} paint={paint} />,
    right: <Box x={x0 + size - 4} y={y0} w={4} d={size} z={24} h={30} paint={paint} />,
    front: <Box x={x0} y={y0 + size - 4} w={size} d={4} z={24} h={30} paint={paint} />,
    left: <Box x={x0} y={y0} w={4} d={size} z={24} h={30} paint={paint} />,
  }[side]
  const behind = side === 'back' || side === 'right'
  return (
    <g>
      <Legs at={corners(x0, y0, size, size, 3)} h={21} paint={paint} width={3} />
      {behind && rest}
      <Box x={x0} y={y0} w={size} d={size} z={20} h={4} paint={paint} />
      {!behind && rest}
    </g>
  )
}

export function Table({ x, y, w, d, round, paint }: { x: number; y: number; w: number; d: number; round: boolean; paint: Paint }) {
  if (round) {
    const center = { x: x + w / 2, y: y + d / 2 }
    return (
      <g>
        <Drum {...center} r={w / 5} h={3} paint={paint} />
        <Legs at={[[center.x, center.y]]} h={40} paint={paint} width={8} />
        <Drum {...center} r={w / 2} z={38} h={5} paint={paint} />
      </g>
    )
  }
  return (
    <g>
      <Legs at={corners(x, y, w, d, 7)} h={38} paint={paint} width={6} />
      <Box x={x} y={y} w={w} d={d} z={38} h={5} paint={paint} />
    </g>
  )
}

/** A screen on a desk, turned to the chair in front of or behind the desk. */
export function Screen({ x, y, faded }: Point & { faded: boolean }) {
  const metal = faded ? paints.grey : paints.metal
  return (
    <g>
      <Box x={x - 7} y={y - 5} w={14} d={10} z={43} h={2} paint={metal} />
      <Box x={x - 2} y={y - 1} w={4} d={2} z={45} h={8} paint={metal} />
      <Box x={x - 23} y={y - 2} w={46} d={4} z={51} h={27} paint={faded ? paints.grey : paints.dark} />
    </g>
  )
}

const leaves = [
  [0, -58, 0], [-17, -46, -32], [17, -46, 32], [-26, -28, -58], [26, -28, 58], [-9, -54, -14], [10, -52, 16],
] as const

export function Plant({ x, y, size = 1 }: Point & { size?: number }) {
  const { x: px, y: py } = project(x, y, 26 * size)
  return (
    <g>
      <Drum x={x} y={y} r={13 * size} h={26 * size} paint={paints.pot} />
      <g transform={`translate(${px} ${py}) scale(${size})`} stroke="#2f5b45" strokeWidth="1">
        {leaves.map(([tx, ty, turn], i) => (
          <path
            key={turn} transform={`translate(${tx / 2} ${ty / 2}) rotate(${turn})`}
            d="M0 24C-13 8-11-14 0-30C11-14 13 8 0 24Z" fill={i % 2 ? '#6f9f7f' : '#5a8b6c'}
          />
        ))}
      </g>
    </g>
  )
}
