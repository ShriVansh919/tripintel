import type { Leg, Plan, PlannedDay, PlannedStop } from './plan.ts'
import type { City, Point, Sight } from './types.ts'
import { km } from './geo.ts'

/** What the embedded Google Map shows. `label` says it in words. */
export type MapView = { label: string } & (
  | { kind: 'place'; query: string; zoom?: number; at?: Point }
  | { kind: 'search'; query: string }
  | { kind: 'route'; stops: string[]; by: 'drive' | 'transit' | 'walk' }
)

const inCity = (name: string, city: City) => (name === city.name ? nameOf(city) : `${name}, ${nameOf(city)}`)
export const nameOf = (city: City) => (city.name === city.country ? city.name : `${city.name}, ${city.country}`)

export const placeView = (name: string, city: City, at?: Point | null): MapView => ({ kind: 'place', query: inCity(name, city), label: name, ...(at && { at }) })
export const nearView = (what: string, near: string, city: City): MapView => ({ kind: 'search', query: `${what} near ${inCity(near, city)}`, label: `${what[0].toUpperCase()}${what.slice(1)} near ${near}` })

/** One day's sights in order, with the way between them. */
export function dayView(day: PlannedDay, city: City): MapView {
  const { sights } = day
  if (!sights.length) return { kind: 'place', query: nameOf(city), zoom: 12, label: city.name }
  if (sights.length === 1) return placeView(sights[0].name, city, sights[0])
  const walk = sights.every((s, i) => !i || km(sights[i - 1], s) <= 1.3)
  return { kind: 'route', by: walk ? 'walk' : 'drive', stops: sights.map((s) => inCity(s.name, city)), label: `${sights[0].name} to ${sights.at(-1)!.name}` }
}

/** The way for one journey. Nobody drives a flight, so that shows the way to the airport. */
export function legView({ from, to, ride, train }: Leg): MapView {
  if (ride.ride === 'flight') return { kind: 'route', by: 'drive', stops: [nameOf(from), `${ride.from} airport`], label: `${from.name} to the airport` }
  const station = (name: string) => (/station|central|terminal|junction|jn$|cantt?$/i.test(name) ? name : `${name} railway station`)
  if (train && from.country === 'India') return { kind: 'route', by: 'transit', stops: [station(train.from), station(train.to)], label: `${train.from} to ${train.to}` }
  return { kind: 'route', by: ride.ride === 'car' ? 'drive' : 'transit', stops: [nameOf(from), nameOf(to)], label: `${from.name} to ${to.name}` }
}

/** The longest part of the trip that stays on the ground, because Google can't draw a route across a sea. */
export function tripView({ legs, stops }: Plan): MapView {
  let best: Leg[] = []
  let run: Leg[] = []
  for (const leg of legs) {
    run = leg.ride.ride === 'flight' || leg.ride.ride === 'ferry' ? [] : [...run, leg]
    if (run.length > best.length) best = run
  }
  if (!best.length) return { kind: 'place', query: nameOf(stops[0].city), zoom: 11, label: stops[0].city.name }
  const cities = [best[0].from, ...best.map((leg) => leg.to)]
  return { kind: 'route', by: 'drive', stops: cities.map(nameOf), label: cities.length > 2 && cities[0] === cities.at(-1) ? `${cities[0].name} and back` : `${cities[0].name} to ${cities.at(-1)!.name}` }
}

/** How to get from the station or airport into town. */
export function arrivalView({ city, days }: PlannedStop, leg: Leg | undefined): MapView {
  const first: Sight | undefined = days.flatMap((d) => d.sights).sort((a, b) => km(a, city) - km(b, city))[0]
  const centre = first ? inCity(first.name, city) : nameOf(city)
  const from = leg?.ride.ride === 'flight' ? `${leg.ride.to} airport` : leg?.ride.ride === 'bus' ? `${city.name} bus station, ${city.country}` : city.rail !== 'none' ? `${city.name} railway station, ${city.country}` : city.airport ? `${city.airport.code} airport` : null
  if (!from) return { kind: 'place', query: nameOf(city), zoom: 12, label: city.name }
  return { kind: 'route', by: 'drive', stops: [from, centre], label: `${/airport/.test(from) ? 'Airport' : /bus/.test(from) ? 'Bus station' : 'Station'} to ${first?.name ?? 'the centre'}` }
}

const MODE = { drive: 'd', transit: 'r', walk: 'w' } as const
const MODE_NAMES = { drive: 'driving', transit: 'transit', walk: 'walking' } as const

/** The map as a page that can be shown inside ours. It needs no key. */
export function embedUrl(view: MapView): string {
  const params = new URLSearchParams({ hl: 'en', output: 'embed' })
  if (view.kind === 'route') {
    params.set('saddr', view.stops[0])
    params.set('daddr', view.stops.slice(1).join(' to:'))
    params.set('dirflg', MODE[view.by])
  } else {
    params.set('q', view.query)
    if (view.kind === 'place') params.set('z', String(view.zoom ?? 15))
  }
  return `https://www.google.com/maps?${params}`
}

export const streetUrl = ({ lat, lng }: Point) => `https://www.google.com/maps?${new URLSearchParams({ hl: 'en', layer: 'c', cbll: `${lat},${lng}`, cbp: '11,0,0,0,0', output: 'svembed' })}`

/** The same thing in Google Maps itself, or its app on a phone. */
export function openUrl(view: MapView): string {
  if (view.kind !== 'route') return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: view.query })}`
  const [origin, ...rest] = view.stops
  const between = rest.slice(0, -1)
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', origin, destination: rest.at(-1)!, travelmode: MODE_NAMES[view.by], ...(between.length && { waypoints: between.join('|') }) })}`
}
