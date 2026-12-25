import { useEffect, useEffectEvent, useState } from 'react'
import { loadGuide, loadPhotos, loadWeather, type Weather } from '@/lib/api'
import type { PlannedStop } from '@/lib/plan'
import type { City } from '@/lib/types'

const kept = new Map<string, unknown>()
const asked = new Map<string, Promise<unknown>>()

type Info<T> = { data: T | null; error: string }
/** Loads something once and remembers it, so moving between tabs and cities never waits twice. */
export function useInfo<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>): Info<T> {
  const [failed, setFailed] = useState({ key: '', error: '' })
  const [, setArrived] = useState('')
  const start = useEffectEvent(() => load(new AbortController().signal))
  useEffect(() => {
    if (!key || kept.has(key)) return
    let here = true
    const task = asked.get(key) ?? start()
    asked.set(key, task)
    task.then(
      (data) => { kept.set(key, data); if (here) setArrived(key) },
      (reason) => { if (here) setFailed({ key, error: reason instanceof Error ? reason.message : 'Something went wrong.' }) },
    ).finally(() => asked.delete(key))
    return () => { here = false }
  }, [key])
  return { data: key ? ((kept.get(key) as T) ?? null) : null, error: failed.key === key ? failed.error : '' }
}

/** A city's guide. Its places arrive first; `whole` turns true with the summary, which takes the AI a few seconds. */
export function useGuide(city: City) {
  const key = `${city.name}|${city.country}`
  const quick = useInfo(`places ${key}`, (signal) => loadGuide(city, true, signal))
  const full = useInfo(quick.data && `guide ${key}`, (signal) => loadGuide(city, false, signal))
  return { data: full.data ?? quick.data, error: quick.error, whole: full.data !== null || full.error !== '' }
}

const NO_PHOTOS: Record<string, string> = {}
export function usePhotos(ids: string[]): Record<string, string> {
  const wanted = [...new Set(ids)].slice(0, 50)
  return useInfo(wanted.length ? `photos ${wanted.join()}` : null, (signal) => loadPhotos(wanted, signal)).data ?? NO_PHOTOS
}

/** The weather at every stop, in order. Null for a stop where it isn't known. */
export function useWeather(stops: PlannedStop[]): (Weather | null)[] | null {
  const key = stops.every((s) => s.arrive) ? `weather ${stops.map((s) => `${s.city.name}${s.arrive}${s.stop.nights}`).join()}` : null
  return useInfo(key, (signal) => Promise.all(stops.map(({ city, arrive, stop }) => loadWeather(city, arrive!, stop.nights, signal).catch(() => null)))).data
}
