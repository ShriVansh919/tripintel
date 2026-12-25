import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findCity, searchCities } from '../src/lib/server/atlas.ts'
import { composeTrip } from '../src/lib/server/compose.ts'
import { sampleOutline } from '../src/lib/server/samples.ts'
import { SAMPLES } from '../src/lib/samples.ts'
import { FALLBACK_RATES } from '../src/lib/money.ts'
import { buildPlan } from '../src/lib/plan.ts'
import { rideOptions } from '../src/lib/rides.ts'
import { keyOf } from '../src/lib/trip.ts'
import { km } from '../src/lib/geo.ts'

const city = (name: string, country = '') => findCity({ city: name, country })!
const named = (name: string, country = '') => { const c = findCity({ city: name, country }); return c && `${c.name}, ${c.country}` }

test('finds cities by the names people use', () => {
  const cases: [string, string, string | null][] = [
    ['Kyoto', 'Japan', 'Kyoto, Japan'], ['Bengaluru', 'India', 'Bangalore, India'], ['Pondicherry', 'India', 'Puducherry, India'], ['Coorg', 'India', 'Madikeri, India'],
    ['Machu Picchu', 'Peru', 'Aguas Calientes, Peru'], ['Ha Long Bay', 'Vietnam', 'Ha Long, Vietnam'], ['Bali', 'Indonesia', 'Bali, Indonesia'], ['New York City', 'USA', 'New York, United States'],
    ['Edinburgh', 'Scotland', 'Edinburgh, United Kingdom'], ['Dubai', 'UAE', 'Dubai, United Arab Emirates'], ['Hong Kong', 'China', 'Hong Kong, Hong Kong'], ['Reykjavik', 'Iceland', 'Reykjavík, Iceland'],
    ['Cuzco', 'Peru', 'Cusco, Peru'], ['Kyotp', 'Japan', 'Kyoto, Japan'], ['Koh Samui', 'Thailand', 'Ko Samui, Thailand'], ['Fethiye', 'Turkey', 'Fethiye, Turkey'], ['Copenhagen', 'Denmark', 'Copenhagen, Denmark'],
    ['Paris', '', 'Paris, France'], ['Atlantis', 'Greece', null], ['', '', null], ['Kasol', 'India', 'Kasol, India'], ['Hallstatt', 'Austria', 'Hallstatt, Austria'],
  ]
  for (const [name, country, expected] of cases) assert.equal(named(name, country), expected, `${name}, ${country}`)
})

test('never swaps in a city from another country', () => {
  assert.equal(named('Aguascalientes', 'Mexico'), 'Aguascalientes, Mexico')
  assert.equal(named('Hanoi', 'Peru'), null)
})

test('uses the main airport', () => {
  const codes = { Paris: 'CDG', Rome: 'FCO', Kyoto: 'KIX', London: 'LHR', Bangkok: 'BKK', Delhi: 'DEL', 'New York': 'JFK', Hanoi: 'HAN', Jaipur: 'JAI' }
  for (const [name, code] of Object.entries(codes)) assert.equal(city(name).airport?.code, code, name)
})

test('knows which cities you can reach by land', () => {
  const rides = (a: string, b: string) => rideOptions(city(a), city(b), 1).map((o) => o.ride)
  assert.equal(rides('London', 'Paris')[0], 'train')
  assert.equal(rides('Tokyo', 'Kyoto')[0], 'train')
  assert.equal(rides('Singapore', 'Kuala Lumpur').includes('bus'), true)
  assert.equal(rides('Copenhagen', 'Malmo').includes('train'), true)
  assert.deepEqual(rides('Delhi', 'Tokyo'), ['flight'])
  assert.equal(rides('Delhi', 'Manali').includes('train'), false)
  assert.equal(rides('Delhi', 'Manali').includes('bus'), true)
  assert.equal(rides('Sorrento', 'Capri').includes('ferry'), true)
  assert.equal(rides('Sorrento', 'Capri').includes('train'), false)
  assert.equal(rides('Bali', 'Ubud')[0], 'car')
  assert.equal(rideOptions(city('Cusco', 'Peru'), city('Machu Picchu', 'Peru'), 1)[0].ride, 'train')
})

