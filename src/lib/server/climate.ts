import { z } from 'zod'

export type Month = { high: number; low: number; wet: number }
const numbers = z.array(z.number().nullable())
const Daily = z.object({ daily: z.object({ time: z.array(z.string()), temperature_2m_max: numbers, temperature_2m_min: numbers, precipitation_sum: numbers }) })

/** Averages two years of daily weather into a typical January to December. */
export function monthly(reply: unknown): Month[] {
  const { time, temperature_2m_max: highs, temperature_2m_min: lows, precipitation_sum: rain } = Daily.parse(reply).daily
  return Array.from({ length: 12 }, (_, month) => {
    const days = time.flatMap((day, i) => (Number(day.slice(5, 7)) === month + 1 && highs[i] !== null && lows[i] !== null ? [i] : []))
    if (!days.length) throw new Error('no data')
    const mean = (values: (number | null)[]) => days.reduce((sum, i) => sum + (values[i] ?? 0), 0) / days.length
    return { high: Math.round(mean(highs)), low: Math.round(mean(lows)), wet: Math.round((days.filter((i) => (rain[i] ?? 0) >= 1).length / days.length) * 30) }
  })
}

export async function climateAt(lat: number, lng: number, thisYear: number): Promise<Month[]> {
  const query = new URLSearchParams({ latitude: lat.toFixed(1), longitude: lng.toFixed(1), start_date: `${thisYear - 2}-01-01`, end_date: `${thisYear - 1}-12-31`, daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum', timezone: 'auto' })
  const response = await fetch(`https://archive-api.open-meteo.com/v1/archive?${query}`, { next: { revalidate: 2_592_000 }, signal: AbortSignal.timeout(12_000) })
  if (!response.ok) throw new Error(`status ${response.status}`)
  return monthly(await response.json())
}
