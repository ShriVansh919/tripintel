import { z } from 'zod'
import { readHours, type Week } from '@/lib/schedule'
import { askMap } from '@/lib/server/overpass'

const Input = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) })

/** Opening hours of the sights around a city, by sight id. Many places have none on the map. */
export async function GET(request: Request) {
  const input = Input.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return Response.json({ error: 'Unknown place.' }, { status: 400 })
  try {
    const { lat, lng } = input.data
    const places = await askMap(`nwr["opening_hours"]["wikidata"](around:28000,${lat.toFixed(2)},${lng.toFixed(2)});out tags;`)
    const hours: Record<string, Week> = {}
    for (const { tags } of places) {
      const week = readHours(tags.opening_hours)
      if (week && /^Q\d+$/.test(tags.wikidata)) hours[tags.wikidata] = week
    }
    return Response.json({ hours }, { headers: { 'cache-control': 'public, max-age=86400, s-maxage=604800' } })
  } catch (error) {
    console.error('Opening hours unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'Opening hours aren’t available right now.' }, { status: 503 })
  }
}
