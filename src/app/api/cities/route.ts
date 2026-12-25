import { z } from 'zod'
import { findCity } from '@/lib/server/atlas'
import { MAX_STOPS, PlaceRef } from '@/lib/trip'

const Input = z.object({ places: z.array(PlaceRef).min(1).max(MAX_STOPS + 1) })

/** Details for the cities in a saved or shared trip. Cities that no longer match are null. */
export async function POST(request: Request) {
  const input = Input.safeParse(await request.json().catch(() => null))
  if (!input.success) return Response.json({ error: 'Those places can’t be read.' }, { status: 400 })
  return Response.json({ cities: input.data.places.map(findCity) })
}
