export const TOPICS = ['history', 'temples', 'museums', 'nature', 'city', 'fun'] as const
export const STAYS = ['simple', 'comfort', 'luxury'] as const
export const RIDES = ['flight', 'train', 'bus', 'car', 'ferry'] as const

export type Topic = (typeof TOPICS)[number]
export type Stay = (typeof STAYS)[number]
export type Ride = (typeof RIDES)[number]
export type Point = { lat: number; lng: number }

export type Sight = Point & { id: string; name: string; kind: string; topic: Topic; minutes: number; fame: number }

/** Everything the planner needs to know about a city. Built on the server from open data. */
export type City = Point & {
  name: string
  country: string
  /** What things cost here compared with the US (1). */
  level: number
  /** Cities that share a number are joined by land, bridge or tunnel. */
  land: number
  /** Countries in the same region have borders you can normally cross by road or rail. */
  region: string
  rail: 'fast' | 'normal' | 'none'
  airport: { code: string; km: number; large: boolean } | null
  sights: Sight[]
}

export type RideOption = { ride: Ride; minutes: number; usd: number; from?: string; to?: string }
