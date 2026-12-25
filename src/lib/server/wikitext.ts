/** Reads the parts of a Wikivoyage page that a traveller needs. Pure text in, data out. */

export type Tier = 'budget' | 'mid' | 'splurge' | null
export type Listing = { kind: string; name: string; price: string; hours: string; text: string; id: string | null; lat: number | null; lng: number | null; tier: Tier; edited: string }

const LISTINGS = new Set(['see', 'do', 'buy', 'eat', 'drink', 'sleep', 'listing'])
const SYMBOLS: Record<string, string> = { INR: '₹', EUR: '€', USD: 'US$', GBP: '£', JPY: '¥', THB: '฿', VND: '₫', KRW: '₩' }
const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&ndash;': '–', '&mdash;': '–', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&thinsp;': ' ', '&#39;': '’' }

/** Where the brackets that open at `start` close again. */
function closing(text: string, start: number, open: string, close: string) {
  let depth = 0
  for (let i = start; i < text.length; i++) {
    if (text.startsWith(open, i)) {
      depth++
      i += open.length - 1
    } else if (text.startsWith(close, i)) {
      depth--
      i += close.length - 1
      if (!depth) return i + 1
    }
  }
  return -1
}

/** Splits a template's inside at its own bars, not at those of links or templates within it. */
function parts(inside: string) {
  const found: string[] = []
  let depth = 0
  let from = 0
  for (let i = 0; i < inside.length; i++) {
    const two = inside.slice(i, i + 2)
    if (two === '{{' || two === '[[') { depth++; i++ }
    else if (two === '}}' || two === ']]') { depth--; i++ }
    else if (inside[i] === '|' && depth <= 0) {
      found.push(inside.slice(from, i))
      from = i + 1
    }
  }
  found.push(inside.slice(from))
  return found
}

function template(inside: string) {
  const [name, first = '', second = ''] = parts(inside).map((p) => p.trim())
  const code = name.toUpperCase()
  if (/^[A-Z]{3}$/.test(code) && /^[\d.,–-]/.test(first)) return SYMBOLS[code] ? `${SYMBOLS[code]}${first}` : `${code} ${first}`
  if (/^(km|m|mi|ft|kg|C|F)$/i.test(name) && first) return `${first} ${name}`
  if (/^(lang|nihongo|zh|IPA)/i.test(name)) return second && !second.includes('=') ? second : first.includes('=') ? '' : first
  return ''
}

/** Wiki markup as plain sentences. */
export function plain(wiki: string): string {
  let text = wiki.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>|<gallery[\s\S]*?<\/gallery>/gi, '').replace(/\{\|[\s\S]*?\n\|\}/g, '')
  for (let at = text.search(/\[\[(?:File|Image):/i); at >= 0; at = text.search(/\[\[(?:File|Image):/i)) {
    const end = closing(text, at, '[[', ']]')
    text = text.slice(0, at) + (end < 0 ? '' : text.slice(end))
  }
  for (let round = 0; round < 5 && text.includes('{{'); round++) text = text.replace(/\{\{([^{}]*)\}\}/g, (_, inside: string) => template(inside))
  text = text.replace(/\[\[(?:[^[\]|]*\|)?([^[\]|]*)\]\]/g, '$1').replace(/\[https?:\/\/\S+\s+([^\]]*)\]/g, '$1').replace(/\[?https?:\/\/[^\s\]]+\]?/g, '')
  text = text.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/'{2,}/g, '').replace(/&[a-z#\d]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? ' ')
  return text.replace(/^[*#:;]+\s*/gm, '').replace(/[ \t]+/g, ' ').replace(/\s+([,.;])/g, '$1').replace(/\(\s*[,;]?\s*\)/g, '').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim()
}

const tierOf = (heading: string): Tier => (/budget|cheap/i.test(heading) ? 'budget' : /mid/i.test(heading) ? 'mid' : /splurge|luxury|upscale|fine/i.test(heading) ? 'splurge' : null)
const number = (text = '') => (text.trim() && Number.isFinite(Number(text)) ? Number(text) : null)

/** The page cut at its main headings, with the listings taken out of the text. */
export function readPage(wiki: string): { sections: Record<string, string>; listings: Listing[] } {
  const listings: Listing[] = []
  const sections: Record<string, string> = {}
  let title = ''
  let tier: Tier = null
  let text = ''
  let line = true
  const keep = () => { sections[title] = `${sections[title] ? `${sections[title]}\n` : ''}${plain(text)}` }

  for (let i = 0; i < wiki.length; i++) {
    if (line && wiki[i] === '=') {
      const end = wiki.indexOf('\n', i) < 0 ? wiki.length : wiki.indexOf('\n', i)
      const heading = wiki.slice(i, end).match(/^(={2,5})\s*(.+?)\s*\1/)
      if (heading) {
        if (heading[1].length === 2) {
          keep()
          title = heading[2].toLowerCase()
          text = ''
          tier = null
        } else {
          tier = tierOf(heading[2]) ?? (heading[1].length === 3 ? null : tier)
          text += `\n${heading[2]}:\n`
        }
        i = end - 1
        continue
      }
    }
    if (wiki.startsWith('{{', i)) {
      const name = wiki.slice(i + 2, i + 14).match(/^\s*([a-z]+)\s*[|\n]/i)?.[1].toLowerCase()
      const end = name && LISTINGS.has(name) ? closing(wiki, i, '{{', '}}') : -1
      if (name && end > 0) {
        const values: Record<string, string> = {}
        for (const part of parts(wiki.slice(i + 2, end - 2)).slice(1)) {
          const eq = part.indexOf('=')
          if (eq > 0) values[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim()
        }
        const label = plain(values.name ?? '')
        if (label) listings.push({
          kind: name === 'listing' ? (values.type || 'listing').toLowerCase() : name, name: label.slice(0, 80), price: plain(values.price ?? ''), hours: plain(values.hours ?? ''), text: plain(values.content ?? ''),
          id: values.wikidata?.match(/^Q\d+$/)?.[0] ?? null, lat: number(values.lat), lng: number(values.long), tier, edited: values.lastedit ?? '',
        })
        i = end - 1
        line = false
        continue
      }
    }
    text += wiki[i]
    line = wiki[i] === '\n'
  }
  keep()
  return { sections, listings }
}

/** The first whole sentences that fit, so nothing ends in the middle of a thought. */
export function sentences(text: string, limit: number): string {
  if (text.length <= limit) return text
  const cut = text.slice(0, limit)
  const stop = Math.max(...['. ', '! ', '? ', '.\n'].map((mark) => cut.lastIndexOf(mark)))
  return stop > limit * 0.35 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '')}…`
}
