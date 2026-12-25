import { planDays } from './days.ts'
import { km, walkingOrder } from './geo.ts'
import { arrivalOf, buildPlan, type Book } from './plan.ts'
import { dayStarts, roomFrom } from './schedule.ts'
import { keyOf, MAX_NIGHTS, MAX_STOPS, type PlaceRef, type Stop, type Train, type Trip } from './trip.ts'

const changeStop = (trip: Trip, index: number, change: (stop: Stop) => Stop): Trip => ({
  ...trip,
  stops: trip.stops.map((stop, i) => (i === index ? change(stop) : stop)),
})

/** Uses a new list of stops, and forgets transport choices for journeys that no longer exist. */
function reroute(trip: Trip, stops: Stop[]): Trip {
  const before = new Map(trip.stops.map((stop, i) => [stop, trip.stops[i - 1]]))
  const lastChanged = trip.stops.at(-1) !== stops.at(-1)
  return {
    ...trip,
    stops: stops.map((stop, i) => (before.has(stop) && before.get(stop) === stops[i - 1] ? stop : { ...stop, ride: null, train: null })),
    rideHome: lastChanged ? null : trip.rideHome,
    trainHome: lastChanged ? null : trip.trainHome,
  }
}

/** Sights near this stop that are closer to another stop, so they belong to that one. */
export function nearerElsewhere(trip: Trip, index: number, book: Book): string[] {
  const city = book[keyOf(trip.stops[index])]
  const others = trip.stops.flatMap((stop, i) => (i !== index && keyOf(stop) !== keyOf(trip.stops[index]) && book[keyOf(stop)]) || [])
  return city.sights.filter((s) => others.some((other) => km(s, other) < km(s, city))).map((s) => s.id)
}

const planned = (trip: Trip) => trip.stops.flatMap((stop) => stop.days.flat())

/** Extra nights get new sights; fewer nights drop the last days. */
export function setNights(trip: Trip, index: number, nights: number, book: Book): Trip {
  if (nights < 1 || nights > MAX_NIGHTS) return trip
  return changeStop(trip, index, (stop) => {
    const extra = nights - stop.nights
    const city = book[keyOf(stop)]
    if (extra <= 0 || !city) return { ...stop, nights, days: stop.days.slice(0, nights) }
    const skip = [...planned(trip), ...nearerElsewhere(trip, index, book)]
    const days = [...Array.from({ length: stop.nights }, (_, i) => stop.days[i] ?? []), ...planDays(city, extra, trip.likes, undefined, skip)]
    return { ...stop, nights, days }
  })
}

export const setStay = (trip: Trip, index: number, stay: Stop['stay']) => changeStop(trip, index, (stop) => ({ ...stop, stay }))

/** Sets the ride for a journey. The journey after the last stop is the one home. */
export const setRide = (trip: Trip, index: number, ride: Stop['ride']): Trip =>
  index >= trip.stops.length ? { ...trip, rideHome: ride, trainHome: null } : changeStop(trip, index, (stop) => ({ ...stop, ride, train: null }))

/** Takes a real train, and plans the days after it around the time it arrives. */
export function setTrain(trip: Trip, index: number, train: Train, book: Book): Trip {
  if (index >= trip.stops.length) return { ...trip, rideHome: 'train', trainHome: train }
  const next = changeStop(trip, index, (stop) => ({ ...stop, ride: 'train', train }))
  const leg = buildPlan(next, book)?.legs[trip.origin ? index : index - 1]
  if (!leg) return next
  const { nights } = next.stops[index]
  const room = dayStarts(arrivalOf(leg), nights).map(roomFrom)
  const skip = [...next.stops.flatMap((stop, i) => (i === index ? [] : stop.days.flat())), ...nearerElsewhere(next, index, book)]
  return changeStop(next, index, (stop) => ({ ...stop, days: planDays(book[keyOf(stop)], nights, trip.likes, room, skip) }))
}

/** Changes where the trip starts and ends. */
export const setOrigin = (trip: Trip, origin: PlaceRef | null): Trip => ({
  ...trip, origin, rideHome: null, trainHome: null, stops: trip.stops.map((stop, i) => (i ? stop : { ...stop, ride: null, train: null })),
})

export function removeStop(trip: Trip, index: number): Trip {
  return trip.stops.length > 1 ? reroute(trip, trip.stops.filter((_, i) => i !== index)) : trip
}

export function moveStop(trip: Trip, index: number, by: -1 | 1): Trip {
  const target = index + by
  if (target < 0 || target >= trip.stops.length) return trip
  const stops = [...trip.stops]
  ;[stops[index], stops[target]] = [stops[target], stops[index]]
  return reroute(trip, stops)
}

/** Adds a city where it causes the smallest detour. Returns the trip and where the city went. */
export function addStop(trip: Trip, place: PlaceRef, book: Book, nights = 2): { trip: Trip; index: number } {
  const city = book[keyOf(place)]
  if (!city || trip.stops.length >= MAX_STOPS) return { trip, index: -1 }
  const home = trip.origin && book[keyOf(trip.origin)]
  const cities = trip.stops.map((stop) => book[keyOf(stop)])
  let index = 0
  let least = Infinity
  for (let i = 0; i <= cities.length; i++) {
    const before = cities[i - 1] ?? home
    const after = cities[i] ?? home
    const detour = (before ? km(before, city) : 0) + (after ? km(city, after) : 0) - (before && after ? km(before, after) : 0)
    if (detour < least) [index, least] = [i, detour]
  }
  const stay = (trip.stops[index - 1] ?? trip.stops[index]).stay
  const stop: Stop = { ...place, nights, stay, ride: null, days: [] }
  const next = reroute(trip, trip.stops.toSpliced(index, 0, stop))
  const days = planDays(city, nights, trip.likes, undefined, [...planned(trip), ...nearerElsewhere(next, index, book)])
  return { trip: changeStop(next, index, (added) => ({ ...added, days })), index }
}

export const removeSight = (trip: Trip, index: number, id: string) =>
  changeStop(trip, index, (stop) => ({ ...stop, days: stop.days.map((day) => day.filter((other) => other !== id)) }))

export function addSight(trip: Trip, index: number, day: number, id: string, book: Book): Trip {
  return changeStop(trip, index, (stop) => {
    if (stop.days.flat().includes(id)) return stop
    const sights = new Map(book[keyOf(stop)]?.sights.map((s) => [s.id, s]))
    const days = Array.from({ length: stop.nights }, (_, i) => stop.days[i] ?? [])
    days[day] = walkingOrder([...days[day], id].flatMap((sight) => sights.get(sight) ?? [])).map((s) => s.id)
    return { ...stop, days }
  })
}
