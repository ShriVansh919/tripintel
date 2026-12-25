import 'server-only'
import { buildPlan, fitBudget, type Book } from '../plan.ts'
import { keyOf, type Trip } from '../trip.ts'
import type { City, Topic } from '../types.ts'
import { placesWithin } from './atlas.ts'

export type Reachable = { city: string; country: string; lat: number; lng: number; usd: number; ride: Trip['rideHome']; minutes: number; stay: Trip['stops'][number]['stay']; best: string[]; ids: string[] }

const SHOWN = 14
/** One way, so the way there and back never eats the whole trip. */
const longestRide = (nights: number) => Math.min(20, 3.5 + nights * 2.2) * 60

/** Where a group can go and come back from, for this many nights and this much money. */
export function whereTo(from: City, nights: number, people: number, usd: number, topic: Topic | null): Reachable[] {
  const origin = { city: from.name, country: from.country }
  const most = longestRide(nights)
  const distance = Math.min(9000, nights <= 1 ? 350 : nights <= 3 ? 1500 : nights * 900)
  const found: Reachable[] = []
  for (const { city, best, ids } of placesWithin(from, distance, topic, 160)) {
    const ref = { city: city.name, country: city.country }
    const book: Book = { [keyOf(origin)]: from, [keyOf(ref)]: city }
    const trip: Trip = { title: city.name, origin, stops: [{ ...ref, nights, stay: 'simple', ride: null, days: [] }], rideHome: null, people, start: null, budget: null, likes: [] }
    const fitted = fitBudget(trip, book, usd)
    const plan = buildPlan(fitted, book)
    const there = plan?.legs[0].ride
    if (!plan || !there || plan.costs.total > usd || there.minutes > most) continue
    found.push({ ...ref, lat: city.lat, lng: city.lng, usd: plan.costs.total, ride: there.ride, minutes: there.minutes, stay: fitted.stops[0].stay, best, ids })
    if (found.length === SHOWN) break
  }
  return found
}
