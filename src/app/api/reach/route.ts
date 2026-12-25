import { z } from 'zod'
import { findCity } from '@/lib/server/atlas'
import { whereTo } from '@/lib/server/reach'
import { MAX_PEOPLE } from '@/lib/trip'
import { TOPICS } from '@/lib/types'

const Input = z.object({
  city: z.string().min(1).max(60), country: z.string().max(60),
  nights: z.coerce.number().int().min(1).max(21), people: z.coerce.number().int().min(1).max(MAX_PEOPLE), usd: z.coerce.number().positive().max(1e7), topic: z.enum(TOPICS).optional(),
})

/** Places that fit a budget and a number of nights. */
export function GET(request: Request) {
  const input = Input.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  const from = input.success ? findCity(input.data) : null
  if (!input.success || !from) return Response.json({ error: 'Pick a starting city from the list, and a budget.' }, { status: 400 })
  const { nights, people, usd, topic = null } = input.data
  return Response.json({ from: { city: from.name, country: from.country, lat: from.lat, lng: from.lng }, places: whereTo(from, nights, people, usd, topic) }, { headers: { 'cache-control': 'public, max-age=3600' } })
}
