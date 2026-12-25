import { z } from 'zod'
import { km } from '@/lib/geo'
import { askMap } from '@/lib/server/overpass'

const Input = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) })
const CHAINS = /mcdonald|kfc|burger king|subway|domino|pizza hut|starbucks|dunkin/i

/** Places to eat within a short walk. Ones with more detail on the map come first, big chains last. */
export async function GET(request: Request) {
  const input = Input.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return Response.json({ error: 'Unknown place.' }, { status: 400 })
  const here = input.data
  try {
    const found = await askMap(`nwr["amenity"~"^(restaurant|cafe|fast_food)$"]["name"](around:700,${here.lat.toFixed(4)},${here.lng.toFixed(4)});out tags center 120;`)
    const seen = new Set<string>()
    const places = found.flatMap(({ lat, lon, center, tags }) => {
      const at = { lat: lat ?? center?.lat ?? 0, lng: lon ?? center?.lon ?? 0 }
      const name = tags['name:en'] ?? tags.name
      if (!name || seen.has(name)) return []
      seen.add(name)
      const metres = Math.round((km(here, at) * 1000) / 50) * 50
      const detail = ['cuisine', 'opening_hours', 'website', 'phone', 'diet:vegetarian', 'wikidata'].filter((key) => tags[key]).length
      const cuisine = (tags.cuisine ?? '').split(';').slice(0, 2).map((c) => c.replaceAll('_', ' ').trim()).filter(Boolean).join(', ')
      return [{ name: name.slice(0, 60), cuisine: cuisine.slice(0, 40), veg: /^(yes|only)$/.test(tags['diet:vegetarian'] ?? ''), metres, score: detail * 1.5 - metres / 220 - (CHAINS.test(name) ? 4 : 0) }]
    })
    places.sort((a, b) => b.score - a.score)
    return Response.json({ places: places.slice(0, 5).map(({ name, cuisine, veg, metres }) => ({ name, cuisine, veg, metres })) }, { headers: { 'cache-control': 'public, max-age=86400, s-maxage=604800' } })
  } catch (error) {
    console.error('Food unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'Places to eat aren’t available right now.' }, { status: 503 })
  }
}
