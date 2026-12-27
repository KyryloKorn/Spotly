// The room seen from above at an angle. The plan of a zone is turned by 45 degrees: x runs up to
// the right along the windows, y runs down to the right, z is the height.
const across = 0.866
const down = 0.5

const round = (value: number) => Math.round(value * 10) / 10

export type Point = { x: number; y: number }

export function project(x: number, y: number, z = 0): Point {
  return { x: round((x + y) * across), y: round((y - x) * down - z) }
}

export function shape(...points: [x: number, y: number, z: number][]): string {
  return points.map(([x, y, z]) => {
    const point = project(x, y, z)
    return `${point.x},${point.y}`
  }).join(' ')
}

/** Things nearer to the viewer are drawn later. */
export function depth({ x, y }: Point): number {
  return y - x
}

/** Flat drawings keep the coordinates of the plan and are only leaned onto the floor. */
export const floorPlane = `matrix(${across} ${-down} ${across} ${down} 0 0)`

/** The wall with the windows, drawn in x and height. Heights are negative, as everywhere in SVG. */
export function windowWall(y: number): string {
  return `matrix(${across} ${-down} 0 1 ${round(y * across)} ${round(y * down)})`
}

/** The wall on the right, drawn in y and height. */
export function sideWall(x: number): string {
  return `matrix(${across} ${down} 0 1 ${round(x * across)} ${round(-x * down)})`
}
