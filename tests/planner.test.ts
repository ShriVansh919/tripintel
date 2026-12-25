import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, dayDate, daysBetween, duration, shortDate } from '../src/lib/dates.ts'
import { planDays, suggest } from '../src/lib/days.ts'
import { dayStarts, roomFrom } from '../src/lib/schedule.ts'
import { addSight, addStop, moveStop, removeSight, removeStop, setNights, setOrigin, setRide, setStay } from '../src/lib/edits.ts'
import { km, walkingOrder } from '../src/lib/geo.ts'
import { decodeTrip, encodeTrip } from '../src/lib/link.ts'
import { hotelLink, rideLink } from '../src/lib/links.ts'
import { currencyFor, FALLBACK_RATES, formatMoney, readAmount, roughly } from '../src/lib/money.ts'
import { buildPlan, fitBudget, nightCost, type Book } from '../src/lib/plan.ts'
import { pickRide, rideOptions } from '../src/lib/rides.ts'
import { routeOf } from '../src/lib/route.ts'
import { forgetTrip, readTrips, saveTrip } from '../src/lib/saved.ts'
import { keyOf, Trip } from '../src/lib/trip.ts'
import type { City, Sight, Topic } from '../src/lib/types.ts'

const topics: Topic[] = ['history', 'temples', 'museums', 'nature', 'city', 'fun']
let nextId = 1
const sightsNear = (lat: number, lng: number, count = 24): Sight[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `Q${nextId++}`, name: `Sight ${i}`, kind: ['Castle', 'Temple', 'Museum', 'Park', 'Square', 'Zoo'][i % 6], topic: topics[i % 6],
    lat: lat + Math.sin(i * 2.4) * 0.05, lng: lng + Math.cos(i * 2.4) * 0.05, minutes: 60 + (i % 3) * 30, fame: 100 - i * 3,
  }))
const city = (name: string, country: string, lat: number, lng: number, extra: Partial<City> = {}): City => ({
  name, country, lat, lng, level: 0.25, land: 1, region: '', rail: 'normal', airport: { code: name.slice(0, 3).toUpperCase(), km: 15, large: true },
  sights: sightsNear(lat, lng), ...extra,
})
const delhi = city('Delhi', 'India', 28.61, 77.21, { region: 'IN' })
const jaipur = city('Jaipur', 'India', 26.91, 75.79, { region: 'IN' })
const mumbai = city('Mumbai', 'India', 19.08, 72.88, { region: 'IN' })
const tokyo = city('Tokyo', 'Japan', 35.69, 139.69, { land: 2, level: 0.65, rail: 'fast' })
const kyoto = city('Kyoto', 'Japan', 35.01, 135.77, { land: 2, level: 0.65, rail: 'fast' })
const lahore = city('Lahore', 'Pakistan', 31.55, 74.34)
const athens = city('Athens', 'Greece', 37.98, 23.73, { land: 3, region: 'EU', level: 0.6 })
const santorini = city('Santorini', 'Greece', 36.39, 25.46, { land: 4, region: 'EU', level: 0.6, rail: 'none' })
const book: Book = Object.fromEntries([delhi, jaipur, mumbai, tokyo, kyoto, lahore, athens, santorini].map((c) => [keyOf({ city: c.name, country: c.country }), c]))
const stop = (c: City, nights: number): Trip['stops'][number] => ({ city: c.name, country: c.country, nights, stay: 'comfort', ride: null, days: planDays(c, nights, []) })
const trip = (overrides: Partial<Trip> = {}): Trip => ({
  title: 'Japan', origin: { city: 'Delhi', country: 'India' }, stops: [stop(tokyo, 3), stop(kyoto, 2)], rideHome: null, people: 2, start: '2027-03-12', budget: null, likes: [], ...overrides,
})
const rides = (a: City, b: City, people = 1) => rideOptions(a, b, people).map((o) => o.ride)

