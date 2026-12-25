'use client'

import { X } from 'lucide-react'
import { useSyncExternalStore, type FormEvent, type RefObject } from 'react'
import { plural } from '@/components/bits'
import { SAMPLES, type SampleId } from '@/lib/samples'
import { forgetTrip, noTrips, readTrips, watchTrips } from '@/lib/saved'

type Props = {
  field: RefObject<HTMLInputElement | null>
  busy: 'planning' | 'opening' | null
  error: string
  onFind: () => void
  onPlan: (prompt: string) => void
  onSample: (id: SampleId) => void
  onSaved: (id: string, code: string) => void
  onError: (message: string) => void
}

export function Ask({ field, busy, error, onFind, onPlan, onSample, onSaved, onError }: Props) {
  const saved = useSyncExternalStore(watchTrips, readTrips, noTrips)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const prompt = field.current!.value.trim()
    if (prompt.length < 3) onError('Say where you want to go.')
    else onPlan(prompt)
  }

  return (
    <section className="panel home">
      <h1 className="headline">Where to?</h1>
      <form onSubmit={submit} className="ask">
        <input ref={field} name="trip" aria-label="Describe your trip" placeholder="5 days in Vietnam from Delhi" maxLength={300} autoComplete="off" enterKeyHint="go" readOnly={busy !== null} />
        <button className="primary" aria-disabled={busy !== null}>{busy === 'planning' ? 'Planning' : 'Plan trip'}</button>
      </form>
      <p className="status" role="status">{busy === 'planning' ? 'Finding your route' : busy === 'opening' ? 'Opening your trip' : error}</p>
      <button className="quiet strong find" disabled={busy !== null} onClick={onFind}>Not sure? See where you can go</button>
      {saved.length > 0 && (
        <ul className="saved" aria-label="Your trips">
          {saved.slice(0, 3).map(({ id, code, trip }) => (
            <li key={id}>
              <button disabled={busy !== null} onClick={() => onSaved(id, code)}>
                <span>{trip.title}</span>
                <small>{plural(trip.stops.reduce((sum, stop) => sum + stop.nights, 0), 'night')}</small>
              </button>
              <button className="icon" aria-label={`Delete ${trip.title}`} onClick={() => forgetTrip(id)}><X size={16} strokeWidth={1.75} aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="samples">
        {SAMPLES.map((sample) => (
          <button key={sample.id} className="quiet" disabled={busy !== null} onClick={() => onSample(sample.id)}>{sample.title}</button>
        ))}
      </div>
    </section>
  )
}
