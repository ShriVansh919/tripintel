import { z } from 'zod'

const Id = z.string().regex(/^Q\d{1,12}$/)
const Links = z.object({ entities: z.record(z.string(), z.object({ sitelinks: z.object({ enwiki: z.object({ title: z.string() }) }) })) })
const Image = z.object({ source: z.url({ hostname: /(^|\.)wikimedia\.org$/ }), width: z.number(), height: z.number() })
const Summary = z.object({
  extract: z.string(),
  thumbnail: Image.optional(),
  originalimage: Image.optional(),
  content_urls: z.object({ desktop: z.object({ page: z.url() }) }),
})

const MONTH = 2_592_000
const get = async (url: string) => {
  const response = await fetch(url, { headers: { 'user-agent': 'trip-planner/1.0' }, next: { revalidate: MONTH }, signal: AbortSignal.timeout(6000) })
  if (!response.ok) throw new Error(`status ${response.status}`)
  return response.json()
}

/** Wikimedia only serves certain widths. Browsers pick the one that suits the screen. */
const WIDTHS = [500, 960]
function photoFrom({ thumbnail, originalimage }: z.infer<typeof Summary>) {
  if (!thumbnail) return null
  const larger = WIDTHS.filter((width) => width < (originalimage?.width ?? 0) && /\/\d+px-/.test(thumbnail.source))
  const sizes = larger.map((width) => `${thumbnail.source.replace(/\/\d+px-/, `/${width}px-`)} ${width}w`)
  return { src: thumbnail.source, sizes: [`${thumbnail.source} ${thumbnail.width}w`, ...sizes].join(', ') }
}

/** A photo and a few sentences about a sight, from its Wikipedia article. */
export async function GET(request: Request) {
  const id = Id.safeParse(new URL(request.url).searchParams.get('id'))
  if (!id.success) return Response.json({ error: 'Unknown place.' }, { status: 400 })
  try {
    const query = new URLSearchParams({ action: 'wbgetentities', ids: id.data, props: 'sitelinks', sitefilter: 'enwiki', format: 'json' })
    const links = Links.parse(await get(`https://www.wikidata.org/w/api.php?${query}`))
    const { title } = links.entities[id.data].sitelinks.enwiki
    const page = Summary.parse(await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replaceAll(' ', '_'))}`))
    return Response.json({ text: page.extract, photo: photoFrom(page), url: page.content_urls.desktop.page }, { headers: { 'cache-control': 'public, max-age=86400, s-maxage=2592000' } })
  } catch (error) {
    console.error('Sight details unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'No details for this place yet.' }, { status: 404 })
  }
}
