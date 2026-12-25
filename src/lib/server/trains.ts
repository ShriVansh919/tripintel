import 'server-only'
import { z } from 'zod'
import { addDays, daysBetween, weekdayOf } from '../dates.ts'
import type { Train } from '../trip.ts'
import type { Point } from '../types.ts'

const RAIL = 'HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL,REGIONAL_RAIL,REGIONAL_FAST_RAIL'
const Place = z.object({ name: z.string(), tz: z.string().optional() })
const Leg = z.object({
  mode: z.string(), from: Place, to: Place, startTime: z.string(), endTime: z.string(),
  routeShortName: z.string().optional(), routeLongName: z.string().optional(), displayName: z.string().optional(),
})
const Reply = z.object({ itineraries: z.array(z.object({ legs: z.array(Leg) })) })

/** What a clock on the wall says there, as a date and minutes from midnight. */
function wall(time: string, zone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(time)).map((p) => [p.type, p.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) }
}

/** Timetables often shout: "NEW DELHI JN." reads better as "New Delhi Jn". */
const calm = (name: string) => (name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s(.-])\p{L}/gu, (letter) => letter.toUpperCase()) : name).replace(/\.$/, '').slice(0, 60)
const KEEP_CAPITALS = /\b(Sf|Exp|Memu|Emu|Ac)\b/g
const trainName = (name: string) => (/<->|→/.test(name) ? '' : calm(name)).replace(KEEP_CAPITALS, (word) => (word === 'Exp' ? 'Express' : word === 'Sf' ? 'Superfast' : word.toUpperCase()))

const JAPANESE: [RegExp, string][] = [[/のぞみ/, 'Nozomi '], [/ひかり/, 'Hikari '], [/こだま/, 'Kodama '], [/さくら/, 'Sakura '], [/みずほ/, 'Mizuho '], [/はやぶさ/, 'Hayabusa '], [/やまびこ/, 'Yamabiko '], [/かがやき/, 'Kagayaki '], [/はくたか/, 'Hakutaka '], [/号$/, '']]
const readable = (name: string) => JAPANESE.reduce((text, [from, to]) => text.replace(from, to), name)

/** Turns a timetable answer into direct trains that leave on the date, in order. */
export function readTrains(reply: unknown, date: string): Train[] {
  const found = new Map<string, Train>()
  for (const { legs } of Reply.parse(reply).itineraries) {
    const rail = legs.filter((leg) => leg.mode !== 'WALK' && leg.mode !== 'CAR')
    if (rail.length !== 1) continue
    const [{ from, to, startTime, endTime, routeShortName = '', routeLongName = '', displayName = '' }] = rail
    const leave = wall(startTime, from.tz ?? 'UTC')
    const arrive = wall(endTime, to.tz ?? from.tz ?? 'UTC')
    if (leave.date !== date) continue
    const short = readable(routeShortName || displayName)
    const number = short.length <= 12 ? short : ''
    const train: Train = {
      number, name: trainName(routeLongName && routeLongName !== number ? routeLongName : number ? '' : short), from: calm(from.name), to: calm(to.name), date,
      leave: leave.minutes, arrive: arrive.minutes + daysBetween(date, arrive.date) * 1440, minutes: Math.round((Date.parse(endTime) - Date.parse(startTime)) / 60_000),
    }
    const key = `${number || train.name}|${number ? '' : train.leave}`
    const known = found.get(key)
    if (!known) found.set(key, train)
  }
  const trains = [...found.values()].sort((a, b) => a.leave - b.leave)
  const quickest = Math.min(...trains.map((t) => t.minutes))
  // A stopping train that takes far longer than the rest is only noise.
  return trains.filter((t) => t.minutes > 0 && t.minutes <= Math.max(quickest * 2, quickest + 90))
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Asks for direct trains from stations within some minutes of both centres. */
async function ask(from: Point, to: Point, date: string, reach: number): Promise<Train[]> {
  const midnight = new Date(Date.parse(`${date}T00:00:00Z`) - Math.round(from.lng / 15) * 3_600_000 - 3_600_000)
  const query = new URLSearchParams({
    fromPlace: `${from.lat.toFixed(4)},${from.lng.toFixed(4)}`, toPlace: `${to.lat.toFixed(4)},${to.lng.toFixed(4)}`, time: midnight.toISOString(),
    transitModes: RAIL, searchWindow: String(26 * 3600), numItineraries: '10', language: 'en',
    preTransitModes: 'WALK,CAR', postTransitModes: 'WALK,CAR', maxPreTransitTime: String(reach * 60), maxPostTransitTime: String(reach * 60),
  })
  // They ask apps to say how to reach the people behind them.
  const contact = process.env.TRANSIT_CONTACT
  const send = () => fetch(`https://api.transitous.org/api/v1/plan?${query}`, {
    headers: { 'user-agent': `trip-planner/1.0${contact ? ` (${contact})` : ''}` }, next: { revalidate: 86_400 }, signal: AbortSignal.timeout(14_000),
  })
  let response = await send()
  if (response.status === 429) {
    await pause(1500)
    response = await send()
  }
  if (!response.ok) throw new Error(`status ${response.status}`)
  return readTrains(await response.json(), date)
}

/** Real direct trains between two cities on a date, from the open timetables that Transitous collects. Central stations come first. */
export async function findTrains(from: Point, to: Point, date: string): Promise<Train[]> {
  const central = await ask(from, to, date, 14)
  return central.length ? central : ask(from, to, date, 50)
}

/** The same weekday two to three weeks away, or a Tuesday without dates. Many trains only run on some weekdays. */
export function usualDate(today: string, like?: string) {
  const weekday = like ? weekdayOf(like) : 1
  let date = addDays(today, 14)
  while (weekdayOf(date) !== weekday) date = addDays(date, 1)
  return date
}

/** Railways publish timetables a month or two ahead. Beyond that, a similar day stands in, and its date says so. */
export async function trainsFor(from: Point, to: Point, today: string, date?: string): Promise<{ date: string; trains: Train[] }> {
  const ahead = date ? daysBetween(today, date) : -1
  if (date && ahead >= 0 && ahead <= 60) return { date, trains: await findTrains(from, to, date) }
  const usual = usualDate(today, date)
  return { date: usual, trains: await findTrains(from, to, usual) }
}