test('distances are right', () => {
  assert.ok(Math.abs(km(delhi, mumbai) - 1150) < 25)
  assert.ok(Math.abs(km(delhi, tokyo) - 5840) < 60)
  assert.equal(km(delhi, delhi), 0)
})

test('offers sensible ways to travel, best first', () => {
  assert.equal(rides(delhi, jaipur)[0], 'train')
  assert.equal(rides(delhi, mumbai)[0], 'flight')
  assert.equal(rides(tokyo, kyoto)[0], 'train')
  assert.deepEqual(rides(delhi, tokyo), ['flight'])
  assert.ok(rides(athens, santorini).includes('ferry'))
  assert.ok(!rides(athens, santorini).includes('train'))
})

test('does not offer trains or buses across closed borders', () => {
  assert.deepEqual(rides(delhi, lahore), ['flight'])
})

test('always finds a way, even with no airport', () => {
  const a = city('A', 'X', 0, 0, { airport: null, land: 8 })
  const b = city('B', 'Y', 0, 30, { airport: null, land: 9 })
  assert.equal(rideOptions(a, b, 1).length, 1)
})

test('prices are in a believable range', () => {
  const inr = (usd: number) => usd * 89
  const price = (a: City, b: City, ride: string) => inr(rideOptions(a, b, 1).find((o) => o.ride === ride)!.usd)
  const between = (value: number, low: number, high: number) => assert.ok(value >= low && value <= high, `${Math.round(value)} not in ${low} to ${high}`)
  between(price(delhi, jaipur, 'train'), 500, 1600)
  between(price(delhi, jaipur, 'car'), 3000, 7000)
  between(price(delhi, mumbai, 'flight'), 3500, 8500)
  between(price(delhi, tokyo, 'flight'), 20000, 38000)
  between(price(tokyo, kyoto, 'train'), 4500, 10000)
  between(inr(nightCost(delhi, 'comfort', 2)), 2500, 5500)
  between(inr(nightCost(tokyo, 'comfort', 2)), 6000, 12000)
})

test('groups pay per seat, but share cars and rooms', () => {
  const cost = (people: number, ride: string) => rideOptions(delhi, jaipur, people).find((o) => o.ride === ride)!.usd
  assert.equal(Math.round(cost(4, 'train')), Math.round(cost(1, 'train') * 4))
  assert.equal(cost(4, 'car'), cost(1, 'car'))
  assert.equal(cost(5, 'car'), cost(1, 'car') * 2)
  assert.equal(nightCost(delhi, 'comfort', 1), nightCost(delhi, 'comfort', 2))
  assert.equal(nightCost(delhi, 'comfort', 3), nightCost(delhi, 'comfort', 2) * 2)
})

test('keeps a chosen ride only while it is possible', () => {
  const options = rideOptions(delhi, jaipur, 1)
  assert.equal(pickRide(options, 'bus').ride, 'bus')
  assert.equal(pickRide(options, 'ferry'), options[0])
})

test('fills every day without repeating a sight', () => {
  const days = planDays(tokyo, 4, [])
  assert.equal(days.length, 4)
  assert.ok(days.every((day) => day.length >= 1 && day.length <= 4))
  assert.equal(new Set(days.flat()).size, days.flat().length)
  assert.deepEqual(days, planDays(tokyo, 4, []))
})

test('gives less to do after a long journey', () => {
  const [first] = planDays(tokyo, 1, [], dayStarts(12 * 60, 1).map(roomFrom))
  const [full] = planDays(tokyo, 1, [])
  assert.ok(first.length < full.length)
})

test('follows interests', () => {
  const count = (likes: Topic[]) => planDays(tokyo, 2, likes).flat().filter((id) => tokyo.sights.find((s) => s.id === id)!.topic === 'nature').length
  assert.ok(count(['nature']) > count([]))
})

