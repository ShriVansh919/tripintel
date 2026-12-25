import { z } from 'zod'
import { addDays } from '@/lib/dates'
import { findCity } from '@/lib/server/atlas'
import { checkCity } from '@/lib/server/check'
import { limiter } from '@/lib/server/visitors'
import { MAX_NIGHTS, MAX_PEOPLE } from '@/lib/trip'
import { TOPICS } from '@/lib/types'

const Input = z.object({
  city: z.string().min(1).max(60), country: z.string().max(60), start: z.iso.date(), nights: z.coerce.number().int().min(1).max(MAX_NIGHTS), people: z.coerce.number().int().min(1).max(MAX_PEOPLE),
  home: z.string().max(60).optional(),
  likes: z.string().max(80).transform((l) => l.split(',').filter((like) => (TOPICS as readonly string[]).includes(like))),
})
const allowed = limiter(20)
export const maxDuration = 60

/** Closures, events, fees and scams for one city of a trip, each with its source. */
export async function GET(request: Request) {
  if (!process.env.TAVILY_API_KEY) return Response.json({ error: 'The live check isn’t switched on yet.' }, { status: 503 })
  const input = Input.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  const city = input.success ? findCity(input.data) : null
  if (!input.success || !city) return Response.json({ error: 'Unknown place or date.' }, { status: 400 })
  if (!allowed(request)) return Response.json({ error: 'You’ve checked a lot of cities this hour. Try again later.' }, { status: 429 })
  const { start, nights, people, likes, home = null } = input.data
  try {
    const findings = await checkCity(`${city.name}, ${city.country}`, start, addDays(start, nights), people, likes, home, new Date().toISOString().slice(0, 10))
    return Response.json({ findings }, { headers: { 'cache-control': 'public, max-age=3600, s-maxage=259200' } })
  } catch (error) {
    console.error('Live check failed:', error instanceof Error ? error.message.slice(0, 160) : 'unknown')
    return Response.json({ error: 'Couldn’t check the web right now. Try again in a minute.' }, { status: 503 })
  }
}
