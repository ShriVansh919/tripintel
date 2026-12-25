'use client'

import { useEffect, useId, useState } from 'react'
import { Reveal } from '@/components/bits'
import { loadFood, type Food } from '@/lib/api'
import { clock } from '@/lib/schedule'
import type { Sight } from '@/lib/types'

/** The lunch break. Opens to show places to eat near the sight before it. */
export function Lunch({ at, near }: { at: number; near: Sight }) {
  const panel = useId()
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(false)
  return (
    <li className="lunch">
      <button aria-expanded={open} aria-controls={panel} onClick={() => { setOpen(!open); setSeen(true) }}>
        <span className="time">{clock(at)}</span>
        <span>Lunch <small>places near {near.name}</small></span>
      </button>
      <Reveal id={panel} open={open}>{seen && <Places near={near} />}</Reveal>
    </li>
  )
}

function Places({ near }: { near: Sight }) {
  const [places, setPlaces] = useState<Food[] | 'none' | null>(null)
  useEffect(() => {
    const abort = new AbortController()
    loadFood(near, abort.signal).then(setPlaces).catch(() => { if (!abort.signal.aborted) setPlaces('none') })
    return () => abort.abort()
  }, [near])
  const search = `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `restaurants near ${near.name}` })}`
  return (
    <div className="eat">
      {places === null && <p className="note">Looking nearby</p>}
      {(places === 'none' || places?.length === 0) && <p className="note">Nothing on our map here.</p>}
      {Array.isArray(places) && places.length > 0 && (
        <ul>
          {places.map(({ name, cuisine, veg, metres }) => (
            <li key={name}><span>{name}</span><small>{[cuisine, veg && 'vegetarian options', `${metres} m`].filter(Boolean).join(', ')}</small></li>
          ))}
        </ul>
      )}
      <a className="out" href={search} target="_blank" rel="noreferrer">See ratings on Google Maps</a>
    </div>
  )
}
