import type { PlaceRef } from './trip.ts'
import type { Ride, RideOption } from './types.ts'

// Our prices are estimates, so every one links to somewhere that shows the real thing.
const link = (base: string, params: Record<string, string>) => `${base}?${new URLSearchParams(params)}`
const nameOf = ({ city, country }: PlaceRef) => (city === country ? city : `${city}, ${country}`)
const MODES: Partial<Record<Ride, string>> = { train: 'transit', bus: 'transit', car: 'driving' }

export function rideLink(option: RideOption, from: PlaceRef, to: PlaceRef, date: string | null, people: number) {
  if (option.ride === 'flight') {
    const q = `One way flights from ${option.from} to ${option.to}${date ? ` on ${date}` : ''}${people > 1 ? ` for ${people} adults` : ''}`
    return link('https://www.google.com/travel/flights', { q })
  }
  const mode = MODES[option.ride]
  return link('https://www.google.com/maps/dir/', { api: '1', origin: nameOf(from), destination: nameOf(to), ...(mode && { travelmode: mode }) })
}

export const hotelLink = (place: PlaceRef, arrive: string | null, leave: string | null, people: number) =>
  link('https://www.booking.com/searchresults.html', {
    ss: nameOf(place), group_adults: String(people), no_rooms: String(Math.ceil(people / 2)), ...(arrive && leave && { checkin: arrive, checkout: leave }),
  })
