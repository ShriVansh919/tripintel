import { Trip, type Train } from './trip.ts'
import { RIDES, STAYS, TOPICS } from './types.ts'

const VERSION = 1

/** Packs a trip into text short enough for a link. */
export function encodeTrip(trip: Trip): string {
  const ride = (value: Trip['rideHome']) => (value ? RIDES.indexOf(value) : -1)
  const train = (t: Train | null | undefined) => (t ? [t.number, t.name, t.from, t.to, t.date, t.leave, t.arrive, t.minutes] : 0)
  const packed = [
    VERSION, trip.title, trip.origin && [trip.origin.city, trip.origin.country],
    trip.stops.map((s) => [s.city, s.country, s.nights, STAYS.indexOf(s.stay), ride(s.ride), s.days.map((day) => day.map((id) => Number(id.slice(1)))), ...(s.train ? [train(s.train)] : [])]),
    ride(trip.rideHome), trip.people, trip.start, trip.budget && [trip.budget.amount, trip.budget.currency], trip.likes.map((like) => TOPICS.indexOf(like)), ...(trip.trainHome ? [train(trip.trainHome)] : []),
  ]
  const bytes = new TextEncoder().encode(JSON.stringify(packed))
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

/** Reads a trip from a link. Links can be edited by anyone, so everything is checked. */
export function decodeTrip(text: string): Trip | null {
  if (text.length > 20_000) return null
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0))
    const [version, title, origin, stops, rideHome, people, start, budget, likes, trainHome] = JSON.parse(new TextDecoder().decode(bytes))
    if (version !== VERSION) return null
    const train = (t: unknown) => (Array.isArray(t) ? { number: t[0], name: t[1], from: t[2], to: t[3], date: t[4], leave: t[5], arrive: t[6], minutes: t[7] } : null)
    const result = Trip.safeParse({
      title,
      origin: origin && { city: origin[0], country: origin[1] },
      stops: stops.map(([city, country, nights, stay, ride, days, rail]: [string, string, number, number, number, number[][], unknown]) => ({
        city, country, nights, stay: STAYS[stay], ride: RIDES[ride] ?? null, days: days.map((day) => day.map((id) => `Q${id}`)), ...(rail ? { train: train(rail) } : {}),
      })),
      rideHome: RIDES[rideHome] ?? null, ...(trainHome ? { trainHome: train(trainHome) } : {}), people, start,
      budget: budget && { amount: budget[0], currency: budget[1] },
      likes: likes.map((like: number) => TOPICS[like]),
    })
    return result.success ? result.data : null
  } catch {
    return null
  }
}
