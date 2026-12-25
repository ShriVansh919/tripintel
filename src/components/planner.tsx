'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Ask } from '@/components/ask'
import { currencyOf } from '@/components/bits'
import { CityView } from '@/components/city-view'
import { Finder, type Found } from '@/components/finder'
import { Looks } from '@/components/looks'
import { RouteView } from '@/components/route-view'
import { Stage } from '@/components/stage'
import { useTrip } from '@/components/use-trip'
import { loadRates } from '@/lib/api'
import { setOrigin } from '@/lib/edits'
import { DEFAULT_LOOK, LOOKS, readLook, watchLook } from '@/lib/looks'
import { currencyFor, FALLBACK_RATES } from '@/lib/money'
import { buildPlan } from '@/lib/plan'
import { routeOf } from '@/lib/route'

const NOWHERE = { at: '', day: 0, sight: null as string | null }

export function Planner({ live }: { live: boolean }) {
  const look = useSyncExternalStore(watchLook, readLook, () => DEFAULT_LOOK)
  const { trip, book, id, stop, busy, error, notice, ...actions } = useTrip()
  const [rates, setRates] = useState(FALLBACK_RATES)
  const [pointed, setPointed] = useState<number | null>(null)
  const [focus, setFocus] = useState(NOWHERE)
  const [finding, setFinding] = useState(false)
  const [found, setFound] = useState<Found | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const routeHeading = useRef<HTMLHeadingElement>(null)
  const cityHeading = useRef<HTMLHeadingElement>(null)
  const last = useRef<{ id: string | null; stop: number | null }>({ id: null, stop: null })

  const plan = useMemo(() => trip && book && buildPlan(trip, book), [trip, book])
  const route = useMemo(() => {
    if (plan) return routeOf(plan)
    if (!finding || !found?.reach.places.length) return null
    const { from, places } = found.reach
    return { points: [{ ...from, name: from.city, home: true }, ...places.map((p) => ({ name: p.city, lat: p.lat, lng: p.lng, home: false }))], lines: [] }
  }, [plan, finding, found])
  const open = plan && stop !== null ? (plan.stops[stop] ?? null) : null

  // The open day and sight belong to one city, so they start again in the next.
  const at = `${id}/${stop}`
  const { day: chosen, sight } = focus.at === at ? focus : NOWHERE
  const day = open ? Math.min(chosen, open.days.length - 1) : 0
  const scene = useMemo(() => open && {
    city: open.city,
    pins: open.days.flatMap(({ sights }, i) => sights.map(({ id: key, name, lat, lng }, n) => ({ id: key, name, lat, lng, number: i === day ? n + 1 : null }))),
  }, [open, day])

  const currency = currencyOf(trip ? currencyFor(trip, rates) : 'INR', rates)

  useEffect(() => {
    loadRates().then(setRates).catch(() => {})
  }, [])

  // The finder has its own place in the browser's history, so Back works.
  useEffect(() => {
    const follow = () => setFinding(history.state?.find === true)
    addEventListener('popstate', follow)
    return () => removeEventListener('popstate', follow)
  }, [])

  // Moves keyboard and screen reader focus along with the view.
  useEffect(() => {
    const from = last.current
    last.current = { id, stop }
    if (from.id === id && from.stop === stop) return
    const target = !id ? field.current : stop !== null ? cityHeading.current : from.id === id && from.stop !== null ? document.getElementById(`stop-${from.stop}`) : routeHeading.current
    target?.focus({ preventScroll: stop !== null || from.id !== id })
    document.title = trip ? `${trip.title} | TripIntel` : 'TripIntel'
    // Only a change of view moves focus, not an edit to the trip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, stop])

  function pickSight(key: string) {
    const owner = open?.days.findIndex(({ sights }) => sights.some((s) => s.id === key)) ?? -1
    if (owner >= 0) setFocus({ at, day: owner, sight: key })
  }

  function openFinder() {
    history.pushState({ find: true }, '', location.pathname)
    actions.setError('')
    setFinding(true)
  }

  function pickPlace(index: number) {
    const place = found?.reach.places[index]
    if (!place || !found || busy) return
    const { from, nights, people, budget, topic } = found.wish
    void actions.planPlace({ to: { city: place.city, country: place.country }, from, nights, people, budget: { amount: budget, currency: currency.code }, ...(topic && { topic }) })
  }

  function suggestCity(name: string) {
    if (!field.current || busy) return
    field.current.value = `5 days in ${name}`
    field.current.focus({ preventScroll: true })
  }

  async function share() {
    const touch = matchMedia('(pointer: coarse)').matches
    try {
      if (touch && navigator.share) {
        await navigator.share({ title: trip!.title, url: location.href })
        return false
      }
      await navigator.clipboard.writeText(location.href)
      return true
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) actions.setNotice({ text: 'Copy the link from the address bar to share this trip.' })
      return false
    }
  }

  return (
    <main style={LOOKS[look].ui as CSSProperties}>
      <Stage
        look={look} busy={busy === 'planning'} tripId={id ?? (route && found ? `find ${JSON.stringify(found.wish)}` : null)} route={route} scene={scene} sight={sight} pointed={pointed}
        onCity={suggestCity} onStop={trip ? actions.openStop : pickPlace} onSight={pickSight} onFail={(text) => (trip ? actions.setNotice({ text }) : actions.setError(text))}
      />
      {trip ? <button className="brand" onClick={() => { setFinding(false); actions.close() }} aria-label="TripIntel, plan another trip">TripIntel</button> : <p className="brand">TripIntel</p>}
      <Looks current={look} />

      {trip && book && plan ? (
        <>
          <RouteView
            key={id} trip={trip} book={book} plan={plan} currency={currency} heading={routeHeading} away={open !== null} live={live}
            onChange={actions.change} onOpen={actions.openStop} onPoint={setPointed} onShare={share}
            onAddCity={actions.addCity} onOrigin={(place) => actions.changeOrigin(place, setOrigin)}
          />
          {open && (
            <CityView
              key={at} trip={trip} book={book} plan={plan} index={stop!} day={day} sight={sight} currency={currency} heading={cityHeading}
              onDay={(next) => setFocus({ at, day: next, sight: null })} onSight={(key) => setFocus({ at, day, sight: key })}
              onChange={actions.change} onHop={actions.openStop} onClose={actions.closeStop}
            />
          )}
        </>
      ) : finding ? (
        <Finder found={found} currency={currency} busy={busy !== null} error={error} onFound={setFound} onPoint={setPointed} onPick={(place) => pickPlace(found!.reach.places.indexOf(place))} onClose={() => history.back()} />
      ) : (
        <Ask field={field} onFind={openFinder} busy={busy} error={error} onPlan={actions.plan} onSample={actions.openSample} onSaved={actions.openSaved} onError={actions.setError} />
      )}

      <div className="notice" role="status" data-shown={notice !== null}>
        {notice && <span>{notice.text}</span>}
        {notice?.undo && <button onClick={() => actions.change(notice.undo!)}>Undo</button>}
      </div>
    </main>
  )
}
