'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { Ask } from '@/components/ask'
import { currencyOf } from '@/components/bits'
import { CityView } from '@/components/city-view'
import { Guide, type Focus, type Tabs } from '@/components/guide'
import { Finder, type Found } from '@/components/finder'
import { Looks } from '@/components/looks'
import { RouteView } from '@/components/route-view'
import { Season } from '@/components/season'
import { Stage } from '@/components/stage'
import { useTrip } from '@/components/use-trip'
import { loadRates, type SeasonPlace } from '@/lib/api'
import { setOrigin } from '@/lib/edits'
import { DEFAULT_LOOK, LOOKS, readLook, watchLook } from '@/lib/looks'
import { currencyFor, FALLBACK_RATES } from '@/lib/money'
import { buildPlan } from '@/lib/plan'
import { routeOf } from '@/lib/route'
import { readTrips } from '@/lib/saved'

const TAB: Focus = { kind: 'tab' }
const NOWHERE = { at: '', day: 0, sight: null as string | null, shown: TAB as Focus }

/** From here on the guide fits beside the plan. Below, a switch goes between them. */
const ROOM = '(min-width: 1100px)'
const watchRoom = (change: () => void) => {
  const query = matchMedia(ROOM)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}

export function Planner({ live }: { live: boolean }) {
  const look = useSyncExternalStore(watchLook, readLook, () => DEFAULT_LOOK)
  const { trip, book, id, stop, busy, error, notice, ...actions } = useTrip()
  const [rates, setRates] = useState(FALLBACK_RATES)
  const [pointed, setPointed] = useState<number | null>(null)
  const [focus, setFocus] = useState(NOWHERE)
  const [tabs, setTabs] = useState<Tabs>({ trip: 'ready', city: 'see' })
  const [side, setSide] = useState<'plan' | 'guide'>('plan')
  const [big, setBig] = useState(false)
  const wide = useSyncExternalStore(watchRoom, () => matchMedia(ROOM).matches, () => true)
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
  const { day: chosen, sight, shown } = focus.at === at ? focus : NOWHERE
  const day = open ? Math.min(chosen, open.days.length - 1) : 0
  const guided = wide || side === 'guide'
  const reading = !wide && side === 'guide'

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

  const show = (next: Focus) => setFocus({ at, day, sight, shown: next })
  function changeTab(next: Tabs) {
    setTabs(next)
    show(TAB)
  }
  function openMap() {
    if (!wide) setSide('guide')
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

  function pickSeason(place: SeasonPlace, start: string) {
    // People usually leave from where they left last time.
    const from = readTrips().find((saved) => saved.trip.origin)?.trip.origin
    void actions.planPlace({ to: { city: place.city, country: place.country }, nights: 3, people: 1, start, ...(from && from.city !== place.city && { from }) })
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
        look={look} busy={busy === 'planning'} tripId={id ?? (route && found ? `find ${JSON.stringify(found.wish)}` : null)} route={route} city={open?.city ?? null} guided={trip !== null && guided} pointed={pointed}
        onCity={suggestCity} onStop={trip ? actions.openStop : pickPlace} onFail={(text) => (trip ? actions.setNotice({ text }) : actions.setError(text))}
      />
      {trip ? <button className="brand" onClick={() => { setFinding(false); setSide('plan'); actions.close() }} aria-label="TripIntel, plan another trip">TripIntel</button> : <p className="brand">TripIntel</p>}
      <Looks current={look} />

      {trip && book && plan ? (
        <>
          {!wide && (
            <fieldset className="sides">
              <legend className="hidden">Show</legend>
              {(['plan', 'guide'] as const).map((name) => <label key={name}><input type="radio" name="side" checked={side === name} onChange={() => setSide(name)} /><span>{name === 'plan' ? 'Plan' : 'Guide'}</span></label>)}
            </fieldset>
          )}
          <RouteView
            key={id} trip={trip} book={book} plan={plan} currency={currency} heading={routeHeading} away={open !== null || reading}
            openLeg={stop === null && shown.kind === 'leg' ? shown.index : null} onLeg={(leg) => show(leg === null ? TAB : { kind: 'leg', index: leg })} onMap={openMap}
            onChange={actions.change} onOpen={actions.openStop} onPoint={setPointed} onShare={share}
            onAddCity={actions.addCity} onOrigin={(place) => actions.changeOrigin(place, setOrigin)}
          />
          {open && (
            <CityView
              key={at} trip={trip} book={book} plan={plan} index={stop!} day={day} sight={sight} currency={currency} heading={cityHeading} away={reading} onMap={openMap}
              onDay={(next) => setFocus({ at, day: next, sight: null, shown: TAB })} onSight={(key) => setFocus({ at, day, sight: key, shown: key ? { kind: 'sight', id: key } : TAB })}
              onChange={actions.change} onHop={actions.openStop} onClose={actions.closeStop}
            />
          )}
          <Guide
            trip={trip} plan={plan} index={open ? stop : null} day={day} tabs={tabs} focus={shown} currency={currency} live={live}
            visible={guided} big={big && wide} onBig={setBig} onTab={changeTab} onShow={(view) => show({ kind: 'view', view })}
          />
        </>
      ) : finding ? (
        <Finder found={found} currency={currency} busy={busy !== null} error={error} onFound={setFound} onPoint={setPointed} onPick={(place) => pickPlace(found!.reach.places.indexOf(place))} onClose={() => history.back()} />
      ) : (
        <div className="start">
        <Ask field={field} onFind={openFinder} busy={busy} error={error} onPlan={actions.plan} onSample={actions.openSample} onSaved={actions.openSaved} onError={actions.setError} />
        <Season busy={busy !== null} onPick={pickSeason} />
        </div>
      )}

      <div className="notice" role="status" data-shown={notice !== null}>
        {notice && <span>{notice.text}</span>}
        {notice?.undo && <button onClick={() => actions.change(notice.undo!)}>Undo</button>}
      </div>
    </main>
  )
}
