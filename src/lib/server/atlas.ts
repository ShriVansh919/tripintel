import 'server-only'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { km } from '../geo.ts'
import type { PlaceRef } from '../trip.ts'
import type { City, Point, Sight, Topic } from '../types.ts'

type PlaceRow = [name: string, country: string, lat: number, lng: number, population: number, land: number, airport: string, airportKm: number, large: 0 | 1, rail: 0 | 1 | 2]
type SightRow = [id: number, name: string, kind: number, lat: number, lng: number, fame: number, country?: string]
type Entry = { row: PlaceRow; key: string; country: string }

const SIGHTS_PER_CITY = 60
const SIGHT_RANGE_KM = 45
/** The most famous sights are worth a longer trip out. */
const DAY_TRIP_KM = 100
/** Small islands: don't suggest sights across the water. */
const ISLAND_RANGE_KM = 22
const OWN_ISLAND = 100_000

/** Shared by every copy of this module, because Cloudflare prepares the data once, while the program starts (see cloudflare/worker.ts). */
const shared = globalThis as { tripAtlas?: ReturnType<typeof build>; tripPulls?: Pull[] }
const load = <T>(name: string): T => JSON.parse(readFileSync(join(process.cwd(), 'src/data', name), 'utf8'))
/** Letters that have no accent to strip. scripts/build-data.py does the same. */
const LETTERS: Record<string, string> = { ø: 'o', đ: 'd', ð: 'd', ł: 'l', ı: 'i', ħ: 'h', ə: 'a', æ: 'ae', œ: 'oe', ß: 'ss', þ: 'th' }
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[øđðłıħəæœßþ]/g, (letter) => LETTERS[letter]).replace(/[^a-z]/g, '')
const cellOf = (lat: number, lng: number) => `${Math.floor(lat)},${Math.floor(lng)}`

const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'unitedstates', us: 'unitedstates', america: 'unitedstates', unitedstatesofamerica: 'unitedstates',
  uk: 'unitedkingdom', england: 'unitedkingdom', scotland: 'unitedkingdom', wales: 'unitedkingdom', greatbritain: 'unitedkingdom', northernireland: 'unitedkingdom',
  uae: 'unitedarabemirates', czechrepublic: 'czechia', turkiye: 'turkey', burma: 'myanmar', holland: 'netherlands', thenetherlands: 'netherlands',
  korea: 'southkorea', republicofkorea: 'southkorea', macao: 'macau', vaticancity: 'vatican', bosnia: 'bosniaandherzegovina', thebahamas: 'bahamas',
}
/** Places people often file under another country. */
const PART_OF: Record<string, string> = { hongkong: 'china', macau: 'china', frenchpolynesia: 'france', puertorico: 'unitedstates', guam: 'unitedstates', greenland: 'denmark', faroeislands: 'denmark', gibraltar: 'unitedkingdom', vatican: 'italy' }
const countryKey = (country: string) => COUNTRY_ALIASES[plain(country)] ?? plain(country)

function build(read = load) {
  const entries = read<PlaceRow[]>('places.json').map((row): Entry => ({ row, key: plain(row[0]), country: plain(row[1]) }))
  const byKey = new Map<string, Entry[]>()
  const remember = (key: string, entry: Entry) => {
    const list = byKey.get(key)
    if (!list) byKey.set(key, [entry])
    else if (!list.includes(entry)) list.push(entry)
  }
  for (const entry of entries) remember(entry.key, entry)
  for (const [alias, index] of read<[string, number][]>('aliases.json')) remember(alias, entries[index])
  for (const list of byKey.values()) list.sort((a, b) => b.row[4] - a.row[4])

  const { kinds, rows } = read<{ kinds: [label: string, topic: Topic, minutes: number][]; rows: SightRow[] }>('sights.json')
  const grid = new Map<string, SightRow[]>()
  for (const row of rows) {
    const cell = cellOf(row[3], row[4])
    const list = grid.get(cell)
    if (list) list.push(row)
    else grid.set(cell, [row])
  }
  const countries = read<Record<string, [level: number, region: string, rail: City['rail']]>>('countries.json')
  return { entries, byKey, kinds, grid, countries }
}

const atlas = () => (shared.tripAtlas ??= build())

