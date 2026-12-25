'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { CityMap, Pin } from '@/lib/city-map'
import type { Globe } from '@/lib/globe'
import { readLook, type LookName } from '@/lib/looks'
import type { Route } from '@/lib/route'
import type { City } from '@/lib/types'

const LANDING_MS = 950

type Props = {
  look: LookName
  busy: boolean
  tripId: string | null
  route: Route | null
  /** The open city and its sights. The globe dives to it and becomes a street map. */
  scene: { city: City; pins: Pin[] } | null
  sight: string | null
  /** The stop being pointed at in the list. */
  pointed: number | null
  onCity: (name: string) => void
  onStop: (index: number) => void
  onSight: (id: string) => void
  onFail: (message: string) => void
}

/** The planet behind everything, and the street map it turns into. */
export function Stage({ look, busy, tripId, route, scene, sight, pointed, onCity, onStop, onSight, onFail }: Props) {
  const globeHost = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const mapHost = useRef<HTMLDivElement>(null)
  const shade = useRef<HTMLDivElement>(null)
  const globe = useRef<Globe | null>(null)
  const map = useRef<CityMap | null>(null)
  const drawn = useRef<string | null>(null)
  const latest = useRef(scene)
  const [made, setMade] = useState(false)
  const [ready, setReady] = useState(false)
  const [landed, setLanded] = useState(false)
  const firstStop = route?.points[0]?.home ? 1 : 0

  const pickCity = useEffectEvent((name: string) => onCity(name))
  const pickStop = useEffectEvent((point: number) => { if (point >= firstStop) onStop(point - firstStop) })
  const pickSight = useEffectEvent((id: string) => onSight(id))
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
      map.current?.dispose()
      globe.current = map.current = null
    }
  }, [])

  useEffect(() => {
    globe.current?.setLook(look)
    map.current?.setLook(look)
  }, [look])
  useEffect(() => globe.current?.setBusy(busy), [busy, made])
  useEffect(() => globe.current?.highlight(pointed === null ? null : pointed + firstStop), [pointed, firstStop, made])

  const shape = route && JSON.stringify(route)
  useEffect(() => {
    if (!made) return
    if (shape) globe.current?.showRoute(JSON.parse(shape), drawn.current !== tripId)
    else if (drawn.current) globe.current?.reset()
    drawn.current = tripId
  }, [made, shape, tripId])

  const pinned = scene && JSON.stringify([scene.city.lat, scene.city.lng, scene.pins])
  useEffect(() => {
    latest.current = scene
    if (scene) map.current?.show(scene.city, scene.pins, true)
    // The scene is a new object on every edit; only its contents matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned])
  useEffect(() => map.current?.select(sight), [sight, pinned, landed])

  const open = scene !== null
  useEffect(() => {
    if (!open || !made) return
    let cancelled = false
    const land = async () => {
      globe.current?.dive(latest.current!.city)
      const falling = new Promise((resolve) => setTimeout(resolve, LANDING_MS))
      const { CityMap } = await import('@/lib/city-map')
      if (cancelled) return
      map.current ??= new CityMap(mapHost.current!, readLook(), (id) => pickSight(id))
      map.current.show(latest.current!.city, latest.current!.pins, false)
      await Promise.all([map.current.settled(), falling])
      if (!cancelled) setLanded(true)
    }
    land().catch(() => { if (!cancelled) fail('The street map can’t load right now. Your plan is still here.') })
    return () => {
      cancelled = true
      setLanded(false)
      globe.current?.surface()
    }
  }, [open, made])

  // Fetches the map's code while the route is still being drawn, so the first dive is quick.
  useEffect(() => {
    if (!tripId) return
    const timer = setTimeout(() => void import('@/lib/city-map').catch(() => {}), 2500)
    return () => clearTimeout(timer)
  }, [tripId])

  // The globe stops drawing once the map covers it.
  useEffect(() => {
    if (!landed) return globe.current?.setPaused(false)
    const timer = setTimeout(() => globe.current?.setPaused(true), 700)
    return () => clearTimeout(timer)
  }, [landed])

  return (
    <>
      <div ref={globeHost} className={ready ? 'globe ready' : 'globe'} aria-hidden="true" />
      <div ref={labels} className="overlay" aria-hidden="true" />
      <div ref={mapHost} className={landed ? 'map landed' : 'map'} inert={!landed} />
      <div ref={shade} className="shade" aria-hidden="true" data-map={landed} data-trip={route !== null} />
    </>
  )
}
