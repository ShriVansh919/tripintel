import type { Point } from './types.ts'

const RADIUS = 6371
const rad = (degrees: number) => (degrees * Math.PI) / 180

/** Distance along the ground, in km. */
export function km(a: Point, b: Point) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 2 * RADIUS * Math.asin(Math.min(1, Math.sqrt(h)))
}

export const pathLength = (path: Point[]) => path.reduce((sum, point, i) => sum + (i ? km(path[i - 1], point) : 0), 0)

function nearestNext<T extends Point>(points: T[], first: number): T[] {
  const left = [...points]
  const path = left.splice(first, 1)
  while (left.length) {
    const here = path[path.length - 1]
    let next = 0
    for (let i = 1; i < left.length; i++) if (km(here, left[i]) < km(here, left[next])) next = i
    path.push(...left.splice(next, 1))
  }
  return path
}

/** A short way around: tries every place as the start and always goes to the nearest one left. */
export function walkingOrder<T extends Point>(points: T[]): T[] {
  let best = nearestNext(points, 0)
  for (let first = 1; first < points.length; first++) {
    const path = nearestNext(points, first)
    if (pathLength(path) < pathLength(best) - 1e-6) best = path
  }
  return best
}