test('copes with cities that have few or no sights', () => {
  assert.deepEqual(planDays({ ...tokyo, sights: [] }, 3, []), [[], [], []])
  assert.equal(planDays({ ...tokyo, sights: tokyo.sights.slice(0, 1) }, 3, []).flat().length, 1)
  assert.deepEqual(suggest({ ...tokyo, sights: [] }, [], []), [])
})

test('orders a day as a walk', () => {
  const line = [{ lat: 0, lng: 0 }, { lat: 0, lng: 3 }, { lat: 0, lng: 1 }, { lat: 0, lng: 2 }]
  assert.deepEqual(walkingOrder(line).map((p) => p.lng), [0, 1, 2, 3])
  assert.deepEqual(walkingOrder([]), [])
})

test('builds a plan with a way there, between and home', () => {
  const plan = buildPlan(trip(), book)!
  assert.deepEqual(plan.legs.map((l) => `${l.from.name}-${l.to.name}`), ['Delhi-Tokyo', 'Tokyo-Kyoto', 'Kyoto-Delhi'])
  assert.equal(plan.nights, 5)
  assert.equal(plan.end, '2027-03-17')
  assert.deepEqual(plan.stops[1].days.map((d) => [d.number, d.date]), [[4, '2027-03-15'], [5, '2027-03-16']])
  const { total, ...parts } = plan.costs
  assert.ok(Math.abs(total - Object.values(parts).reduce((a, b) => a + b)) < 1e-9)
  assert.equal(buildPlan(trip({ origin: null }), book)!.legs.length, 1)
  assert.equal(buildPlan(trip({ origin: { city: 'Nowhere', country: '' } }), book), null)
})

test('spends the budget on nicer stays, and saves when money is tight', () => {
  const stayFor = (usd: number) => fitBudget(trip(), book, usd).stops[0].stay
  const total = (t: Trip) => buildPlan(t, book)!.costs.total
  assert.equal(stayFor(1e6), 'luxury')
  assert.equal(stayFor(10), 'simple')
  const comfort = total(trip())
  assert.equal(stayFor(comfort + 1), 'comfort')
  assert.ok(total(fitBudget(trip({ people: 1 }), book, 10)) <= total({ ...trip({ people: 1 }), stops: trip().stops.map((s) => ({ ...s, stay: 'simple' as const })) }))
})

test('changing nights keeps the days already planned', () => {
  const before = trip()
  const longer = setNights(before, 0, 4, book)
  assert.deepEqual(longer.stops[0].days.slice(0, 3), before.stops[0].days)
  assert.equal(longer.stops[0].days.length, 4)
  assert.equal(new Set(longer.stops[0].days.flat()).size, longer.stops[0].days.flat().length)
  assert.equal(setNights(before, 0, 1, book).stops[0].days.length, 1)
  assert.equal(setNights(before, 0, 0, book), before)
})

test('adds a city where it fits the route', () => {
  const north = trip({ stops: [stop(jaipur, 2)], title: 'India' })
  const added = addStop(north, { city: 'Mumbai', country: 'India' }, book)
  assert.equal(added.trip.stops.length, 2)
  assert.ok(added.index >= 0)
  assert.equal(added.trip.stops[added.index].days.length, 2)
  assert.equal(addStop(north, { city: 'Atlantis', country: '' }, book).index, -1)
})

test('moving or removing a stop forgets rides that no longer exist', () => {
  let t = trip({ stops: [stop(delhi, 1), stop(jaipur, 1), stop(mumbai, 1)], origin: null })
  t = setRide(setRide(t, 1, 'bus'), 2, 'train')
  assert.deepEqual(removeStop(t, 1).stops.map((s) => s.ride), [null, null])
  assert.deepEqual(moveStop(t, 0, 1).stops.map((s) => s.city), ['Jaipur', 'Delhi', 'Mumbai'])
  assert.deepEqual(moveStop(t, 0, 1).stops.map((s) => s.ride), [null, null, null])
  assert.equal(moveStop(t, 0, -1), t)
  const single = trip({ stops: [stop(tokyo, 1)] })
  assert.equal(removeStop(single, 0), single)
  assert.equal(setRide(trip(), 2, 'flight').rideHome, 'flight')
})

