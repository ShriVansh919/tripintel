import { addDays } from './dates.ts'
import { pickRide, rideOptions, trainFare } from './rides.ts'
import { dayStarts } from './schedule.ts'
import { keyOf, type Stop, type Train, type Trip } from './trip.ts'
import { STAYS, type City, type RideOption, type Sight, type Stay } from './types.ts'

/** Cities by `keyOf`. */
export type Book = Record<string, City>
export type Leg = { from: City; to: City; options: RideOption[]; ride: RideOption; home: boolean; date: string | null; train: Train | null }
export type PlannedDay = { number: number; date: string | null; sights: Sight[]; start: number | null }
export type PlannedStop = { stop: Stop; city: City; days: PlannedDay[]; arrive: string | null; leave: string | null }
export type Costs = { travel: number; stays: number; food: number; around: number; total: number }
export type Plan = { legs: Leg[]; stops: PlannedStop[]; costs: Costs; nights: number; end: string | null }

// Typical US prices in dollars, scaled to each country's price level. Estimates, not quotes.
const ROOM: Record<Stay, number> = { simple: 36, comfort: 125, luxury: 330 }
const FOOD: Record<Stay, number> = { simple: 20, comfort: 46, luxury: 120 }
const AROUND: Record<Stay, number> = { simple: 9, comfort: 22, luxury: 60 }
const scaled = (usd: number, city: City) => usd * city.level ** 0.8

/** One night for the whole group, two people to a room. */
export const nightCost = (city: City, stay: Stay, people: number) => scaled(ROOM[stay], city) * Math.ceil(people / 2)

/** When you get there, counted from midnight on the day you leave. Without a real train this is a fair guess. */
export const arrivalOf = ({ train, ride }: Pick<Leg, 'train' | 'ride'>) => (train ? train.arrive : ride.minutes > 480 ? 12 * 60 : ride.minutes > 240 ? 11 * 60 : ride.minutes > 60 ? 9 * 60 + 30 : 0)

/** Works out the route, days and costs of a trip. Null until every city is known. */
export function buildPlan(trip: Trip, book: Book): Plan | null {
  const home = trip.origin ? book[keyOf(trip.origin)] : null
  const cities = trip.stops.map((stop) => book[keyOf(stop)])
  if (home === undefined || cities.some((city) => !city)) return null

  const legs: Leg[] = []
  const link = (from: City, to: City, wanted: RideOption['ride'] | null, date: string | null, picked: Train | null | undefined, isHome = false) => {
    const options = rideOptions(from, to, trip.people)
    const train = wanted === 'train' && picked && (!date || picked.date === date) ? picked : null
    const best = pickRide(options, wanted)
    // A real train can run where our estimate says there is none.
    const ride = !train ? best : best.ride === 'train' ? { ...best, minutes: train.minutes } : { ride: 'train' as const, minutes: train.minutes, usd: trainFare(from, to, trip.people) }
    legs.push({ from, to, options: train ? [ride, ...options.filter((o) => o.ride !== 'train')] : options, ride, home: isHome, date, train })
  }
  let passed = 0
  const dateAfter = (nights: number) => trip.start && addDays(trip.start, nights)
  cities.forEach((city, i) => {
    const from = i ? cities[i - 1] : home
    if (from) link(from, city, trip.stops[i].ride, dateAfter(passed), trip.stops[i].train)
    passed += trip.stops[i].nights
  })
  if (home) link(cities[cities.length - 1], home, trip.rideHome, dateAfter(passed), trip.trainHome, true)

  const costs = { travel: legs.reduce((sum, leg) => sum + leg.ride.usd, 0), stays: 0, food: 0, around: 0, total: 0 }
  let nights = 0
  const stops = trip.stops.map((stop, i): PlannedStop => {
    const city = cities[i]
    const sights = new Map(city.sights.map((s) => [s.id, s]))
    const leg = legs[home ? i : i - 1]
    const starts = dayStarts(leg ? arrivalOf(leg) : 0, stop.nights)
    const days = Array.from({ length: stop.nights }, (_, d) => ({
      number: nights + d + 1,
      date: trip.start && addDays(trip.start, nights + d),
      sights: (stop.days[d] ?? []).flatMap((id) => sights.get(id) ?? []),
      start: starts[d],
    }))
    costs.stays += nightCost(city, stop.stay, trip.people) * stop.nights
    costs.food += scaled(FOOD[stop.stay], city) * trip.people * stop.nights
    costs.around += scaled(AROUND[stop.stay], city) * trip.people * stop.nights
    const arrive = trip.start && addDays(trip.start, nights)
    nights += stop.nights
    return { stop, city, days, arrive, leave: trip.start && addDays(trip.start, nights) }
  })
  costs.total = costs.travel + costs.stays + costs.food + costs.around
  return { legs, stops, costs, nights, end: trip.start && addDays(trip.start, nights) }
}

/** Picks the nicest stays that fit. If nothing fits, falls back to the cheapest version of the trip. */
export function fitBudget(trip: Trip, book: Book, usd: number): Trip {
  const withStay = (stay: Stay): Trip => ({ ...trip, stops: trip.stops.map((stop) => ({ ...stop, stay })) })
  for (const stay of [...STAYS].reverse()) {
    const option = withStay(stay)
    if ((buildPlan(option, book)?.costs.total ?? Infinity) <= usd) return option
  }
  const cheapest = withStay('simple')
  const legs = buildPlan(cheapest, book)?.legs ?? []
  const cheapRide = (leg?: Leg) => {
    const possible = leg?.options.filter((o) => o.minutes <= 14 * 60) ?? []
    return possible.sort((a, b) => a.usd - b.usd)[0]?.ride ?? null
  }
  const first = trip.origin ? 0 : 1
  return {
    ...cheapest,
    stops: cheapest.stops.map((stop, i) => ({ ...stop, ride: cheapRide(legs[i - first]) })),
    rideHome: cheapRide(legs.find((leg) => leg.home)),
  }
}
