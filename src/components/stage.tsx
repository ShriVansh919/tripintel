'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Globe } from '@/lib/globe'
import { readLook, type LookName } from '@/lib/looks'
import type { Route } from '@/lib/route'
import type { City } from '@/lib/types'

type Props = {
  look: LookName
  busy: boolean
  tripId: string | null
  route: Route | null
  /** The open city, which the globe comes down to. */
  city: City | null
  /** Whether the guide is open on the other side of the globe. */
  guided: boolean
  /** The stop being pointed at in the list. */
  pointed: number | null
  onCity: (name: string) => void
  onStop: (index: number) => void
  onFail: (message: string) => void
}

/** The planet behind everything. */
export function Stage({ look, busy, tripId, route, city, guided, pointed, onCity, onStop, onFail }: Props) {
  const globeHost = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const shade = useRef<HTMLDivElement>(null)
  const globe = useRef<Globe | null>(null)
  const drawn = useRef<string | null>(null)
  const [made, setMade] = useState(false)
  const [ready, setReady] = useState(false)
  const firstStop = route?.points[0]?.home ? 1 : 0

  const pickCity = useEffectEvent((name: string) => onCity(name))
  const pickStop = useEffectEvent((point: number) => { if (point >= firstStop) onStop(point - firstStop) })
  const fail = useEffectEvent((message: string) => onFail(message))

  useEffect(() => {
    let cancelled = false
    import('@/lib/globe')
      .then(({ Globe }) => {
        if (cancelled) return
        globe.current = new Globe(globeHost.current!, labels.current!, readLook(), {
          onReady: () => setReady(true),
          onCity: (name) => pickCity(name),
          onStop: (i) => pickStop(i),
          onReach: (amount) => shade.current?.style.setProperty('--reach', amount.toFixed(2)),
        })
        setMade(true)
      })
      .catch(() => { if (!cancelled) fail('This browser can’t show the 3D globe. You can still plan a trip.') })
    return () => {
      cancelled = true
      globe.current?.dispose()
      globe.current = null
    }
  }, [])

  useEffect(() => globe.current?.setLook(look), [look])
  useEffect(() => globe.current?.setBusy(busy), [busy, made])
  useEffect(() => globe.current?.highlight(pointed === null ? null : pointed + firstStop), [pointed, firstStop, made])

  const shape = route && JSON.stringify(route)
  useEffect(() => {
    if (!made) return
    if (shape) globe.current?.showRoute(JSON.parse(shape), drawn.current !== tripId, guided)
    else if (drawn.current) globe.current?.reset()
    drawn.current = tripId
  }, [made, shape, tripId, guided])

  const [lat, lng] = city ? [city.lat, city.lng] : [null, null]
  useEffect(() => {
    if (!made) return
    if (lat !== null) globe.current?.dive({ lat, lng })
    else globe.current?.surface()
  }, [made, lat, lng])

  return (
    <>
      <div ref={globeHost} className={ready ? 'globe ready' : 'globe'} aria-hidden="true" />
      <div ref={labels} className="overlay" aria-hidden="true" />
      <div ref={shade} className="shade" aria-hidden="true" data-trip={route !== null} data-guided={guided} />
    </>
  )
}
