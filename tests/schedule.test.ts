import assert from 'node:assert/strict'
import { test } from 'node:test'
import { weekdayOf } from '../src/lib/dates.ts'
import { decodeTrip, encodeTrip } from '../src/lib/link.ts'
import { clock, dayStarts, readHours, roomFrom, timetable } from '../src/lib/schedule.ts'
import { readTrains, usualDate } from '../src/lib/server/trains.ts'
import type { Trip } from '../src/lib/trip.ts'
import type { City, Sight } from '../src/lib/types.ts'

const at = (h: number, m = 0) => h * 60 + m
const town: City = { name: 'Agra', country: 'India', lat: 27.17, lng: 78.01, level: 0.25, land: 1, region: 'IN', rail: 'normal', airport: null, sights: [] }
const sight = (n: number, minutes = 90): Sight => ({ id: `Q${n}`, name: `Sight ${n}`, kind: 'Fort', topic: 'history', lat: 27.17 + n * 0.004, lng: 78.02, minutes, fame: 50 })

test('days start around the time you arrive', () => {
  assert.deepEqual(dayStarts(0, 2), [at(9), at(9)])
  assert.deepEqual(dayStarts(at(11, 10), 2), [at(12, 15), at(9)])
  // A night train at 04:40 the next morning: the first day is gone, the second starts slowly.
  assert.deepEqual(dayStarts(1440 + at(4, 40), 3), [null, at(10, 30), at(9)])
  assert.deepEqual(dayStarts(at(20), 1), [null])
  assert.equal(roomFrom(null), 0)
  assert.ok(roomFrom(at(13)) < roomFrom(at(9)))
})

test('a day has times, travel and one lunch, and never overlaps', () => {
  const { visits, lunch } = timetable([sight(1), sight(2), sight(3)], town, at(9), 0, {})
  assert.equal(visits[0].from, at(9))
  visits.slice(1).forEach((visit, i) => assert.ok(visit.from >= visits[i].until + 5))
  assert.ok(lunch && lunch.from >= at(12, 15) && lunch.from < at(15))
  assert.equal(timetable([], town, at(9), 0, {}).lunch, null)
})

test('warns when a place is closed, and waits when it opens soon', () => {
  const week = readHours('Tu-Su 10:00-18:00; Mo off')!
  assert.equal(timetable([sight(1)], town, at(9), 0, { Q1: week }).visits[0].warning, 'Closed on Mondays')
  assert.equal(timetable([sight(1)], town, at(9), 1, { Q1: week }).visits[0].from, at(10))
  assert.equal(timetable([sight(1)], town, at(17, 30), 1, { Q1: week }).visits[0].warning, 'Closes at 18:00')
  assert.equal(timetable([sight(1)], town, at(9), null, { Q1: week }).visits[0].warning, null)
  assert.equal(weekdayOf('2027-01-08'), 4)
})

test('reads common opening hours and refuses the rest', () => {
  assert.deepEqual(readHours('Mon-Su 09:00-18:30')![6], [[at(9), at(18, 30)]])
  assert.deepEqual(readHours('24/7')![0], [[0, 1440]])
  assert.deepEqual(readHours('Tu-Su 10:30-18:30; PH closed')![0], [])
  assert.deepEqual(readHours('Mo-Fr 09:00-12:00,13:00-17:00')![0], [[at(9), at(12)], [at(13), at(17)]])
  assert.deepEqual(readHours('Sa,Su 08:00-02:00')![5], [[at(8), at(26)]])
  for (const odd of ['sunrise-sunset', 'Apr-Oct: Mo-Su 09:00-18:00', 'by appointment', '', 'Mo-Su', 'Mo[1] 10:00-12:00']) assert.equal(readHours(odd), null, odd)
})

const leg = (mode: string, startTime: string, endTime: string, name = '') => ({ mode, startTime, endTime, from: { name: 'MATHURA JN.', tz: 'Asia/Kolkata' }, to: { name: 'KANPUR CENTRAL', tz: 'Asia/Kolkata' }, routeShortName: name, routeLongName: 'KOTA PNBE EXP' })
test('reads real trains in local time and keeps only direct ones on the date', () => {
  const reply = { itineraries: [
    { legs: [leg('CAR', '2027-01-08T17:00:00Z', '2027-01-08T17:40:00Z'), leg('REGIONAL_RAIL', '2027-01-08T17:45:00Z', '2027-01-08T23:10:00Z', '13238')] },
    { legs: [leg('REGIONAL_RAIL', '2027-01-08T05:00:00Z', '2027-01-08T07:00:00Z', '1'), leg('REGIONAL_RAIL', '2027-01-08T08:00:00Z', '2027-01-08T10:00:00Z', '2')] },
    { legs: [leg('REGIONAL_RAIL', '2027-01-08T19:00:00Z', '2027-01-08T23:00:00Z', '99')] },
  ] }
  const trains = readTrains(reply, '2027-01-08')
  assert.deepEqual(trains, [{ number: '13238', name: 'Kota Pnbe Express', from: 'Mathura Jn', to: 'Kanpur Central', date: '2027-01-08', leave: at(23, 15), arrive: 1440 + at(4, 40), minutes: 325 }])
  assert.equal(clock(trains[0].arrive), '04:40')
  const trip: Trip = { title: 'Kanpur', origin: { city: 'Mathura', country: 'India' }, stops: [{ city: 'Kanpur', country: 'India', nights: 1, stay: 'simple', ride: 'train', days: [[]], train: trains[0] }], rideHome: null, people: 1, start: '2027-01-08', budget: null, likes: [] }
  assert.deepEqual(decodeTrip(encodeTrip(trip)), trip)
})

test('a similar day keeps the weekday', () => {
  assert.equal(usualDate('2026-12-25', '2027-11-19'), '2027-01-08')
  assert.equal(weekdayOf(usualDate('2026-12-25')), 1)
})