test('suggests famous sights', () => {
  const has = (name: string, sight: RegExp, country = '') => assert.ok(city(name, country).sights.some((s) => sight.test(s.name)), `${name}: ${sight}`)
  has('Paris', /Eiffel/); has('Agra', /Taj Mahal/); has('Rome', /Colosseum/); has('Kyoto', /Fushimi Inari/); has('Delhi', /Red Fort/); has('Jaipur', /Hawa Mahal/); has('Ha Long', /H[aạ] ?[Ll]ong/i); has('Aguas Calientes', /Machu Picchu/, 'Peru')
  has('Petra', /^Petra$/); has('Siem Reap', /Angkor/); has('Ubud', /Monkey/); has('Manali', /Solang/); has('Luxor', /Karnak/); has('Delphi', /^Delphi$/); has('Agra', /Fatehpur Sikri/)
  for (const [name, wrong] of [['Kyoto', /Prefecture/], ['Moscow', /Kiyevskaya|Arbatskaya/], ['Las Vegas', /^Las Vegas$/], ['Siena', /^Siena$/], ['Nicosia', /^Cyprus$/]] as const) assert.ok(!city(name).sights.some((s) => wrong.test(s.name)), `${name}: ${wrong}`)
  assert.ok(city('Paris').sights.every((s) => km(s, city('Paris')) <= 45))
  assert.equal(new Set(city('Rome').sights.map((s) => s.id)).size, city('Rome').sights.length)
})

test('search suggests as you type', () => {
  const first = (q: string) => searchCities(q)[0]?.city
  assert.deepEqual(['kyo', 'jaip', 'new y', 'bangal', 'paris france', 'sao pau', 'machu'].map(first), ['Kyoto', 'Jaipur', 'New York', 'Bangalore', 'Paris', 'São Paulo', 'Aguas Calientes'])
  assert.deepEqual([searchCities(''), searchCities('x'), searchCities('zzzzzz')], [[], [], []])
})

test('sample trips are complete', () => {
  for (const { id } of SAMPLES) {
    const { trip, cities, missing } = composeTrip(sampleOutline(id, '2026-12-25'), '2026-12-25', FALLBACK_RATES)!
    assert.match(trip.start ?? '', /^2027-/, id)
    const plan = buildPlan(trip, Object.fromEntries(cities.map((c) => [keyOf({ city: c.name, country: c.country }), c])))!
    assert.deepEqual(missing, [], id)
    assert.ok(plan.stops.every((s) => s.days.every((d) => d.sights.length >= 1)), `${id} has an empty day`)
    const ids = trip.stops.flatMap((s) => s.days.flat())
    assert.equal(new Set(ids).size, ids.length, `${id} repeats a sight`)
  }
})

test('turns loose AI answers into a safe trip', () => {
  const compose = (extra: object) => composeTrip({ title: 'Test', stops: [{ city: 'Hanoi', country: 'Vietnam', nights: 3 }], ...extra } as never, '2026-12-25', FALLBACK_RATES)
  assert.equal(compose({ people: 'lots', start: 'soon', likes: 'food', stay: 'fancy', budget: { amount: 'x', currency: '?' }, origin: { city: 5 } })!.trip.people, 1)
  assert.equal(compose({ start: '2020-01-01' })!.trip.start, null)
  assert.equal(compose({ start: '2027-03-10' })!.trip.start, '2027-03-10')
  assert.equal(compose({ budget: { amount: 100, currency: 'XYZ' } })!.trip.budget, null)
  assert.equal(compose({ stops: [{ city: 'Atlantis', country: 'Greece', nights: 2 }] }), null)
  const partly = compose({ stops: [{ city: 'Hanoi', country: 'Vietnam', nights: 2 }, { city: 'Atlantis', country: 'Greece', nights: 3 }, { city: 'Hanoi', country: 'Vietnam', nights: 1 }] })!
  assert.deepEqual([partly.trip.stops.length, partly.trip.stops[0].nights, partly.missing], [1, 6, ['Atlantis']])
})

test('respects the budget when choosing stays', () => {
  const total = (budget: number) => {
    const { trip, cities } = composeTrip({ title: 'Japan', origin: { city: 'Delhi', country: 'India' }, people: 1, budget: { amount: budget, currency: 'INR' }, stops: [{ city: 'Tokyo', country: 'Japan', nights: 4 }] }, '2026-12-25', FALLBACK_RATES)!
    return { stay: trip.stops[0].stay, inr: buildPlan(trip, Object.fromEntries(cities.map((c) => [keyOf({ city: c.name, country: c.country }), c])))!.costs.total * 89 }
  }
  const middle = total(150_000)
  assert.equal(middle.stay, 'comfort')
  assert.ok(middle.inr <= 150_000)
  assert.equal(total(75_000).stay, 'simple')
  assert.equal(total(900_000).stay, 'luxury')
})

test('picks the well-known city when several share a name', () => {
  const near = (name: string, country: string, lat: number, lng: number) => assert.ok(km(city(name, country), { lat, lng }) < 30, `${name}: ${city(name, country).lat}, ${city(name, country).lng}`)
  near('Las Vegas', 'USA', 36.17, -115.14); near('Portland', 'USA', 45.52, -122.68); near('Aurangabad', 'India', 19.88, 75.34); near('Suzhou', 'China', 31.3, 120.6); near('Hyderabad', 'India', 17.4, 78.48); near('Kansas City', 'USA', 39.1, -94.58)
})
