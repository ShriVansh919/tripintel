import assert from 'node:assert/strict'
import { test } from 'node:test'
import facts from '../src/data/facts.json' with { type: 'json' }
import visas from '../src/data/visas.json' with { type: 'json' }
import { dateSpan } from '../src/lib/dates.ts'
import type { Facts } from '../src/lib/guide.ts'
import { arrivalView, dayView, embedUrl, legView, openUrl, tripView } from '../src/lib/map-view.ts'
import type { Leg, Plan, PlannedStop } from '../src/lib/plan.ts'
import { clockGap, emergencyText, packing, plugText, railTasks, visaText } from '../src/lib/ready.ts'
import { monthly } from '../src/lib/server/climate.ts'
import { comfort } from '../src/lib/server/season.ts'
import type { City, Ride, Sight } from '../src/lib/types.ts'

const FACTS = facts as unknown as Record<string, Facts>
const city = (name: string, country = 'India', lat = 27): City => ({ name, country, lat, lng: 78, level: 0.25, land: 1, region: 'IN', rail: 'normal', airport: null, sights: [] })
const sight = (name: string, lat: number): Sight => ({ id: `Q${lat}`, name, kind: 'Fort', topic: 'history', minutes: 60, fame: 50, lat, lng: 78 })
const leg = (from: City, to: City, ride: Ride, date: string | null = null): Leg => ({ from, to, options: [], ride: { ride, minutes: 100, usd: 5, ...(ride === 'flight' && { from: 'DEL', to: 'BOM' }) }, home: false, date, train: null })
const day = (...sights: Sight[]) => ({ number: 1, date: null, sights, start: 540 })
const [delhi, agra, jaipur, rome] = [city('Delhi'), city('Agra'), city('Jaipur'), city('Rome', 'Italy')]

test('the map follows a day, a journey and the whole trip', () => {
  const near = dayView(day(sight('A', 27), sight('B', 27.005)), agra)
  assert.equal(near.kind === 'route' && near.by, 'walk')
  const far = dayView(day(sight('A', 27), sight('B', 27.2), sight('C', 27.3)), agra)
  assert.equal(far.kind === 'route' && far.by, 'drive')
  const url = new URL(embedUrl(far))
  assert.equal(url.searchParams.get('saddr'), 'A, Agra, India')
  assert.equal(url.searchParams.get('daddr'), 'B, Agra, India to:C, Agra, India')
  assert.equal(url.searchParams.get('output'), 'embed')
  assert.equal(new URL(openUrl(far)).searchParams.get('waypoints'), 'B, Agra, India')
  assert.equal(dayView(day(), agra).kind, 'place')

  assert.deepEqual((legView(leg(delhi, rome, 'flight')) as { stops: string[] }).stops, ['Delhi, India', 'DEL airport'])
  assert.equal((legView(leg(delhi, agra, 'train')) as { by: string }).by, 'transit')
})

test('the trip map leaves flights out', () => {
  const stops = [{ city: agra }, { city: jaipur }, { city: rome }] as PlannedStop[]
  const plan = (...legs: Leg[]) => ({ legs, stops }) as unknown as Plan
  assert.deepEqual((tripView(plan(leg(delhi, agra, 'train'), leg(agra, jaipur, 'bus'), leg(jaipur, rome, 'flight'))) as { stops: string[] }).stops, ['Delhi, India', 'Agra, India', 'Jaipur, India'])
  assert.equal(tripView(plan(leg(delhi, rome, 'flight'))).kind, 'place')
  assert.equal(arrivalView({ city: agra, days: [day(sight('Taj Mahal', 27))] } as unknown as PlannedStop, undefined).label, 'Station to Taj Mahal')
})

test('says when Indian train tickets go on sale', () => {
  const legs = [leg(delhi, agra, 'train', '2027-03-20'), leg(agra, jaipur, 'train', '2027-01-10'), leg(jaipur, rome, 'flight', '2027-03-25')]
  const [now, later, ...rest] = railTasks({ legs }, '2026-12-25')
  assert.match(now.text, /^Agra to Jaipur is already on sale/)
  assert.equal(later.text, 'On sale from 19 Jan at 8:00.')
  assert.equal(rest.length, 0)
  assert.deepEqual(railTasks({ legs: [leg(jaipur, rome, 'train')] }, '2026-12-25'), [])
})

test('knows visas, plugs and emergency numbers', () => {
  const rules = visas as unknown as Record<string, Record<string, never>>
  assert.equal(visaText(rules.IN.FR, 'India', 'France').title, 'Visa needed')
  assert.equal(visaText(60, 'India', 'Thailand').text, 'With a passport from India you can stay in Thailand for up to 60 days.')
  assert.equal(emergencyText(FACTS.Japan.emergency), 'Police 110, ambulance and fire 119.')
  assert.equal(emergencyText(FACTS.India.emergency), 'Call 112 for any emergency.')
  assert.equal(plugText(FACTS.Japan, FACTS.India)?.title, 'Bring an adapter')
  assert.equal(plugText(FACTS['United Kingdom'], FACTS.India)?.title, 'Bring an adapter')
  assert.equal(plugText(FACTS.France, FACTS.India)?.title, 'Adapter for some plugs')
  assert.equal(plugText(FACTS.Nepal, FACTS.India)?.title, 'No adapter')
  for (const [name, { currency, emergency }] of Object.entries(FACTS)) for (const numbers of Object.values(emergency)) assert.ok(numbers!.every((n) => /^\d{2,5}$/.test(n)) && /^([A-Z]{3})?$/.test(currency), name)
})

test('packs for the weather and the plans', () => {
  const titles = (high: number, low: number, wetDays: number, kinds: string[] = []) => packing({ high, low, wetDays, days: 10 }, [], new Set(kinds), [], false).map((t) => t.title)
  assert.ok(titles(22, 8, 0).includes('Jacket and a sweater'))
  assert.ok(titles(33, 26, 6).includes('Rain jacket or umbrella'))
  assert.ok(!titles(33, 26, 1).includes('Rain jacket or umbrella'))
  assert.ok(titles(33, 26, 1, ['Temple']).includes('Something to cover shoulders and knees'))
  assert.ok(packing(null, [], new Set(), [], true).some((t) => t.title === 'Passport and copies'))
})

test('time difference and typical months', () => {
  const winter = new Date('2027-01-10T12:00:00Z')
  assert.equal(clockGap('Asia/Tokyo', 'Asia/Kolkata', winter), 210)
  assert.equal(clockGap('America/New_York', 'Asia/Kolkata', winter), -630)
  const time = Array.from({ length: 12 }, (_, m) => [1, 2].map((d) => `2025-${String(m + 1).padStart(2, '0')}-0${d}`)).flat()
  const months = monthly({ daily: { time, temperature_2m_max: time.map((_, i) => 20 + i), temperature_2m_min: time.map(() => 10), precipitation_sum: time.map((_, i) => (i % 2 ? 5 : 0)) } })
  assert.deepEqual(months[0], { high: 21, low: 10, wet: 15 })
  assert.equal(months.length, 12)
})

test('writes two dates as short as they can be', () => {
  assert.equal(dateSpan('2027-11-12', '2027-11-14'), '12 to 14 Nov')
  assert.equal(dateSpan('2027-11-30', '2027-12-02'), '30 Nov to 2 Dec')
})

test('knows which months are pleasant', () => {
  assert.ok(comfort([26, 13, 1]) > 95)
  assert.ok(comfort([14, 7, 9]) < 60)
  assert.ok(comfort([41, 27, 1]) < 30)
  assert.ok(comfort([31, 25, 25]) < 40)
})
