import type { Country, CountryTips, Guide } from './guide.ts'
import type { SampleId } from './samples.ts'
import type { Rates } from './money.ts'
import type { Week } from './schedule.ts'
import type { PlaceRef, Train, Trip } from './trip.ts'
import type { City, Point, Ride, Stay, Topic } from './types.ts'

export type PlannedTrip = { trip: Trip; cities: City[]; missing: string[] }
export type ForecastDay = { date: string; high: number; low: number; chance: number; code: number }
export type Weather = { forecast: boolean; high: number; low: number; wetDays: number; days: number; list: ForecastDay[]; sun: [rise: string, set: string] }
export type SightInfo = { text: string; photo: { src: string; sizes: string } | null; url: string }

/** Every failure becomes an Error with a message that can be shown as it is. */
async function call<T>(url: string, options?: { send?: unknown; signal?: AbortSignal }): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, { signal: options?.signal, ...(options?.send !== undefined && { method: 'POST', body: JSON.stringify(options.send) }) })
  } catch (error) {
    throw options?.signal?.aborted ? error : new Error('Can’t reach the planner. Check your connection and try again.')
  }
  const body = await response.json().catch(() => null)
  if (!response.ok || !body) throw new Error(body?.error ?? 'Something went wrong. Try again.')
  return body
}

export type Place = PlaceRef & Point & { usd: number; ride: Ride | null; minutes: number; stay: Stay; best: string[]; ids: string[] }
export type Reach = { from: PlaceRef & Point; places: Place[] }
export type Trains = { date: string; trains: Train[] }
export type Food = { name: string; cuisine: string; veg: boolean; metres: number }
export type Finding = { kind: 'closed' | 'event' | 'crowd' | 'price' | 'scam' | 'tip'; text: string; source: { site: string; url: string } }
export type PlaceTrip = { to: PlaceRef; from?: PlaceRef; nights: number; people: number; budget?: { amount: number; currency: string }; start?: string; topic?: Topic }
export type SeasonPlace = PlaceRef & { photo: string; high: number; low: number; wet: number; sight: string }
export type Climate = { months: { high: number; low: number; wet: number }[]; zone: string | null; air: number | null }

const spot = ({ lat, lng }: Point) => ({ lat: lat.toFixed(4), lng: lng.toFixed(4) })
export const findPlaces = ({ from, nights, people, usd, topic }: { from: PlaceRef; nights: number; people: number; usd: number; topic: Topic | null }, signal: AbortSignal) =>
  call<Reach>(`/api/reach?${new URLSearchParams({ city: from.city, country: from.country, nights: String(nights), people: String(people), usd: usd.toFixed(0), ...(topic && { topic }) })}`, { signal })
export const loadTrains = (from: Point, to: Point, date: string | null, signal: AbortSignal) =>
  call<Trains>(`/api/trains?${new URLSearchParams({ a: from.lat.toFixed(3), b: from.lng.toFixed(3), c: to.lat.toFixed(3), d: to.lng.toFixed(3), ...(date && { date }) })}`, { signal })
export const loadHours = async (city: Point, signal: AbortSignal) => (await call<{ hours: Record<string, Week> }>(`/api/hours?${new URLSearchParams({ lat: city.lat.toFixed(2), lng: city.lng.toFixed(2) })}`, { signal })).hours
export const loadFood = async (at: Point, signal: AbortSignal) => (await call<{ places: Food[] }>(`/api/food?${new URLSearchParams(spot(at))}`, { signal })).places
export const loadCheck = async (city: City, start: string, nights: number, people: number, likes: Topic[], home?: string) =>
  (await call<{ findings: Finding[] }>(`/api/check?${new URLSearchParams({ city: city.name, country: city.country, start, nights: String(nights), people: String(people), likes: likes.join(','), ...(home && { home }) })}`)).findings

export const planTrip = (request: { prompt: string } | { sample: SampleId } | PlaceTrip) => call<PlannedTrip>('/api/trip', { send: request })
export const loadCities = async (places: PlaceRef[]) => (await call<{ cities: (City | null)[] }>('/api/cities', { send: { places } })).cities
export const searchPlaces = async (query: string, signal: AbortSignal) => (await call<{ places: PlaceRef[] }>(`/api/search?${new URLSearchParams({ q: query })}`, { signal })).places
export const loadRates = async () => (await call<{ rates: Rates }>('/api/rates')).rates
export const loadWeather = (city: City, start: string, nights: number, signal: AbortSignal) =>
  call<Weather>(`/api/weather?${new URLSearchParams({ lat: city.lat.toFixed(2), lng: city.lng.toFixed(2), start, nights: String(nights) })}`, { signal })
export const loadClimate = (at: Point, signal: AbortSignal) => call<Climate>(`/api/climate?${new URLSearchParams({ lat: at.lat.toFixed(1), lng: at.lng.toFixed(1) })}`, { signal })
export const loadGuide = (city: City, quick: boolean, signal: AbortSignal) => call<Guide>(`/api/guide?${new URLSearchParams({ city: city.name, country: city.country, ...(quick && { quick: '1' }) })}`, { signal })
export const loadCountryTips = (country: string, signal: AbortSignal) => call<CountryTips>(`/api/guide?${new URLSearchParams({ country })}`, { signal })
export const loadCountry = (to: string, from: string | null, signal: AbortSignal) => call<Country>(`/api/country?${new URLSearchParams({ to, ...(from && { from }) })}`, { signal })
export const loadPhotos = async (ids: string[], signal: AbortSignal) => (await call<{ photos: Record<string, string> }>(`/api/photos?ids=${ids.join(',')}`, { signal })).photos
export const loadSeason = async (month: number, home: string, signal: AbortSignal) => (await call<{ places: SeasonPlace[] }>(`/api/season?${new URLSearchParams({ month: String(month), home })}`, { signal })).places
export const loadSight = (id: string, signal: AbortSignal) => call<SightInfo>(`/api/sight?${new URLSearchParams({ id })}`, { signal })
