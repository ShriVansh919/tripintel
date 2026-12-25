import { km } from './geo.ts'
import type { City, Ride, RideOption } from './types.ts'

// All prices are estimates in US dollars. They are typical one-way fares, not quotes.
const HOUR_VALUE = 15
const AIRPORT_MINUTES = 180
const FLIGHT_HASSLE = 20

/** Part of a fare follows local prices; the rest (fuel, planes) costs the same everywhere. */
const local = (level: number, share: number) => 1 - share + share * level

/** What a train that our estimates don't know about would cost. */
export const trainFare = (from: City, to: City, people: number) => Math.max(2, km(from, to) * 1.25 * 0.15 * ((from.level + to.level) / 2)) * people

/** Ways to get between two cities for the whole group, best first. */
export function rideOptions(from: City, to: City, people: number): RideOption[] {
  const distance = km(from, to)
  const sameCountry = from.country === to.country
  const joined = from.land === to.land && (sameCountry || (from.region !== '' && from.region === to.region))
  const level = (from.level + to.level) / 2
  const options: RideOption[] = []

  if (joined && from.rail !== 'none' && to.rail !== 'none') {
    const fast = from.rail === 'fast' && to.rail === 'fast'
    const track = distance * 1.25
    if (distance >= 25 && distance <= (fast ? 1300 : 1100)) {
      const speed = fast ? 190 : level < 0.45 ? 62 : 95
      options.push({ ride: 'train', minutes: (track / speed) * 60 + 30, usd: Math.max(2, track * (fast ? 0.22 : 0.15) * level) * people })
    }
  }
  if (joined && distance <= 700) {
    const road = distance * 1.3
    options.push({ ride: 'bus', minutes: (road / 50) * 60 + 20, usd: Math.max(1, road * 0.1 * level) * people })
    options.push({ ride: 'car', minutes: (road / 62) * 60, usd: (8 * level + road * 0.7 * level) * Math.ceil(people / 4) })
  }
  if (from.land !== to.land && sameCountry && distance <= 320) {
    options.push({ ride: 'ferry', minutes: (distance / 38) * 60 + 60, usd: (10 + distance * 0.2) * local(level, 0.6) * people })
  }
  if (from.airport && to.airport && from.airport.code !== to.airport.code) {
    if (distance >= 220 || (!options.length && distance >= 60)) {
      const transfers = ((from.airport.km + to.airport.km) / 45) * 60
      const change = distance > 6500 ? 120 : 0
      const small = from.airport.large && to.airport.large ? 1 : 1.25
      const fare = (35 + distance * 0.045) * small * (sameCountry ? local(Math.min(level, 1), 0.45) : 1)
      options.push({
        ride: 'flight', minutes: (distance / 800) * 60 + AIRPORT_MINUTES + transfers + change, usd: fare * people,
        from: from.airport.code, to: to.airport.code,
      })
    }
  }
  if (!options.length) options.push({ ride: 'car', minutes: Math.max(20, (distance * 1.3 * 60) / 50), usd: (8 + distance) * level * Math.ceil(people / 4) })

  const score = (o: RideOption) => o.usd + (o.minutes / 60) * HOUR_VALUE * people + (o.ride === 'flight' ? FLIGHT_HASSLE * people : 0)
  return options.map((o) => ({ ...o, minutes: Math.max(10, Math.round(o.minutes / 5) * 5) })).sort((a, b) => score(a) - score(b))
}

/** The traveller's choice if it is still possible, otherwise the best one. */
export function pickRide(options: RideOption[], wanted: Ride | null) {
  return options.find((o) => o.ride === wanted) ?? options[0]
}