function sightsNear(here: Point, country: string, small: boolean): Sight[] {
  const { grid, kinds, countries } = atlas()
  const reach = Math.abs(here.lat) > 45 ? 3 : 1
  const range = small ? ISLAND_RANGE_KM : SIGHT_RANGE_KM
  const region = countries[country]?.[1]
  const dayTrip = (other?: string) => !small && other !== undefined && (other === country || (!!region && countries[other]?.[1] === region))
  const found: { row: SightRow; score: number }[] = []
  for (let lat = -1; lat <= 1; lat++) {
    for (let lng = -reach; lng <= reach; lng++) {
      for (const row of grid.get(cellOf(here.lat + lat, here.lng + lng)) ?? []) {
        const distance = km(here, { lat: row[3], lng: row[4] })
        if (distance <= range || (distance <= DAY_TRIP_KM && dayTrip(row[6]))) found.push({ row, score: row[5] / (1 + Math.max(0, distance - 5) / 18) })
      }
    }
  }
  return found
    .sort((a, b) => b.score - a.score)
    .slice(0, SIGHTS_PER_CITY)
    .map(({ row: [id, name, kind, lat, lng, fame] }) => ({ id: `Q${id}`, name, kind: kinds[kind][0], topic: kinds[kind][1], minutes: kinds[kind][2], lat, lng, fame }))
}

function describe({ row: [name, country, lat, lng, , land, airport, airportKm, large, ownRail] }: Entry): City {
  const [level, region, rail] = atlas().countries[country] ?? [0.4, '', 'none']
  return {
    name, country, lat, lng, level, land, region,
    // 0 follows the country, 1 means no railway here, 2 means there is one although the country has few.
    rail: ownRail === 1 ? 'none' : ownRail === 2 ? 'normal' : rail,
    airport: airport ? { code: airport, km: airportKm, large: large === 1 } : null,
    sights: sightsNear({ lat, lng }, country, land >= OWN_ISLAND),
  }
}

/** True when the words differ by one typo after the first letter: a letter added, missing, changed or swapped. */
function nearlySame(a: string, b: string) {
  if (a[0] !== b[0] || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const [restA, restB] = [a.slice(i), b.slice(i)]
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1) || (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2))
}

/** Finds a real city. The country decides between cities with the same name; otherwise the biggest wins. */
function find({ city, country }: PlaceRef): Entry | null {
  const { byKey, entries } = atlas()
  const key = plain(city.replace(/\(.*\)/, ''))
  const wanted = countryKey(country)
  if (!key) return null
  const short = city.split(',')[0]
  const same = byKey.get(key) ?? byKey.get(plain(short)) ?? byKey.get(plain(short.replace(/ (city|town|village|island|islands|national park|national reserve|game reserve|beach|region)$/i, ''))) ?? []
  const match = wanted ? (same.find((entry) => entry.country === wanted) ?? same.find((entry) => PART_OF[entry.country] === wanted || PART_OF[wanted] === entry.country)) : same[0]
  if (match) return match
  const typo = key.length >= 5 ? entries.filter((entry) => entry.country === wanted && nearlySame(entry.key, key)) : []
  // A country we don't recognise is ignored. A known one that doesn't match means it's a different place.
  return typo.sort((a, b) => b.row[4] - a.row[4])[0] ?? (entries.some((entry) => entry.country === wanted) ? null : same[0]) ?? null
}

type Pull = { entry: Entry; score: number; byTopic: Partial<Record<Topic, number>>; best: string[]; ids: string[] }

/** Mountains and ruins that the map lists as places, but where you can't really stay or easily get to. */
const NO_BASE = new Set(['Gokyo', 'Kanchenjunga', 'Nanda Devi National Park', 'Tukuche', 'Qumran', 'Namangan', 'Mont Blanc', 'Mount Everest', 'Dingboche', 'Khangchendzonga National Park', 'Langtang National Park', 'Dudhsagar Falls'])
/** Where most governments tell people not to go. */
const UNSAFE = new Set(['Afghanistan', 'Syria', 'Yemen', 'Somalia', 'Sudan', 'South Sudan', 'Libya', 'North Korea', 'Ukraine', 'Palestine', 'Haiti', 'Mali', 'Central African Republic'])
/** Neighbours whose people rarely get a visa for each other. */
const SHUT = [['India', 'Pakistan'], ['Armenia', 'Azerbaijan']]
const VAGUE = /metropolitan city|district|province|national park|reserve|region/i

/** Places worth travelling to, by how famous the sights around them are. Worked out once, then kept. */
function attractions(): Pull[] {
  if (shared.tripPulls) return shared.tripPulls
  const { grid, kinds, entries } = atlas()
  const all: Pull[] = []
  for (const entry of entries) {
    const [, , lat, lng] = entry.row
    const near: SightRow[] = []
    const cells = new Set([-0.23, 0.23].flatMap((a) => [-0.4, 0, 0.4].map((b) => cellOf(lat + a, lng + b))))
    for (const cell of cells) for (const row of grid.get(cell) ?? []) {
      if (Math.abs(row[3] - lat) < 0.23 && km({ lat, lng }, { lat: row[3], lng: row[4] }) <= 25) near.push(row)
    }
    if (near.length < 3 || NO_BASE.has(entry.row[0]) || UNSAFE.has(entry.row[1])) continue
    near.sort((a, b) => b[5] - a[5])
    const byTopic: Pull['byTopic'] = {}
    const counts: Partial<Record<Topic, number>> = {}
    for (const row of near) {
      const topic = kinds[row[2]][1]
      const count = (counts[topic] = (counts[topic] ?? 0) + 1)
      if (count <= 4) byTopic[topic] = (byTopic[topic] ?? 0) + row[5] * 0.75 ** (count - 1)
    }
    all.push({ entry, byTopic, score: near.slice(0, 8).reduce((sum, row, i) => sum + row[5] * 0.82 ** i, 0), best: near.slice(0, 3).map((row) => row[1]), ids: near.slice(0, 3).map((row) => `Q${row[0]}`) })
  }
  return (shared.tripPulls = all.sort((a, b) => b.score - a.score))
}

