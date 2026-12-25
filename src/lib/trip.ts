import { z } from 'zod'
import { RIDES, STAYS, TOPICS } from './types.ts'

export const MAX_STOPS = 10
export const MAX_NIGHTS = 30
export const MAX_PEOPLE = 9

export const PlaceRef = z.object({ city: z.string().trim().min(1).max(60), country: z.string().trim().max(60) })

const Stop = PlaceRef.extend({
  nights: z.number().int().min(1).max(MAX_NIGHTS),
  stay: z.enum(STAYS),
  /** How to get here. Null means the best option is picked. */
  ride: z.enum(RIDES).nullable(),
  /** Sight ids for each day. */
  days: z.array(z.array(z.string().regex(/^Q\d{1,12}$/)).max(12)).max(MAX_NIGHTS),
})

/** A trip as it is saved, shared and edited. Prices and routes are worked out from it. */
export const Trip = z.object({
  title: z.string().trim().min(1).max(80),
  origin: PlaceRef.nullable(),
  stops: z.array(Stop).min(1).max(MAX_STOPS),
  rideHome: z.enum(RIDES).nullable(),
  people: z.number().int().min(1).max(MAX_PEOPLE),
  start: z.iso.date().nullable(),
  budget: z.object({ amount: z.number().positive().max(1e12), currency: z.string().regex(/^[A-Z]{3}$/) }).nullable(),
  likes: z.array(z.enum(TOPICS)).max(TOPICS.length),
})

export type PlaceRef = z.infer<typeof PlaceRef>
export type Stop = z.infer<typeof Stop>
export type Trip = z.infer<typeof Trip>

export const keyOf = (place: PlaceRef) => `${place.city}|${place.country}`
