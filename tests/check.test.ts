import assert from 'node:assert/strict'
import { test } from 'node:test'
import { verify } from '../src/lib/server/check.ts'

const pages = [
  { title: 'Jaipur events 2027', url: 'https://www.example.com/a', content: 'The film festival runs 8 to 12 January 2027. Entry to Amber Fort is ₹1,100 for foreign visitors. Closed on Tuesday.' },
  { title: 'Bank holidays', url: 'https://news.example.org/b', content: 'Shut on January 9 for a festival, 2026.' },
]
const check = (...findings: object[]) => verify({ findings }, pages, '2027-01-08', '2027-01-10').map((f) => f.text)
const event = { kind: 'event', text: 'The film festival runs 8 to 12 January 2027.', source: 1, from: '2027-01-08', to: '2027-01-12' }

test('live check keeps what the source says, for the dates of the trip', () => {
  assert.equal(check(event).length, 1)
  assert.equal(verify({ findings: [event] }, pages, '2027-01-08', '2027-01-10')[0].source.site, 'example.com')
  assert.equal(check({ kind: 'price', text: 'Amber Fort costs ₹1100 for foreign visitors.', source: 1 }).length, 1)
  assert.equal(check({ kind: 'closed', text: 'The museum is closed on Tuesday.', source: 1, from: null, to: null }).length, 1)
})

test('live check drops made-up numbers, wrong years and missing sources', () => {
  assert.deepEqual(check(
    { kind: 'price', text: 'Amber Fort costs ₹500 for everyone.', source: 1 },
    { ...event, source: 9 },
    { ...event, from: '2027-03-01', to: '2027-03-02' },
    { kind: 'closed', text: 'Everything is shut on January 9.', source: 2, from: '2027-01-09', to: '2027-01-09' },
    { kind: 'closed', text: 'Everything is shut on January 9.', source: 2, from: null, to: null },
    { kind: 'gossip', text: 'Something else entirely here.', source: 1 },
  ), [])
  assert.deepEqual(verify('nonsense', pages, '2027-01-08', '2027-01-10'), [])
})
