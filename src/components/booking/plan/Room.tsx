import type { Zone } from '@/lib/venue'
import { Box, Drum, paints, Plant, Table } from './Furniture'
import { depth, project, shape, sideWall, windowWall } from './iso'

const wallHeight = 176
const plaster = { top: '#fbf9f5', left: '#f4efe7', right: '#e4dccf', line: '#8d8576' }
const low = { top: '#fbf9f5', left: '#e2dacc', right: '#d6cdbd', line: '#8d8576' }

function Windows({ at }: { at: number[] }) {
  const [width, height, bottom] = [122, 104, 46]
  return (
    <g transform={windowWall(0)}>
      {at.map((x) => (
        <g key={x}>
          <rect x={x} y={-bottom - height} width={width} height={height} fill="#dfe9ea" stroke="#6f7f86" strokeWidth="6" />
          <path d={`M${x + 12} ${-bottom - 8}l44 ${-height + 16}h20l-44 ${height - 16}zM${x + 82} ${-bottom - 8}l28-66v40l-11 26z`} fill="#fff" fillOpacity="0.6" />
          <path d={`M${x + width / 2} ${-bottom}v${-height}M${x} ${-bottom - height * 0.62}h${width}`} stroke="#6f7f86" strokeWidth="4" />
          <rect x={x - 6} y={-bottom} width={width + 12} height="7" fill="#fbf9f5" stroke="#8d8576" />
        </g>
      ))}
    </g>
  )
}

function WallLamp({ x }: { x: number }) {
  const at = project(x, 9, 112)
  return (
    <g stroke="#6b6355" strokeWidth="1.2">
      <circle cx={at.x} cy={at.y + 6} r="17" fill="#ffdf9a" fillOpacity="0.45" stroke="none" />
      <path d={`M${at.x - 7} ${at.y - 4}a7 7 0 0 1 14 0z`} fill="#6d757a" />
      <circle cx={at.x} cy={at.y + 3} r="7" fill="#fff3d0" />
    </g>
  )
}

function Pendant({ x, y }: { x: number; y: number }) {
  const at = project(x, y, 178)
  return (
    <g stroke="#5d6468" strokeWidth="1.2">
      <path d={`M${at.x} ${at.y - 14}v-66`} />
      <path d={`M${at.x - 17} ${at.y}c1-10 8-14 17-14s16 4 17 14z`} fill="#aeb5b8" />
      <ellipse cx={at.x} cy={at.y} rx="17" ry="5" fill="#fff0c4" />
    </g>
  )
}

function Pictures({ x, at }: { x: number; at: number[] }) {
  return (
    <g transform={sideWall(x)}>
      {at.map((y, i) => (
        <g key={y}>
          <rect x={y} y="-134" width="46" height="66" fill="#f7efe2" stroke="#a5805a" strokeWidth="3" />
          <path d={i % 2 ? `M${y + 9} -82c6-22 22-24 28-38` : `M${y + 10} -84h26l-12-34z`} fill="none" stroke="#c39a72" strokeWidth="3" />
        </g>
      ))}
    </g>
  )
}

function Shelf({ x, w, z }: { x: number; w: number; z: number }) {
  return (
    <g>
      <Box x={x} y={0} w={w} d={16} z={z} h={4} paint={paints.wood} />
      {Array.from({ length: Math.floor(w / 27) }, (_, i) => x + w - 14 - i * 27).map((cup, i) => (
        <Drum key={cup} x={cup} y={9} r={5} z={z + 4} h={i % 3 === 1 ? 17 : 11} paint={i % 3 === 1 ? paints.sofa : paints.stone} />
      ))}
    </g>
  )
}

function Counter() {
  return (
    <g>
      <Shelf x={745} w={200} z={128} />
      <Shelf x={745} w={200} z={92} />
      <Box x={890} y={40} w={60} d={110} h={52} paint={paints.wood} />
      <Box x={886} y={36} w={68} d={118} z={52} h={5} paint={paints.stone} />
      <Box x={740} y={40} w={150} d={56} h={52} paint={paints.wood} />
      <Box x={736} y={36} w={152} d={64} z={52} h={5} paint={paints.stone} />
      <Box x={900} y={62} w={40} d={52} z={57} h={32} paint={paints.metal} />
      <Box x={897} y={70} w={5} d={34} z={64} h={12} paint={paints.dark} />
      <Drum x={862} y={64} r={9} z={57} h={18} paint={paints.metal} />
      <Drum x={836} y={64} r={6} z={57} h={10} paint={paints.stone} />
      <Box x={764} y={54} w={30} d={5} z={57} h={22} paint={paints.dark} />
      <Pendant x={910} y={100} />
      <Pendant x={840} y={80} />
      <Pendant x={770} y={80} />
    </g>
  )
}

