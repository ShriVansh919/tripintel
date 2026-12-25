import type { Country, Facts, Visa } from '@/lib/guide'
import facts from '@/data/facts.json'
import visas from '@/data/visas.json'

const FACTS = facts as unknown as Record<string, Facts>
const VISAS = visas as unknown as Record<string, Record<string, Visa>>

/** Money, plugs, emergency numbers and visa rules for a country, seen from another one. */
export function GET(request: Request) {
  const query = new URL(request.url).searchParams
  const there = FACTS[query.get('to') ?? '']
  if (!there) return Response.json({ error: 'Unknown country.' }, { status: 404 })
  const home = FACTS[query.get('from') ?? ''] ?? null
  return Response.json({ facts: there, home, visa: (home && home !== there && VISAS[home.iso]?.[there.iso]) || null } satisfies Country, { headers: { 'cache-control': 'public, max-age=86400, s-maxage=604800' } })
}
