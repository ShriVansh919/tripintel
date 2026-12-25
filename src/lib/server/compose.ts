import 'server-only'
import { z } from 'zod'
import { daysBetween } from '../dates.ts'
import { planDays } from '../days.ts'
import { dayStarts, roomFrom } from '../schedule.ts'
import { nearerElsewhere } from '../edits.ts'
import type { Rates } from '../money.ts'
import { arrivalOf, fitBudget, type Book } from '../plan.ts'
import { rideOptions } from '../rides.ts'
import { keyOf, MAX_NIGHTS, MAX_PEOPLE, MAX_STOPS, Trip, type Stop } from '../trip.ts'
import { STAYS, TOPICS, type City, type Topic } from '../types.ts'
import { findCity } from './atlas.ts'

const Place = z.object({ city: z.string().max(80), country: z.string().max(80).nullish().transform((c) => c ?? '') })

/** What the AI is asked for. Optional details that come back wrong are dropped rather than failing the trip. */
export const Outline = z.object({
  title: z.string().trim().min(1).max(80),
  origin: Place.nullish().catch(null),
  stops: z.array(Place.extend({ nights: z.coerce.number().transform((n) => Math.min(MAX_NIGHTS, Math.max(1, Math.round(n) || 1))) })).transform((s) => s.slice(0, MAX_STOPS)),
  people: z.coerce.number().int().min(1).max(MAX_PEOPLE).nullish().catch(null),
  start: z.iso.date().nullish().catch(null),
  budget: z.object({ amount: z.coerce.number().positive(), currency: z.string().trim().toUpperCase().length(3) }).nullish().catch(null),
  likes: z.array(z.string()).nullish().catch(null),
  stay: z.enum(STAYS).nullish().catch(null),
})
export type Outline = z.input<typeof Outline>

/** Turns an outline into a full trip using only real cities and sights. Null if no city was found. */
export function composeTrip(input: Outline, today: string, rates: Rates): { trip: Trip; cities: City[]; missing: string[] } | null {
  const outline = Outline.parse(input)
  const book: Book = {}
  const missing: string[] = []
  const refer = (city: City) => {
    const ref = { city: city.name, country: city.country }
    book[keyOf(ref)] = city
    return ref
  }

  const origin = outline.origin && findCity(outline.origin)
  const likes = (outline.likes ?? []).filter((like): like is Topic => (TOPICS as readonly string[]).includes(like))
  const stops: Stop[] = []
  let unplaced = 0
  for (const { nights, ...ref } of outline.stops) {
    const city = findCity(ref)
    const last = stops.at(-1)
    if (!city) {
      missing.push(ref.city)
      unplaced += nights
    } else if (last && last.city === city.name && last.country === city.country) last.nights = Math.min(MAX_NIGHTS, last.nights + nights)
    else stops.push({ ...refer(city), nights, stay: outline.stay ?? 'comfort', ride: null, days: [] })
  }
  if (!stops.length) return null
  // Keep the trip length right when a place can't be found.
  const last = stops[stops.length - 1]
  last.nights = Math.min(MAX_NIGHTS, last.nights + unplaced)

  const people = outline.people ?? 1
  const ahead = outline.start ? daysBetween(today, outline.start) : -1
  let trip: Trip = {
    title: outline.title, origin: origin ? refer(origin) : null, stops, rideHome: null, people, likes,
    start: outline.start && ahead >= 0 && ahead < 730 ? outline.start : null,
    budget: outline.budget && rates[outline.budget.currency] ? outline.budget : null,
  }

  let from = origin
  stops.forEach((stop, i) => {
    const city = book[keyOf(stop)]
    const ride = from ? rideOptions(from, city, people)[0] : undefined
    const skip = [...stops.flatMap((s) => s.days.flat()), ...nearerElsewhere(trip, i, book)]
    stop.days = planDays(city, stop.nights, likes, ride && dayStarts(arrivalOf({ ride, train: null }), stop.nights).map(roomFrom), skip)
    from = city
  })
  if (trip.budget && !outline.stay) trip = fitBudget(trip, book, trip.budget.amount / rates[trip.budget.currency])
  return { trip: Trip.parse(trip), cities: Object.values(book), missing }
}
