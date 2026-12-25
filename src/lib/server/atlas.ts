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

function build() {
  const entries = load<PlaceRow[]>('places.json').map((row): Entry => ({ row, key: plain(row[0]), country: plain(row[1]) }))
  const byKey = new Map<string, Entry[]>()
  const remember = (key: string, entry: Entry) => {
    const list = byKey.get(key)
    if (!list) byKey.set(key, [entry])
    else if (!list.includes(entry)) list.push(entry)
  }
  for (const entry of entries) remember(entry.key, entry)
  for (const [alias, index] of load<[string, number][]>('aliases.json')) remember(alias, entries[index])
  for (const list of byKey.values()) list.sort((a, b) => b.row[4] - a.row[4])

  const { kinds, rows } = load<{ kinds: [label: string, topic: Topic, minutes: number][]; rows: SightRow[] }>('sights.json')
  const grid = new Map<string, SightRow[]>()
  for (const row of rows) {
    const cell = cellOf(row[3], row[4])
    const list = grid.get(cell)
    if (list) list.push(row)
    else grid.set(cell, [row])
  }
  const countries = load<Record<string, [level: number, region: string, rail: City['rail']]>>('countries.json')
  return { entries, byKey, kinds, grid, countries }
}

let cached: ReturnType<typeof build> | undefined
const atlas = () => (cached ??= build())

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