test('adds and removes sights', () => {
  const t = trip()
  const id = t.stops[0].days[0][0]
  const without = removeSight(t, 0, id)
  assert.ok(!without.stops[0].days.flat().includes(id))
  const back = addSight(without, 0, 2, id, book)
  assert.ok(back.stops[0].days[2].includes(id))
  assert.deepEqual(addSight(back, 0, 0, id, book), back)
  assert.equal(setStay(t, 1, 'luxury').stops[1].stay, 'luxury')
  assert.ok(!suggest(tokyo, back.stops[0].days.flat(), []).some((s) => back.stops[0].days.flat().includes(s.id)))
})

test('share links survive a round trip, including other scripts', () => {
  const t = trip({ title: 'जापान 🗾 “spring”', budget: { amount: 150000, currency: 'INR' }, likes: ['nature', 'temples'] })
  const link = encodeTrip(t)
  assert.match(link, /^[\w-]+$/)
  assert.ok(link.length < 900, `${link.length}`)
  assert.deepEqual(decodeTrip(link), t)
})

test('broken or tampered links are refused', () => {
  const pack = (value: unknown) => btoa(JSON.stringify(value))
  const good = JSON.parse(atob(encodeTrip(trip()).replaceAll('-', '+').replaceAll('_', '/')))
  const change = (index: number, value: unknown) => pack(good.with(index, value))
  for (const bad of ['', '%%%', 'abc', pack(null), pack({}), pack([2]), change(3, []), change(5, 99), change(6, 'soon'), change(1, ''), change(3, good[3].map((s: unknown[]) => s.with(2, 9999))), 'a'.repeat(30_000)]) {
    assert.equal(decodeTrip(bad), null)
  }
})

test('dates, durations and money read well', () => {
  assert.equal(addDays('2027-02-27', 3), '2027-03-02')
  assert.equal(daysBetween('2027-03-12', '2027-03-17'), 5)
  assert.equal(shortDate('2027-03-12'), '12 Mar')
  assert.equal(dayDate('2027-03-12'), 'Fri 12 Mar')
  assert.deepEqual([45, 120, 150, 700].map(duration), ['45 min', '2 h', '2 h 30 min', '12 h'])
  assert.equal(formatMoney(150000, 'INR'), '₹1,50,000')
  assert.equal(formatMoney(1500, 'USD'), '$1,500')
  assert.deepEqual([14932, 142350, 0, 87].map((n) => roughly(n)), [15000, 140000, 0, 87])
})

test('changing where the trip starts resets the journeys at both ends', () => {
  const before = trip({ origin: { city: 'Delhi', country: 'India' }, rideHome: 'flight', stops: [stop(tokyo, 2), stop(kyoto, 2)].map((s) => ({ ...s, ride: 'bus' as const })) })
  const after = setOrigin(before, { city: 'Mumbai', country: 'India' })
  assert.deepEqual([after.origin?.city, after.rideHome, after.stops[0].ride, after.stops[1].ride], ['Mumbai', null, null, 'bus'])
})

test('the drawn route follows the plan, there and back', () => {
  const there = routeOf(buildPlan(trip({ origin: { city: 'Delhi', country: 'India' }, stops: [stop(tokyo, 2), stop(kyoto, 2)] }), book)!)
  assert.deepEqual(there.points.map((p) => [p.name, p.home]), [['Delhi', true], ['Tokyo', false], ['Kyoto', false]])
  assert.deepEqual(there.lines, [{ from: 0, to: 1, air: true, home: false }, { from: 1, to: 2, air: false, home: false }, { from: 2, to: 0, air: true, home: true }])
  const local = routeOf(buildPlan(trip({ origin: null, stops: [stop(tokyo, 2), stop(kyoto, 2)] }), book)!)
  assert.deepEqual([local.points.length, local.lines.length, local.lines[0].from, local.lines[0].to], [2, 1, 0, 1])
  assert.equal(routeOf(buildPlan(trip({ origin: null, stops: [stop(tokyo, 2)] }), book)!).lines.length, 0)
})

