import { z } from 'zod'
import { addDays, daysBetween } from '@/lib/dates'
import { MAX_NIGHTS } from '@/lib/trip'

const Input = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  start: z.iso.date(),
  nights: z.coerce.number().int().min(1).max(MAX_NIGHTS),
})
const numbers = z.array(z.number().nullable())
const Reply = z.object({ daily: z.object({ temperature_2m_max: numbers, temperature_2m_min: numbers, precipitation_sum: numbers }) })

const FORECAST_DAYS = 14

/** The forecast for trips that start soon; otherwise what the weather was like on the same dates last year. */
export async function GET(request: Request) {
  const input = Input.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return Response.json({ error: 'Unknown place or date.' }, { status: 400 })
  const { lat, lng, start, nights } = input.data
  const today = new Date().toISOString().slice(0, 10)
  const ahead = daysBetween(today, start)
  const forecast = ahead >= 0 && ahead + nights <= FORECAST_DAYS

  let first = start
  let last = addDays(start, nights)
  if (!forecast) {
    const years = Math.max(1, Math.ceil((ahead + nights + 14) / 365))
    first = addDays(start, -365 * years - 3)
    last = addDays(first, nights + 6)
  }
  const query = new URLSearchParams({
    latitude: lat.toFixed(2), longitude: lng.toFixed(2), start_date: first, end_date: last,
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum', timezone: 'auto',
  })
  try {
    const response = await fetch(`https://${forecast ? 'api.open-meteo.com/v1/forecast' : 'archive-api.open-meteo.com/v1/archive'}?${query}`, {
      next: { revalidate: forecast ? 10_800 : 604_800 },
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) throw new Error(`status ${response.status}`)
    const { daily } = Reply.parse(await response.json())
    const known = (list: (number | null)[]) => list.filter((n): n is number => n !== null)
    const average = (list: number[]) => Math.round(list.reduce((a, b) => a + b, 0) / list.length)
    const rain = known(daily.precipitation_sum)
    if (!known(daily.temperature_2m_max).length || !rain.length) throw new Error('no data')
    return Response.json(
      { forecast, high: average(known(daily.temperature_2m_max)), low: average(known(daily.temperature_2m_min)), wetDays: rain.filter((mm) => mm >= 1).length, days: rain.length },
      { headers: { 'cache-control': 'public, max-age=10800' } },
    )
  } catch (error) {
    console.error('Weather unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'Weather isn’t available right now.' }, { status: 503 })
  }
}
