'use client'

import { useSyncExternalStore } from 'react'
import { loadCheck, type Finding } from '@/lib/api'
import type { PlannedStop } from '@/lib/plan'
import type { Trip } from '@/lib/trip'

const KINDS: Record<Finding['kind'], string> = { closed: 'Closed', event: 'Happening', crowd: 'Busy', price: 'Price', scam: 'Scam', tip: 'Good to know' }

type State = { findings: Finding[] | null; error: string }
type Store = { states: Record<string, State>; running: boolean }

let store: Store = { states: {}, running: false }
const EMPTY = store
const watchers = new Set<() => void>()
const watch = (change: () => void) => { watchers.add(change); return () => void watchers.delete(change) }
function update(next: Partial<Store>) {
  store = { ...store, ...next }
  for (const change of watchers) change()
}

/** Searches the web for what could change this trip. Only runs when asked, because searches are limited. */
export function LiveCheck({ trip, stops: all }: { trip: Trip; stops: PlannedStop[] }) {
  const { states, running } = useSyncExternalStore(watch, () => store, () => EMPTY)
  const stops = all.filter((stop, i) => all.findIndex((other) => other.city === stop.city) === i)
  const keyOf = ({ city, arrive, stop }: PlannedStop) => `${city.name}|${city.country}|${arrive}|${stop.nights}|${trip.people}`
  const known = stops.flatMap((stop) => (states[keyOf(stop)] ? [{ city: stop.city.name, ...states[keyOf(stop)] }] : []))
  const left = stops.filter((stop) => !states[keyOf(stop)])

  async function run() {
    if (store.running) return
    update({ running: true, states: { ...store.states, ...Object.fromEntries(left.map((stop) => [keyOf(stop), { findings: null, error: '' }])) } })
    // One city at a time, so the free AI isn't asked for everything at once.
    for (const planned of left) {
      const { city, arrive, stop } = planned
      const result = await loadCheck(city, arrive!, stop.nights, trip.people, trip.likes, trip.origin?.country).then((findings) => ({ findings, error: '' }), (reason: Error) => ({ findings: [], error: reason.message }))
      update({ states: { ...store.states, [keyOf(planned)]: result } })
    }
    update({ running: false })
  }

  return (
    <section className="part check">
      <h3>What’s new on your dates</h3>
      {!trip.start
        ? <p className="note">Add dates to check closures, festivals, fees and scams for your trip.</p>
        : left.length > 0 && <><p className="note">Searches the web for closures, festivals, fees and scams.</p><button className="quiet strong" disabled={running} onClick={run}>{stops.length > 1 ? 'Check my trip' : `Check ${stops[0].city.name}`}</button></>}
      {known.length > 0 && (
        <div aria-live="polite">
          {known.map(({ city, findings, error }) => (
            <div key={city} className="city-check">
              {stops.length > 1 && <h4>{city}</h4>}
              {!findings ? <p className="note pulse">Searching the web</p>
                : error ? <p className="note">{error}</p>
                : !findings.length ? <p className="note">Nothing found that changes your plan.</p>
                : <ul>{findings.map((finding) => (
                    <li key={finding.text}><b data-kind={finding.kind}>{KINDS[finding.kind]}</b> {finding.text} <a href={finding.source.url} target="_blank" rel="noreferrer nofollow">{finding.source.site}</a></li>
                  ))}</ul>}
            </div>
          ))}
          {!running && <p className="note">AI summarised these pages and can misread them. Open the source before you rely on it.</p>}
        </div>
      )}
    </section>
  )
}
