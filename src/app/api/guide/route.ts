import { unstable_cache } from 'next/cache'
import { findCity } from '@/lib/server/atlas'
import { limiter } from '@/lib/server/visitors'
import { countryTips, guideTo } from '@/lib/server/voyage'
import { PlaceRef } from '@/lib/trip'

const MONTH = 2_592_000
const allowed = limiter(60)
export const maxDuration = 60

/** Thrown so that a guide without its summary is shown once, but not kept for a month. */
class Partial extends Error {
  constructor(public guide: unknown) { super('partial') }
}
const quickGuide = async (name: string, country: string) => (await guideTo(findCity({ city: name, country })!, true))?.guide ?? null
const cityGuide = unstable_cache(async (name: string, country: string) => {
  const made = await guideTo(findCity({ city: name, country })!)
  if (made && !made.whole) throw new Partial(made.guide)
  return made?.guide ?? null
}, ['guide-1'], { revalidate: MONTH })
const tipsFor = unstable_cache(countryTips, ['country-1'], { revalidate: MONTH })

/** What to know about a city, or about a whole country when there is no city. `quick` has the places but no summary. */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams
  const name = query.get('city')
  const country = query.get('country') ?? ''
  const ref = name ? PlaceRef.safeParse({ city: name, country }) : null
  const city = ref?.success ? findCity(ref.data) : null
  if ((name && !city) || !country || country.length > 60) return Response.json({ error: 'Unknown place.' }, { status: 400 })
  if (!allowed(request)) return Response.json({ error: 'That’s a lot of guides for one hour. Try again later.' }, { status: 429 })
  try {
    const guide = city ? await (query.has('quick') ? quickGuide : cityGuide)(city.name, city.country) : await tipsFor(country)
    if (!guide) return Response.json({ error: 'There’s no guide for this place yet.' }, { status: 404 })
    return Response.json(guide, { headers: { 'cache-control': 'public, max-age=86400, s-maxage=2592000' } })
  } catch (error) {
    if (error instanceof Partial) return Response.json(error.guide, { headers: { 'cache-control': 'public, max-age=60' } })
    console.error('Guide unavailable:', error instanceof Error ? error.message.slice(0, 160) : 'unknown')
    return Response.json({ error: 'The guide isn’t available right now.' }, { status: 503 })
  }
}
