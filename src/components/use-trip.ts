'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { loadCities, planTrip, type PlaceTrip, type PlannedTrip } from '@/lib/api'
import { addStop } from '@/lib/edits'
import { decodeTrip, encodeTrip } from '@/lib/link'
import type { Book } from '@/lib/plan'
import type { SampleId } from '@/lib/samples'
import { saveTrip } from '@/lib/saved'
import { keyOf, type PlaceRef, type Trip } from '@/lib/trip'
import type { City } from '@/lib/types'

/** `keep` is true once the trip is worth saving on this device. */
type Opened = { id: string; trip: Trip; book: Book; keep: boolean }
type Notice = { text: string; undo?: Trip }
/** What each entry in the browser's history remembers, so Back and Forward work. */
type Entry = { trip?: string; stop?: number | null; keep?: boolean }

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const refOf = (city: City): PlaceRef => ({ city: city.name, country: city.country })
const codeIn = (hash: string) => new URLSearchParams(hash.slice(1)).get('t')
const linkFor = (trip: Trip) => `#t=${encodeTrip(trip)}`
const notFound = (names: string[]) => `${names.join(', ')} ${names.length > 1 ? 'aren’t' : 'isn’t'} on the map, so the trip skips ${names.length > 1 ? 'them' : 'it'}.`
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.')

/** The open trip: loading it, editing it, saving it, and keeping it in step with the address bar. */
export function useTrip() {
  const [opened, setOpened] = useState<Opened | null>(null)
  const [stop, setStop] = useState<number | null>(null)
  const [busy, setBusy] = useState<'planning' | 'opening' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const task = useRef(0)

  /** Runs one loading job. A newer job, or leaving the page it was for, cancels it. */
  async function load(kind: 'planning' | 'opening', work: () => Promise<Opened & { missing: string[]; stop?: number | null }>, record: boolean) {
    const mine = ++task.current
    setError('')
    setNotice(null)
    setBusy(kind)
    try {
      const { missing, stop: at = null, ...next } = await work()
      if (mine !== task.current) return
      if (record) history.pushState({ trip: next.id, stop: null, keep: next.keep } satisfies Entry, '', linkFor(next.trip))
      setOpened(next)
      setStop(at)
      if (missing.length) setNotice({ text: notFound(missing) })
    } catch (reason) {
      if (mine !== task.current) return
      setOpened(null)
      setError(messageOf(reason))
      if (!record) history.replaceState({}, '', location.pathname)
    } finally {
      if (mine === task.current) setBusy(null)
    }
  }

  const fromPlanner = async (request: Parameters<typeof planTrip>[0], keep: boolean) => {
    const { trip, cities, missing }: PlannedTrip = await planTrip(request)
    return { id: newId(), trip, book: Object.fromEntries(cities.map((city) => [keyOf(refOf(city)), city])), keep, missing }
  }

  /** Opens a trip from a link or from this device. Its cities are looked up again. */
  const fromCode = async (code: string, id: string | undefined, keep: boolean, at: number | null = null) => {
    const trip = decodeTrip(code)
    if (!trip) throw new Error('That link doesn’t work. Ask for a new one, or plan a trip here.')
    const refs = [...new Map([trip.origin, ...trip.stops].flatMap((p) => (p ? [[keyOf(p), { city: p.city, country: p.country }] as const] : []))).values()]
    const cities = await loadCities(refs)
    const book: Book = Object.fromEntries(refs.flatMap((ref, i) => (cities[i] ? [[keyOf(ref), cities[i]]] : [])))
    const known = trip.stops.filter((s) => book[keyOf(s)])
    if (!known.length) throw new Error('None of the places in that link are on the map.')
    const missing = trip.stops.filter((s) => !book[keyOf(s)]).map((s) => s.city)
    return { id: id ?? newId(), trip: { ...trip, origin: trip.origin && book[keyOf(trip.origin)] ? trip.origin : null, stops: known }, book, keep, missing, stop: at !== null && at < known.length ? at : null }
  }

  function goHome() {
    task.current++
    setBusy(null)
    setError('')
    setNotice(null)
    setStop(null)
    setOpened(null)
  }

  const followAddress = useEffectEvent((moved: boolean) => {
    const code = codeIn(location.hash)
    const entry = (history.state ?? {}) as Entry
    if (!code) return moved ? goHome() : undefined
    // Edits are kept in memory, so going back within a trip doesn't undo them.
    if (opened && entry.trip === opened.id) return setStop(entry.stop ?? null)
    void load('opening', () => fromCode(code, entry.trip, !!entry.keep, entry.stop), false)
  })
  useEffect(() => {
    let here = true
    const onPop = () => followAddress(true)
    addEventListener('popstate', onPop)
    queueMicrotask(() => { if (here) followAddress(false) })
    return () => {
      here = false
      removeEventListener('popstate', onPop)
    }
  }, [])

  useEffect(() => {
    if (!opened) return
    const link = linkFor(opened.trip)
    history.replaceState({ trip: opened.id, stop, keep: opened.keep } satisfies Entry, '', link)
    if (opened.keep) saveTrip(opened.id, link.slice(3))
  }, [opened, stop])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 8000)
    return () => clearTimeout(timer)
  }, [notice])

  const change = (trip: Trip, message?: string) => {
    if (!opened) return
    setNotice(message ? { text: message, undo: opened.trip } : null)
    setOpened({ ...opened, trip, keep: true })
  }

  /** Looks a city up, then uses it in an edit. */
  async function withCity(ref: PlaceRef, edit: (trip: Trip, place: PlaceRef, book: Book) => Trip) {
    try {
      const [city] = await loadCities([ref])
      if (!city) throw new Error(notFound([ref.city]))
      const place = refOf(city)
      setOpened((now) => {
        if (!now) return now
        const book = { ...now.book, [keyOf(place)]: city }
        return { ...now, book, trip: edit(now.trip, place, book), keep: true }
      })
    } catch (reason) {
      setNotice({ text: messageOf(reason) })
    }
  }

  return {
    trip: opened?.trip ?? null, book: opened?.book ?? null, id: opened?.id ?? null, stop, busy, error, notice,
    setError, setNotice, change,
    plan: (prompt: string) => load('planning', () => fromPlanner({ prompt }, true), true),
    planPlace: (request: PlaceTrip) => load('planning', () => fromPlanner(request, true), true),
    openSample: (sample: SampleId) => load('opening', () => fromPlanner({ sample }, false), true),
    openSaved: (id: string, code: string) => load('opening', () => fromCode(code, id, true), true),
    close() {
      history.pushState({} satisfies Entry, '', location.pathname)
      goHome()
    },
    openStop(index: number) {
      if (!opened) return
      // Going from city to city replaces the entry, so Back always returns to the route.
      const entry: Entry = { trip: opened.id, stop: index, keep: opened.keep }
      if (stop === null) history.pushState(entry, '', linkFor(opened.trip))
      setStop(index)
    },
    closeStop: () => history.back(),
    addCity: (ref: PlaceRef) => withCity(ref, (trip, place, book) => addStop(trip, place, book).trip),
    changeOrigin: (ref: PlaceRef, set: (trip: Trip, place: PlaceRef) => Trip) => withCity(ref, set),
  }
}
