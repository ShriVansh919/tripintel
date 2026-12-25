import type { SampleId } from './samples.ts'
import type { Rates } from './money.ts'
import type { PlaceRef, Trip } from './trip.ts'
import type { City } from './types.ts'

export type PlannedTrip = { trip: Trip; cities: City[]; missing: string[] }
export type Weather = { forecast: boolean; high: number; low: number; wetDays: number; days: number }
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

export const planTrip = (request: { prompt: string } | { sample: SampleId }) => call<PlannedTrip>('/api/trip', { send: request })
export const loadCities = async (places: PlaceRef[]) => (await call<{ cities: (City | null)[] }>('/api/cities', { send: { places } })).cities
export const searchPlaces = async (query: string, signal: AbortSignal) => (await call<{ places: PlaceRef[] }>(`/api/search?${new URLSearchParams({ q: query })}`, { signal })).places
export const loadRates = async () => (await call<{ rates: Rates }>('/api/rates')).rates
export const loadWeather = (city: City, start: string, nights: number, signal: AbortSignal) =>
  call<Weather>(`/api/weather?${new URLSearchParams({ lat: city.lat.toFixed(2), lng: city.lng.toFixed(2), start, nights: String(nights) })}`, { signal })
export const loadSight = (id: string, signal: AbortSignal) => call<SightInfo>(`/api/sight?${new URLSearchParams({ id })}`, { signal })
