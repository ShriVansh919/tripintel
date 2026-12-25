import { z } from 'zod'
import { climateAt } from '@/lib/server/climate'

const Input = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) })
const Air = z.object({ timezone: z.string(), current: z.object({ us_aqi: z.number().nullable() }) })

/** A typical year in one place, its time zone, and how clean the air is now. */
export async function GET(request: Request) {
  const input = Input.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return Response.json({ error: 'Unknown place.' }, { status: 400 })
  const { lat, lng } = input.data
  const air = fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(1)}&longitude=${lng.toFixed(1)}&current=us_aqi&timezone=auto`, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(6000) })
    .then(async (r) => Air.parse(await r.json())).catch(() => null)
  try {
    const [months, now] = await Promise.all([climateAt(lat, lng, new Date().getUTCFullYear()), air])
    return Response.json({ months, zone: now?.timezone ?? null, air: now?.current.us_aqi ?? null }, { headers: { 'cache-control': 'public, max-age=3600' } })
  } catch (error) {
    console.error('Climate unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'The climate isn’t available right now.' }, { status: 503 })
  }
}
