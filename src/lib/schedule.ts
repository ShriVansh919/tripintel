import { km } from './geo.ts'
import type { City, Sight } from './types.ts'

// Times are minutes from midnight of the day in question.
const MORNING = 9 * 60
const EVENING = 18 * 60
const LUNCH_FROM = 12 * 60 + 15
const LUNCH_MINUTES = 60
/** Leaving the station, dropping the bags and getting ready. */
const SETTLE_IN = 60
/** Nobody wants to be sightseeing at nine after a night on a train. */
const SLOW_MORNING = 10 * 60 + 30
const EARLY = 6 * 60 + 30
const SHORTEST_DAY = 75

/** When sightseeing can start on each day, given when you arrive counted from the first midnight. Null is a day lost to travel. */
export function dayStarts(arrival: number, nights: number): (number | null)[] {
  return Array.from({ length: nights }, (_, day) => {
    const ready = arrival + SETTLE_IN - day * 1440
    if (arrival <= 0 || ready <= 0) return MORNING
    // An arrival after midnight but before dawn makes for a slow morning.
    const start = Math.ceil((ready < EARLY + SETTLE_IN ? Math.max(ready, SLOW_MORNING) : Math.max(ready, MORNING)) / 15) * 15
    return start > EVENING - SHORTEST_DAY ? null : start
  })
}

/** Minutes for sights in a day that starts at this time. */
export const roomFrom = (start: number | null) => (start === null ? 0 : Math.max(0, Math.min(400, EVENING - 20 - start - (start < LUNCH_FROM ? LUNCH_MINUTES : 0))))

/** Minutes for getting from one place to the next: on foot when close, otherwise by whatever is quickest. */
function hop(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const distance = km(from, to)
  return Math.max(5, Math.ceil((distance <= 1.3 ? distance * 16 : 12 + distance * (distance > 15 ? 1.6 : 3)) / 5) * 5)
}

/** Opening times for Monday to Sunday, in minutes. An empty day is closed. */
export type Week = [open: number, close: number][][]
export type Visit = { sight: Sight; from: number; until: number; warning: string | null }
export type Timetable = { visits: Visit[]; lunch: { after: number; from: number } | null }

const DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays']
export const clock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** Gives every sight a time, with a break for lunch. `weekday` is 0 for Monday, or null without dates. */
export function timetable(sights: Sight[], city: City, start: number | null, weekday: number | null, hours: Record<string, Week>): Timetable {
  let now = start ?? MORNING
  let lunch: Timetable['lunch'] = null
  const visits = sights.map((sight, i): Visit => {
    const minutes = i ? hop(sights[i - 1], sight) : hop(city, sight)
    if (!lunch && i && now >= LUNCH_FROM && now < 15 * 60) {
      lunch = { after: i - 1, from: now }
      now += LUNCH_MINUTES
    }
    // The first time is when to be there; getting there from the hotel comes before it unless it is far.
    if (i || minutes > 45) now += minutes
    const open = weekday === null ? undefined : hours[sight.id]?.[weekday]
    let warning: string | null = null
    if (open && !open.length) warning = `Closed on ${DAYS[weekday!]}`
    else if (open) {
      const slot = open.find(([, close]) => close - now >= Math.min(45, sight.minutes))
      if (!slot) warning = `Closes at ${clock(open.at(-1)![1])}`
      else if (slot[0] > now) {
        if (slot[0] - now <= 60) now = slot[0]
        else warning = `Opens at ${clock(slot[0])}`
      }
    }
    const visit = { sight, from: now, until: now + sight.minutes, warning }
    now = visit.until
    return visit
  })
  if (!lunch && visits.length && now >= LUNCH_FROM && now < 15 * 60 && visits[0].from < LUNCH_FROM) lunch = { after: visits.length - 1, from: now }
  return { visits, lunch }
}

const SHORT = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su']

/** Reads the common forms of OpenStreetMap opening hours. Null when it says something we can't be sure about. */
export function readHours(text: string): Week | null {
  const week: Week = Array.from({ length: 7 }, () => [])
  const clean = text.toLowerCase().replace(/monday|mon\b/g, 'mo').replace(/tuesday|tue\b/g, 'tu').replace(/wednesday|wed\b/g, 'we').replace(/thursday|thu\b/g, 'th').replace(/friday|fri\b/g, 'fr').replace(/saturday|sat\b/g, 'sa').replace(/sunday|sun\b/g, 'su').trim()
  if (clean === '24/7') return week.map(() => [[0, 1440]])
  let known = false
  for (const rule of clean.split(';').map((r) => r.trim()).filter(Boolean)) {
    if (/^ph\b/.test(rule)) continue
    const match = rule.match(/^((?:(?:mo|tu|we|th|fr|sa|su|ph)(?:\s*-\s*(?:mo|tu|we|th|fr|sa|su))?\s*,?\s*)*)(.*)$/)
    if (!match) return null
    const days = new Set<number>()
    for (const part of match[1].split(',').map((p) => p.trim()).filter(Boolean)) {
      const [a, b = a] = part.split('-').map((d) => SHORT.indexOf(d.trim()))
      if (part === 'ph') continue
      if (a < 0 || b < 0) return null
      for (let d = a; ; d = (d + 1) % 7) {
        days.add(d)
        if (d === b) break
      }
    }
    if (!days.size) SHORT.forEach((_, d) => days.add(d))
    const rest = match[2].trim()
    if (/^(off|closed)$/.test(rest)) {
      for (const d of days) week[d] = []
      known = true
      continue
    }
    const slots: [number, number][] = []
    for (const slot of rest.split(',')) {
      const times = slot.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/)
      if (!times) return null
      const [open, close] = [Number(times[1]) * 60 + Number(times[2]), Number(times[3]) * 60 + Number(times[4])]
      if (open > 1440 || close > 2880) return null
      slots.push([open, close <= open ? close + 1440 : close])
    }
    for (const d of days) week[d] = slots
    known = true
  }
  return known ? week : null
}
