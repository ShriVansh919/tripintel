import 'server-only'
import { z } from 'zod'
import { askWikimedia } from './wikimedia.ts'

const Reply = z.object({ query: z.object({ pages: z.array(z.object({ title: z.string(), pageimage: z.string().optional(), thumbnail: z.object({ source: z.url({ hostname: /(^|\.)wikimedia\.org$/ }), width: z.number(), height: z.number() }).optional() })) }).optional() })

/** One photo for each sight that has one, from Wikimedia Commons, by sight id. */
export async function photosOf(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {}
  const query = new URLSearchParams({ action: 'query', prop: 'pageimages', titles: ids.join('|'), piprop: 'name|thumbnail', pithumbsize: '500', pilimit: '50', format: 'json', formatversion: '2' })
  const pages = Reply.parse(await askWikimedia(`https://www.wikidata.org/w/api.php?${query}`, 2_592_000)).query?.pages ?? []
  return Object.fromEntries(pages.flatMap(({ title, pageimage, thumbnail }) => (thumbnail && /\.(jpe?g|png|webp)$/i.test(pageimage ?? '') ? [[title, thumbnail.source.split('?')[0]]] : [])))
}
