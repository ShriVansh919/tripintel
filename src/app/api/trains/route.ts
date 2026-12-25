import { z } from 'zod'
import { trainsFor } from '@/lib/server/trains'

const Input = z.object({
  a: z.coerce.number().min(-90).max(90), b: z.coerce.number().min(-180).max(180),
  c: z.coerce.number().min(-90).max(90), d: z.coerce.number().min(-180).max(180),
  date: z.iso.date().optional(),
})
export const maxDuration = 30

export async function GET(request: Request) {
  const input = Input.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return Response.json({ error: 'Unknown place or date.' }, { status: 400 })
  const { a, b, c, d, date } = input.data
  try {
    return Response.json(await trainsFor({ lat: a, lng: b }, { lat: c, lng: d }, new Date().toISOString().slice(0, 10), date), { headers: { 'cache-control': 'public, max-age=3600, s-maxage=86400' } })
  } catch (error) {
    console.error('Train times unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'Train times aren’t available right now.' }, { status: 503 })
  }
}
