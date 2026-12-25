import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bestSpots, honest, sightFacts } from '../src/lib/server/voyage.ts'
import { plain, readPage, sentences } from '../src/lib/server/wikitext.ts'
import type { City } from '../src/lib/types.ts'

const PAGE = `{{pagebanner|Jaipur banner.jpg}}
'''Jaipur''' is the capital of [[Rajasthan]] and is called the ''Pink City''.<ref>x</ref>

==Get around==
===By autorickshaw===
Fares start at {{INR|30}}.
[[File:Auto.jpg|thumb|An [[auto]] in town]]

==See==
* {{see
| name=Amber Fort | lat=26.98 | long=75.85 | wikidata=Q1
| hours=8AM-6PM | price=₹100 for [[India|Indian]] adults, {{INR|500}} for others
| lastedit=2025-01-02
| content=A palace on a hill. See the [http://x.y mirror hall].
}}
{{see also|Rajasthan}}
==Eat==
===Budget===
{{eat|name=LMB|price=₹200|lat=26.9|long=75.8|lastedit=2024-05-01|content=Sweets and snacks in the old bazaar since 1954.}}
{{eat|name=Nowhere|content=Too short.}}
===Splurge===
{{eat|name=Suvarna|price=₹4000|content=A royal dining hall inside the Rambagh Palace hotel.}}
`

test('reads a guide page into sections and listings', () => {
  const { sections, listings } = readPage(PAGE)
  assert.equal(sections[''], 'Jaipur is the capital of Rajasthan and is called the Pink City.')
  assert.equal(sections['get around'], 'By autorickshaw:\nFares start at ₹30.')
  assert.deepEqual(listings.map((l) => [l.kind, l.name, l.tier]), [['see', 'Amber Fort', null], ['eat', 'LMB', 'budget'], ['eat', 'Nowhere', 'budget'], ['eat', 'Suvarna', 'splurge']])
  assert.equal(listings[0].price, '₹100 for Indian adults, ₹500 for others')
  assert.equal(listings[0].text, 'A palace on a hill. See the mirror hall.')
  assert.equal(listings[0].id, 'Q1')
})

test('matches entry fees to our sights by id or name', () => {
  const { listings } = readPage(PAGE)
  const city = (id: string, name: string) => ({ sights: [{ id, name }] }) as unknown as City
  assert.equal(sightFacts(listings, city('Q1', 'Amer Palace')).Q1.hours, '8AM-6PM')
  assert.equal(sightFacts(listings, city('Q9', 'The Amber Fort')).Q9.hours, '8AM-6PM')
  assert.deepEqual(sightFacts(listings, city('Q9', 'Hawa Mahal')), {})
})

test('keeps useful places and drops empty ones', () => {
  const spots = bestSpots(readPage(PAGE).listings, { lat: 26.9, lng: 75.8 })
  assert.deepEqual(spots.map((s) => s.name), ['LMB', 'Suvarna'])
})

test('drops tips with numbers the guide never mentions', () => {
  assert.deepEqual(honest([{ title: 'Auto', text: 'Fares start at ₹30.' }, { title: 'Taxi', text: 'Pay ₹900 at most.' }], 'Fares start at ₹30.').map((t) => t.title), ['Auto'])
})

test('plain text survives broken markup, and cuts end on a sentence', () => {
  assert.equal(plain('{{unknown|x}}A [[b|c]] &amp; d'), 'A c & d')
  assert.equal(plain('open {{ never closed'), 'open {{ never closed')
  assert.equal(readPage('{{see|name=Broken').listings.length, 0)
  assert.equal(sentences('One is here now. Two is long and goes on.', 25), 'One is here now.')
})
