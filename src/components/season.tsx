'use client'

import { useSyncExternalStore } from 'react'
import { Photo } from '@/components/photo'
import { useInfo } from '@/components/use-info'
import { loadSeason, type SeasonPlace } from '@/lib/api'
import { addDays } from '@/lib/dates'

const AHEAD = 21
/** Three weeks from now is the soonest most people go. */
const soon = () => addDays(new Date().toLocaleDateString('en-CA'), AHEAD)
const still = () => () => {}

/** Places that are at their best right now. One tap plans the trip. */
export function Season({ busy, onPick }: { busy: boolean; onPick: (place: SeasonPlace, start: string) => void }) {
  const start = useSyncExternalStore(still, soon, () => null)
  const home = useSyncExternalStore(still, () => (/^Asia\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'India' : ''), () => '')
  const month = start ? Number(start.slice(5, 7)) : 0
  const { data } = useInfo(month ? `season ${month}|${home}` : null, (signal) => loadSeason(month, home, signal))
  if (!start || !data?.length) return null
  const name = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(`${start}T00:00:00Z`))
  return (
    <section className="season" aria-label={`Good in ${name}`}>
      <h2>Good in {name}</h2>
      <ul>
        {data.map((place) => (
          <li key={place.city}>
            <button disabled={busy} onClick={() => onPick(place, start)} aria-label={`Plan ${place.city}, ${place.country}. ${place.high} degrees by day.`}>
              <Photo src={place.photo} className="fill" />
              <span><b>{place.city}</b><small>{place.high}°{place.wet <= 3 ? ', dry' : ''}</small></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
