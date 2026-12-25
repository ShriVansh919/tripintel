import 'server-only'
import { z } from 'zod'

const Reply = z.object({ elements: z.array(z.object({ lat: z.number().optional(), lon: z.number().optional(), center: z.object({ lat: z.number(), lon: z.number() }).optional(), tags: z.record(z.string(), z.string()) })) })

/** Asks OpenStreetMap, trying twice because the free servers are often busy. Answers are kept for a week. */
export async function askMap(query: string) {
  const url = `https://overpass-api.de/api/interpreter?${new URLSearchParams({ data: `[out:json][timeout:12];${query}` })}`
  let status: number | string = 'timeout'
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 1200))
    const response = await fetch(url, { headers: { 'user-agent': 'trip-planner/1.0' }, next: { revalidate: 604_800 }, signal: AbortSignal.timeout(9_000) }).catch(() => null)
    if (!response) continue
    if (response.ok) return Reply.parse(await response.json()).elements
    status = response.status
  }
  throw new Error(`status ${status}`)
}
