import { decodeTrip } from './link.ts'
import { stored } from './stored.ts'
import type { Trip } from './trip.ts'

export type SavedTrip = { id: string; code: string; trip: Trip }

const LIMIT = 12
const NONE: SavedTrip[] = []
const store = stored('tripintel:trips')
let last: { raw: string | null; trips: SavedTrip[] } = { raw: null, trips: NONE }

function parse(raw: string): SavedTrip[] {
  try {
    const rows: unknown = JSON.parse(raw)
    if (!Array.isArray(rows)) return NONE
    return rows.flatMap((row) => {
      const [id, code] = Array.isArray(row) ? row : []
      const trip = typeof id === 'string' && typeof code === 'string' ? decodeTrip(code) : null
      return trip ? [{ id, code, trip }] : []
    })
  } catch {
    return NONE
  }
}

/** Trips on this device, newest first. */
export function readTrips(): SavedTrip[] {
  const raw = store.read()
  if (raw !== last.raw) last = { raw, trips: raw ? parse(raw) : NONE }
  return last.trips
}

export const noTrips = () => NONE
export const watchTrips = store.watch

const write = (trips: Pick<SavedTrip, 'id' | 'code'>[]) => store.write(JSON.stringify(trips.slice(0, LIMIT).map(({ id, code }) => [id, code])))

export function saveTrip(id: string, code: string) {
  const trips = readTrips()
  if (trips[0]?.id === id && trips[0].code === code) return
  write([{ id, code }, ...trips.filter((trip) => trip.id !== id)])
}

export const forgetTrip = (id: string) => write(readTrips().filter((trip) => trip.id !== id))
