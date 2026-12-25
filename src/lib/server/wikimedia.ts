import 'server-only'

const WAITS = [1500, 4000]
/** Wikimedia lets apps ask more often when they say how to reach their maker. */
const NAME = process.env.WIKIMEDIA_CONTACT ? `trip-planner/1.0 (${process.env.WIKIMEDIA_CONTACT})` : 'trip-planner/1.0'
let line: Promise<unknown> = Promise.resolve()

/** Asks Wikimedia one thing at a time, as it wants, and keeps the answer. Waits and asks again when it is busy. */
export function askWikimedia(url: string, keepFor: number): Promise<unknown> {
  const answer = line.then(() => ask(url, keepFor))
  line = answer.catch(() => {})
  return answer
}

async function ask(url: string, keepFor: number): Promise<unknown> {
  for (let tries = 0; ; tries++) {
    const response = await fetch(url, { headers: { 'user-agent': NAME }, next: { revalidate: keepFor }, signal: AbortSignal.timeout(12_000) })
    if (response.ok) return response.json()
    if (tries >= WAITS.length || (response.status !== 429 && response.status !== 503)) throw new Error(`wikimedia ${response.status}`)
    await new Promise((resolve) => setTimeout(resolve, Math.max(WAITS[tries], Math.min(8, Number(response.headers.get('retry-after')) || 0) * 1000)))
  }
}
