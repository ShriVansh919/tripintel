import type { Plan } from './plan.ts'
import type { Point } from './types.ts'

export type RoutePoint = Point & { name: string; home: boolean }
/** A journey between two points, given by their position in the list. */
export type RouteLine = { from: number; to: number; air: boolean; home: boolean }
export type Route = { points: RoutePoint[]; lines: RouteLine[] }

/** The parts of a plan the globe draws: home first if there is one, then every stop. */
export function routeOf({ legs, stops }: Plan): Route {
  const home = legs.find((leg) => leg.home)?.to
  const cities = [...(home ? [home] : []), ...stops.map((stop) => stop.city)]
  return {
    points: cities.map(({ name, lat, lng }, i) => ({ name, lat, lng, home: !!home && i === 0 })),
    lines: legs.map((leg, i) => ({ from: i, to: leg.home ? 0 : i + 1, air: leg.ride.ride === 'flight', home: leg.home })),
  }
}

/** How long the camera takes to settle before drawing starts, and how long each journey takes to draw. */
export const ROUTE_DELAY_MS = 700
export const legPace = (legs: number) => Math.min(1100, Math.max(420, 5200 / Math.max(1, legs)))