function Kitchen() {
  return (
    <g>
      <Box x={640} y={370} w={150} d={112} h={46} paint={paints.wood} />
      <Box x={634} y={364} w={162} d={124} z={46} h={5} paint={paints.stone} />
      <Box x={736} y={392} w={38} d={44} z={51} h={30} paint={paints.metal} />
      <Drum x={694} y={410} r={8} z={51} h={14} paint={paints.metal} />
      <Drum x={668} y={440} r={6} z={51} h={9} paint={paints.stone} />
      <Drum x={690} y={452} r={6} z={51} h={9} paint={paints.stone} />
    </g>
  )
}

function Sofa({ y }: { y: number }) {
  return (
    <g>
      <Box x={916} y={y} w={22} d={86} h={44} paint={paints.sofa} />
      <Box x={866} y={y} w={52} d={14} h={32} paint={paints.sofa} />
      <Box x={866} y={y + 14} w={50} d={58} h={20} paint={paints.sofa} />
      <Box x={866} y={y + 72} w={52} d={14} h={32} paint={paints.sofa} />
    </g>
  )
}

function Door({ x }: { x: number }) {
  const [width, height] = [74, 128]
  return (
    <g transform={windowWall(606)} fill="#dcebe6" stroke="#77858b" strokeWidth="4">
      <rect x={x} y={-height} width={width} height={height} fillOpacity="0.45" />
      <path d={`M${x + width / 2} 0v${-height}`} />
      <path d={`M${x + width / 2 - 8} -46v-30M${x + width / 2 + 8} -46v-30`} strokeWidth="3" />
    </g>
  )
}

export type Thing = { key: string; depth: number; node: React.ReactNode }
const thing = (key: string, x: number, y: number, node: React.ReactNode): Thing => ({ key, depth: depth({ x, y }), node })

const interiors: Record<string, { windows: number[]; lamps: number[]; pictures: number[]; door: number; things: Thing[] }> = {
  'Café': {
    windows: [50, 220, 390, 560], lamps: [196, 366, 536], pictures: [290, 360], door: 388,
    things: [
      thing('counter', 845, 70, <Counter />),
      thing('plant-wall', 708, 26, <Plant x={708} y={26} />),
      thing('plant-side', 955, 360, <Plant x={955} y={360} size={1.1} />),
      thing('plant-window', 26, 26, <Plant x={26} y={26} size={0.9} />),
      thing('plant-corner', 958, 562, <Plant x={958} y={562} size={0.9} />),
    ],
  },
  Coworking: {
    windows: [50, 220, 390], lamps: [196, 366, 536], pictures: [350, 420], door: 498,
    things: [
      thing('plant-room', 590, 70, <Plant x={590} y={70} />),
      thing('kitchen', 715, 426, <Kitchen />),
      thing('sofa', 900, 440, <Sofa y={396} />),
      thing('low-table', 840, 540, <Table x={852} y={510} w={50} d={50} round paint={paints.wood} />),
      thing('plant-lounge', 955, 560, <Plant x={955} y={560} />),
      thing('plant-desks', 470, 410, <Plant x={470} y={410} size={1.1} />),
      thing('plant-desks-left', 24, 272, <Plant x={24} y={272} size={0.9} />),
    ],
  },
}

/** Furniture that cannot be booked. It is sorted together with the places by the plan. */
export function thingsIn(zone: Zone): Thing[] {
  return interiors[zone.name]?.things ?? []
}

/** Everything behind the furniture: the floor and the two high walls. */
export function RoomBack({ zone }: { zone: Zone }) {
  const [w, d] = [zone.map_width, zone.map_height]
  const interior = interiors[zone.name]
  return (
    <g>
      <polygon points={shape([-30, -4, -26], [w + 4, -4, -26], [w + 4, d + 34, -26], [-30, d + 34, -26])} fill="#12261f" fillOpacity="0.06" />
      <polygon points={shape([0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0])} fill="#f6f1e8" />
      <Box x={-12} y={-12} w={w + 24} d={12} h={wallHeight} paint={plaster} />
      <Box x={w} y={0} w={12} d={d + 12} h={wallHeight} paint={plaster} />
      {interior && (
        <>
          <Windows at={interior.windows} />
          {interior.lamps.map((x) => <WallLamp key={x} x={x} />)}
          <Pictures x={w} at={interior.pictures} />
        </>
      )}
    </g>
  )
}

/** The low walls in front and the door. */
export function RoomFront({ zone }: { zone: Zone }) {
  const [w, d] = [zone.map_width, zone.map_height]
  const door = interiors[zone.name]?.door
  const sign = door === undefined ? null : project(door + 37, d + 62)
  return (
    <g>
      {door === undefined ? <Box x={-12} y={d} w={w + 12} d={12} h={34} paint={low} /> : (
        <>
          <Box x={door + 74} y={d} w={w - door - 74} d={12} h={34} paint={low} />
          <Door x={door} />
          <Box x={-12} y={d} w={door + 12} d={12} h={34} paint={low} />
        </>
      )}
      <Box x={-12} y={-12} w={12} d={d + 24} h={34} paint={low} />
      {sign && <text x={sign.x + 14} y={sign.y + 8} fontSize="21" textAnchor="start" className="fill-slate">Entrance</text>}
    </g>
  )
}
