import 'server-only'
import seasons from '../../data/seasons.json' with { type: 'json' }
import type { SeasonPlace } from '../api.ts'
import { findCity } from './atlas.ts'
import { photosOf } from './photos.ts'

const SEASONS = seasons as unknown as Record<string, [high: number, low: number, wet: number][]>
const EACH = 5
const PLEASANT = 80
/** Dense winter fog hides the sights here and delays the trains, which temperatures and rain don't show. */
const FOGGY = new Set(['Agra', 'Delhi', 'Varanasi', 'Amritsar'])

/** How pleasant a month is to walk around in: 100 is mild and dry. */
export const comfort = ([high, low, wet]: [number, number, number]) =>
  100 - Math.max(0, 22 - high) * 3.5 - Math.max(0, high - 30) * 7 - Math.max(0, 2 - low) * 1.5 - Math.max(0, wet - 4) * 3

/** Places at their best in a month (1 to 12), half of them close to home. */
export async function goodIn(month: number, home: string): Promise<SeasonPlace[]> {
  const ranked = Object.entries(SEASONS).flatMap(([key, months]) => {
    const [name, country] = key.split('|')
    const city = findCity({ city: name, country })
    if (!city?.sights.length || (FOGGY.has(name) && (month === 12 || month === 1))) return []
    const best = [...city.sights].sort((a, b) => b.fame - a.fame)
    // A place that is only good for a few months deserves its moment more than one that always is.
    const special = comfort(months[month - 1]) - months.reduce((sum, m) => sum + comfort(m), 0) / 12
    return [{ city, best, weather: months[month - 1], ok: comfort(months[month - 1]) >= PLEASANT, score: comfort(months[month - 1]) + special * 0.5 + best[0].fame * 0.25 }]
  }).filter((p) => p.ok).sort((a, b) => b.score - a.score)
  const near = ranked.filter((p) => p.city.country === home)
  const seen = new Map<string, number>()
  const far = ranked.filter((p) => p.city.country !== home && (seen.set(p.city.country, (seen.get(p.city.country) ?? 0) + 1), seen.get(p.city.country)! <= 1))
  const wanted = near.length ? Array.from({ length: EACH + 2 }, (_, i) => [near[i], far[i]]).flat().filter(Boolean) : far.slice(0, EACH * 2 + 2)
  const photos = await photosOf(wanted.flatMap((p) => p.best.slice(0, 3).map((s) => s.id)))
  return wanted.flatMap(({ city, best, weather: [high, low, wet] }) => {
    const sight = best.slice(0, 3).find((s) => photos[s.id])
    return sight ? [{ city: city.name, country: city.country, photo: photos[sight.id], sight: sight.name, high, low, wet }] : []
  }).slice(0, EACH * 2)
}