type SavedPull = [entry: number, score: number, byTopic: Pull['byTopic'], best: string[], ids: string[]]
/** The attractions as plain numbers, to be worked out before going online. */
export function savePulls(): SavedPull[] {
  const at = new Map(atlas().entries.map((entry, i) => [entry, i]))
  return attractions().map((p) => [at.get(p.entry)!, p.score, p.byTopic, p.best, p.ids])
}
/** Prepares everything from files that are already in memory. */
export function prepare(files: Record<string, unknown>, saved: SavedPull[]) {
  const { entries } = (shared.tripAtlas = build(<T>(name: string) => files[name] as T))
  shared.tripPulls = saved.map(([i, score, byTopic, best, ids]) => ({ entry: entries[i], score, byTopic, best, ids }))
}

/** The best places within a distance, without two that are next to each other. */
export function placesWithin(from: City, distance: number, topic: Topic | null, limit: number): { city: City; best: string[]; ids: string[]; score: number }[] {
  const chosen: Pull[] = []
  const apart = (a: Pull, b: Pull) => km({ lat: a.entry.row[2], lng: a.entry.row[3] }, { lat: b.entry.row[2], lng: b.entry.row[3] })
  const strength = (p: Pull) => (topic ? (p.byTopic[topic] ?? 0) : p.score)
  const near = attractions().map((p) => ({ p, away: km(from, { lat: p.entry.row[2], lng: p.entry.row[3] }) })).filter(({ p, away }) => away >= 40 && away <= distance && strength(p) > 0 && !SHUT.some((pair) => pair.includes(from.country) && pair.includes(p.entry.row[1]) && from.country !== p.entry.row[1]))
  // Somewhere closer is worth more, because less of the trip goes on getting there.
  const ranked = near.map(({ p, away }) => ({ p, value: strength(p) / (1 + away / (distance * 1.6)) + Math.log10(p.entry.row[4] + 10) * 3 })).sort((a, b) => b.value - a.value)
  for (const { p } of ranked) {
    if (chosen.length >= limit) break
    if (chosen.some((c) => apart(c, p) < 45)) continue
    // The same sights are close to many towns. Name the one people know and stay in.
    const known = (other: Pull) => Math.log10(other.entry.row[4] + 10) - (VAGUE.test(other.entry.row[0]) ? 2 : 0) - apart(other, p) / 45
    const base = near.map((n) => n.p).filter((other) => apart(other, p) <= 30 && strength(other) >= strength(p) * 0.6).sort((a, b) => known(b) - known(a))[0] ?? p
    if (!chosen.some((c) => apart(c, base) < 40)) chosen.push(base)
  }
  return chosen.map((p) => ({ city: { ...describe(p.entry), sights: [] }, best: p.best, ids: p.ids, score: strength(p) }))
}

export function findCity(ref: PlaceRef): City | null {
  const entry = find(ref)
  return entry && describe(entry)
}

/** Suggestions while typing a city name. */
export function searchCities(query: string, limit = 6): PlaceRef[] {
  const key = plain(query)
  if (key.length < 2) return []
  const { entries, byKey } = atlas()
  const scores = new Map<Entry, number>()
  const add = (entry: Entry, score: number) => scores.set(entry, Math.max(scores.get(entry) ?? 0, score + Math.log10(entry.row[4] + 10) * 4))
  for (const entry of byKey.get(key) ?? []) add(entry, 100)
  for (const [name, list] of byKey) if (name !== key && name.startsWith(key)) for (const entry of list) add(entry, 60)
  for (const entry of entries) {
    if (scores.has(entry)) continue
    if (key.length > 3 && (entry.key + entry.country).startsWith(key)) add(entry, 90)
    else if (key.length > 4 && nearlySame(entry.key, key)) add(entry, 35)
    else if (key.length > 3 && entry.key.includes(key)) add(entry, 20)
  }
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([{ row }]) => ({ city: row[0], country: row[1] }))
}
