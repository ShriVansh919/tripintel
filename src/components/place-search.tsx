'use client'

import { Plus } from 'lucide-react'
import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { searchPlaces } from '@/lib/api'
import type { PlaceRef } from '@/lib/trip'

const SHORTEST = 2

/** A city field with suggestions. Arrow keys move, Enter picks, Escape clears. */
export function PlaceSearch({ label, onPick }: { label: string; onPick: (place: PlaceRef) => void }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ query: string; places: PlaceRef[] }>({ query: '', places: [] })
  const [active, setActive] = useState(0)
  const list = useId()
  const asked = query.trim()
  const places = asked.length >= SHORTEST ? found.places : []

  useEffect(() => {
    if (asked.length < SHORTEST) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      searchPlaces(asked, abort.signal).then((results) => {
        setFound({ query: asked, places: results })
        setActive(0)
      }).catch(() => {})
    }, 120)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [asked])

  function pick(place: PlaceRef | undefined) {
    if (!place) return
    setQuery('')
    onPick(place)
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && places.length) setActive((active + step + places.length) % places.length)
    else if (event.key === 'Enter') pick(places[active])
    else if (event.key === 'Escape') setQuery('')
    else return
    event.preventDefault()
  }

  return (
    <div className="search">
      <Plus size={16} strokeWidth={2} aria-hidden />
      <input
        role="combobox" aria-label={label} aria-expanded={places.length > 0} aria-controls={list} aria-autocomplete="list" aria-activedescendant={places.length ? `${list}-${active}` : undefined}
        placeholder={label} value={query} maxLength={60} autoComplete="off" spellCheck={false} onChange={(event) => setQuery(event.target.value)} onKeyDown={onKeyDown}
      />
      <ul id={list} role="listbox" aria-label={label}>
        {places.map((place, i) => (
          <li key={`${place.city}|${place.country}`} id={`${list}-${i}`} role="option" aria-selected={i === active} onPointerMove={() => setActive(i)} onClick={() => pick(place)}>
            <span>{place.city}</span>
            <small>{place.country}</small>
          </li>
        ))}
      </ul>
      {asked.length > SHORTEST && found.query === asked && !found.places.length && <p className="note" role="status">No city matches that name.</p>}
    </div>
  )
}
