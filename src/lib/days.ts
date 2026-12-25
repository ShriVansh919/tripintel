import { km, pathLength, walkingOrder } from './geo.ts'
import type { City, Sight, Topic } from './types.ts'

const FULL_DAY = 400
const MAX_PER_DAY = 4

/** Time a sight takes, including getting there. Places far outside the city take longer to reach. */
const timeFor = (sight: Sight, city: City) => sight.minutes + 25 + Math.max(0, km(sight, city) - 6) * 3


/** Picks well-known sights that match the traveller's interests, without repeating the same kind too often. */
function choose(city: City, likes: Topic[], skip: Set<string>, minutes: number, limit: number) {
  const left = city.sights.filter((s) => !skip.has(s.id))
  const seen = new Map<string, number>()
  const chosen: Sight[] = []
  let time = 0
  while (left.length && chosen.length < limit) {
    let best = 0
    let bestScore = -1
    for (let i = 0; i < left.length; i++) {
      const s = left[i]
      const repeats = (seen.get(s.kind) ?? 0) + (seen.get(s.topic) ?? 0) * 0.35
      const score = (s.fame * (likes.includes(s.topic) ? 1.9 : 1) * 0.78 ** repeats) / (1 + Math.max(0, km(s, city) - 5) / 18)
      if (score > bestScore) [best, bestScore] = [i, score]
    }
    const [sight] = left.splice(best, 1)
    const cost = timeFor(sight, city)
    if (time + cost > minutes) {
      if (time > minutes * 0.75) break
      continue
    }
    time += cost
    seen.set(sight.kind, (seen.get(sight.kind) ?? 0) + 1)
    seen.set(sight.topic, (seen.get(sight.topic) ?? 0) + 1)
    chosen.push(sight)
  }
  return chosen
}

/** Moves or swaps one sight between two days if that means less walking. Returns whether it did. */
function improve(days: Sight[][], a: number, b: number, room: number[], city: City) {
  const [dayA, dayB] = [days[a], days[b]]
  const fits = (day: Sight[], before: Sight[], minutes: number) =>
    day.length <= MAX_PER_DAY && day.length >= Math.min(2, before.length) && day.reduce((sum, s) => sum + timeFor(s, city), 0) <= minutes
  const now = pathLength(walkingOrder(dayA)) + pathLength(walkingOrder(dayB))
  // -1 stands for "nothing", which turns a swap into a move.
  for (let i = -1; i < dayA.length; i++) for (let j = -1; j < dayB.length; j++) {
    const nextA = [...dayA.filter((_, n) => n !== i), ...(j < 0 ? [] : [dayB[j]])]
    const nextB = [...dayB.filter((_, n) => n !== j), ...(i < 0 ? [] : [dayA[i]])]
    if (!fits(nextA, dayA, room[a]) || !fits(nextB, dayB, room[b])) continue
    if (now - pathLength(walkingOrder(nextA)) - pathLength(walkingOrder(nextB)) < 0.3) continue
    ;[days[a], days[b]] = [nextA, nextB]
    return true
  }
  return false
}

function shortenWalks(days: Sight[][], room: number[], city: City) {
  for (let better = true, pass = 0; better && pass < 6; pass++) {
    better = false
    for (let a = 0; a < days.length; a++) for (let b = a + 1; b < days.length; b++) while (improve(days, a, b, room, city)) better = true
  }
}

/** Fills days with sights, keeping each day in one part of the city. Returns sight ids for each day. */
export function planDays(city: City, nights: number, likes: Topic[], firstDay: number | number[] = FULL_DAY, skip: Iterable<string> = []): string[][] {
  // One number is the time left on the first day; a list has one for each day.
  const room = Array.from({ length: nights }, (_, i) => (typeof firstDay === 'number' ? (i ? FULL_DAY : firstDay) : (firstDay[i] ?? FULL_DAY)))
  const left = choose(city, likes, new Set(skip), room.reduce((a, b) => a + b, 0), nights * MAX_PER_DAY)
  const days: Sight[][] = room.map(() => [])
  const used = room.map(() => 0)

  // Give each day its own famous sight first, longest days first. Then place the rest, best first, where they fit closest.
  const order = room.map((_, i) => i).sort((a, b) => room[b] - room[a] || a - b)
  for (const day of order) {
    const i = left.findIndex((s) => timeFor(s, city) <= room[day])
    if (i < 0) continue
    const [sight] = left.splice(i, 1)
    days[day].push(sight)
    used[day] += timeFor(sight, city)
  }
  for (const sight of left) {
    const cost = timeFor(sight, city)
    const nearest = (day: number) => Math.min(...days[day].map((s) => km(s, sight)))
    const [day] = order.filter((d) => days[d].length && days[d].length < MAX_PER_DAY && used[d] + cost <= room[d]).sort((a, b) => nearest(a) - nearest(b))
    if (day === undefined) continue
    days[day].push(sight)
    used[day] += cost
  }
  shortenWalks(days, room, city)
  return days.map((day) => walkingOrder(day).map((s) => s.id))
}

const INDOORS = new Set(['Art museum', 'Museum', 'Planetarium', 'Aquarium', 'Shopping', 'Bazaar', 'Arts centre', 'Opera house', 'Theatre', 'Show', 'Cathedral', 'Basilica', 'Historic house'])
export const isIndoors = (sight: Sight) => INDOORS.has(sight.kind)

/** Sights to offer for a day: well known, and close to what is already planned. */
export function suggest(city: City, used: Iterable<string>, day: Sight[], count = 6, fits: (sight: Sight) => boolean = () => true): Sight[] {
  const taken = new Set(used)
  const near = (s: Sight) => (day.length ? Math.min(...day.map((d) => km(d, s))) : km(s, city))
  return city.sights
    .filter((s) => !taken.has(s.id) && fits(s))
    .map((s) => ({ s, score: s.fame / (1 + near(s) / 5) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map(({ s }) => s)
}
