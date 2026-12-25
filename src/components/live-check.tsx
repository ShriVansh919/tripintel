'use client'

import { useState } from 'react'
import { loadCheck, type Finding } from '@/lib/api'
import type { Plan } from '@/lib/plan'
import type { Trip } from '@/lib/trip'

const KINDS: Record<Finding['kind'], string> = { closed: 'Closed', event: 'Happening', crowd: 'Busy', price: 'Price', scam: 'Scam', tip: 'Good to know' }

type State = { city: string; findings: Finding[] | null; error: string }

/** Searches the web for what could change this trip. Only runs when asked, because searches are limited. */
export function LiveCheck({ trip, plan }: { trip: Trip; plan: Plan }) {
  const [states, setStates] = useState<State[]>([])
  const [running, setRunning] = useState(false)
  const [checked, setChecked] = useState('')
  const stops = plan.stops.filter((stop, i) => plan.stops.findIndex((other) => other.city === stop.city) === i)
  const key = stops.map((stop) => `${stop.city.name}${stop.arrive}`).join()
  const fresh = checked === key

  async function run() {
    if (running) return
    setRunning(true)
    setChecked(key)
    setStates(stops.map(({ city }) => ({ city: city.name, findings: null, error: '' })))
    // One city at a time, so the free AI isn't asked for everything at once.
    for (const [i, { city, arrive, stop }] of stops.entries()) {
      const result = await loadCheck(city, arrive!, stop.nights, trip.people, trip.likes, trip.origin?.country).then((findings) => ({ findings, error: '' }), (reason: Error) => ({ findings: [], error: reason.message }))
      setStates((now) => now.map((state, n) => (n === i ? { ...state, ...result } : state)))
    }
    setRunning(false)
  }

  return (
    <section className="check" aria-label="Before you go">
      <h2>Before you go</h2>
      {!trip.start
        ? <p className="note">Add dates to check closures, festivals, fees and scams for your trip.</p>
        : !fresh && <><p className="note">Searches the web for closures, festivals, fees and scams on your dates.</p><button className="quiet strong" onClick={run}>Check my trip</button></>}
      {fresh && (
        <div aria-live="polite">
          {states.map(({ city, findings, error }) => (
            <div key={city} className="city-check">
              <h3>{city}</h3>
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
