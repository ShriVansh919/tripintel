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
const texts = z.array(z.string())
const Reply = z.object({ daily: z.object({ temperature_2m_max: numbers, temperature_2m_min: numbers, precipitation_sum: numbers, sunrise: texts, sunset: texts, time: texts, weather_code: numbers, precipitation_probability_max: numbers.optional() }) })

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
    daily: `temperature_2m_max,temperature_2m_min,precipitation_sum,sunrise,sunset,weather_code${forecast ? ',precipitation_probability_max' : ''}`, timezone: 'auto',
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
    const at = (list: (number | null)[] | undefined, i: number) => Math.round(list?.[i] ?? 0)
    // Only a real forecast is shown day by day; last year's Tuesday says little about this one.
    const list = forecast ? daily.time.map((date, i) => ({ date, high: at(daily.temperature_2m_max, i), low: at(daily.temperature_2m_min, i), chance: at(daily.precipitation_probability_max, i), code: at(daily.weather_code, i) })) : []
    const middle = Math.floor(daily.sunrise.length / 2)
    return Response.json(
      { forecast, list, sun: [daily.sunrise[middle].slice(11, 16), daily.sunset[middle].slice(11, 16)], high: average(known(daily.temperature_2m_max)), low: average(known(daily.temperature_2m_min)), wetDays: rain.filter((mm) => mm >= 1).length, days: rain.length },
      { headers: { 'cache-control': 'public, max-age=10800' } },
    )
  } catch (error) {
    console.error('Weather unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'Weather isn’t available right now.' }, { status: 503 })
  }
}