test('prices use the budget currency, then the home country, then rupees', () => {
  const pick = (origin: string | null, currency: string | null) => currencyFor({ origin: origin ? { city: 'X', country: origin } : null, budget: currency ? { amount: 1, currency } : null }, FALLBACK_RATES)
  assert.deepEqual([pick('India', null), pick('Germany', null), pick('India', 'USD'), pick(null, null), pick('Bhutan', null), pick('India', 'ZZZ')], ['INR', 'EUR', 'USD', 'INR', 'INR', 'INR'])
})

test('live price links carry the trip details', () => {
  const [flight] = rideOptions(delhi, tokyo, 2)
  const url = new URL(rideLink(flight, { city: 'Delhi', country: 'India' }, { city: 'Tokyo', country: 'Japan' }, '2027-03-28', 2))
  assert.equal(url.searchParams.get('q'), `One way flights from ${flight.from} to ${flight.to} on 2027-03-28 for 2 adults`)
  const hotel = new URL(hotelLink({ city: 'Tokyo', country: 'Japan' }, '2027-03-28', '2027-03-31', 3))
  assert.deepEqual([hotel.searchParams.get('ss'), hotel.searchParams.get('checkin'), hotel.searchParams.get('no_rooms')], ['Tokyo, Japan', '2027-03-28', '2'])
  assert.equal(new URL(hotelLink({ city: 'Singapore', country: 'Singapore' }, null, null, 1)).searchParams.get('ss'), 'Singapore')
})

test('saved trips survive bad storage and keep the newest first', () => {
  const memory = new Map<string, string>()
  Object.assign(globalThis, { dispatchEvent: () => true, localStorage: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) } })
  const code = encodeTrip(trip({ title: 'One' }))
  saveTrip('a', code); saveTrip('b', encodeTrip(trip({ title: 'Two' }))); saveTrip('a', code)
  assert.deepEqual(readTrips().map((t) => t.trip.title), ['One', 'Two'])
  assert.equal(readTrips(), readTrips())
  forgetTrip('a')
  assert.deepEqual(readTrips().map((t) => t.id), ['b'])
  for (let i = 0; i < 20; i++) saveTrip(`t${i}`, code)
  assert.deepEqual([readTrips().length, readTrips()[0].id], [12, 't19'])
  for (const bad of ['nonsense', '{}', '[1,["x"],["y","zz"]]']) {
    memory.set('tripintel:trips', bad)
    assert.deepEqual(readTrips(), [])
  }
})

test('reads amounts the way people type them', () => {
  assert.deepEqual(['1,50,000', '1.5 lakh', '2k', '₹80000', '3 L', '1.2 cr', '', 'lots', '0'].map(readAmount), [150000, 150000, 2000, 80000, 300000, 12000000, null, null, null])
})

test('spends each day in one part of the city', () => {
  // Three corners of a city, with sights listed so that the most famous alternate between corners.
  const corners = [[35, 135], [35.06, 135], [35.03, 135.08]]
  const sights = Array.from({ length: 9 }, (_, i): Sight => ({
    id: `Q${i + 1}`, name: `S${i}`, kind: `K${i}`, topic: topics[i % 6], minutes: 60, fame: 100 - i, lat: corners[i % 3][0] + i * 0.0004, lng: corners[i % 3][1],
  }))
  const town = city('Town', 'Japan', 35.03, 135.03, { sights })
  const days = planDays(town, 3, [])
  assert.equal(days.flat().length, 9)
  for (const day of days) assert.equal(new Set(day.map((id) => (Number(id.slice(1)) - 1) % 3)).size, 1, `mixed day: ${day}`)
})
