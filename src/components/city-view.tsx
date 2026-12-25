'use client'

import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react'
import { Fragment, useEffect, useId, useState, type CSSProperties, type RefObject } from 'react'
import { Money, plural, Reveal, Stepper, type Currency } from '@/components/bits'
import { Lunch } from '@/components/food'
import { Photo } from '@/components/photo'
import { useGuide, usePhotos, useWeather } from '@/components/use-info'
import { loadHours, loadSight, type SightInfo } from '@/lib/api'
import { dateSpan, duration, weekday, weekdayOf } from '@/lib/dates'
import { isIndoors, suggest } from '@/lib/days'
import { km } from '@/lib/geo'
import { addSight, moveStop, nearerElsewhere, removeSight, removeStop, setNights, setStay } from '@/lib/edits'
import type { SightFacts } from '@/lib/guide'
import { nightCost, type Book, type Plan, type PlannedStop } from '@/lib/plan'
import { clock, timetable, type Visit, type Week } from '@/lib/schedule'
import { MAX_NIGHTS, type Trip } from '@/lib/trip'
import { STAYS, type City, type Sight, type Stay } from '@/lib/types'

const STAY_NAMES: Record<Stay, string> = { simple: 'Simple', comfort: 'Comfort', luxury: 'Luxury' }

/** What a sight is, how long it takes, and how far out it is when that matters. */
function about(sight: Sight, city: City) {
  const away = km(sight, city)
  return `${sight.kind}, ${duration(sight.minutes)}${away >= 20 ? `, ${Math.round(away / 5) * 5} km away` : ''}`
}

type Props = {
  trip: Trip
  book: Book
  plan: Plan
  index: number
  day: number
  sight: string | null
  currency: Currency
  heading: RefObject<HTMLHeadingElement | null>
  away: boolean
  onDay: (day: number) => void
  onSight: (id: string | null) => void
  /** Brings up the guide, on screens where it is hidden. */
  onMap: () => void
  onChange: (trip: Trip, message?: string) => void
  onHop: (stop: number) => void
  onClose: () => void
}

export function CityView({ trip, book, plan, index, day, sight, currency, heading, away, onDay, onSight, onMap, onChange, onHop, onClose }: Props) {
  const [adding, setAdding] = useState<'any' | 'indoors' | null>(null)
  const hours = useHours(plan.stops[index].city)
  const { stop, city, days, arrive, leave } = plan.stops[index]
  const today = days[day]
  const used = [...trip.stops.flatMap((s) => s.days.flat()), ...nearerElsewhere(trip, index, book)]
  const ideas = suggest(city, used, today.sights, 6, adding === 'indoors' ? isIndoors : undefined)
  const hasIndoors = suggest(city, used, today.sights, 1, isIndoors).length > 0
  const { visits, lunch } = timetable(today.sights, city, today.start, today.date ? weekdayOf(today.date) : null, hours)
  const train = plan.legs.find((leg) => leg.to === city && leg.date === arrive)?.train
  const { data: guide } = useGuide(city)
  // Every sight that can show up here is asked for at once, so adding one doesn't wait for its photo.
  const photos = usePhotos([...days.flatMap((d) => d.sights), ...[...city.sights].sort((a, b) => b.fame - a.fame)].map((s) => s.id))
  const showIdeas = adding !== null || !today.sights.length
  const before = plan.stops[index - 1]
  const after = plan.stops[index + 1]

  function move(by: -1 | 1) {
    onChange(moveStop(trip, index, by))
    onHop(index + by)
  }

  return (
    <section className="panel trip city-panel" aria-label={city.name} data-away={away} inert={away}>
      <div className="scroll">
        <button className="quiet back" onClick={onClose}><ArrowLeft size={16} strokeWidth={1.75} aria-hidden />{trip.title}</button>
        <h1 ref={heading} tabIndex={-1} className="title">{city.name}</h1>
        <div className="facts">
          {arrive && leave && <span>{dateSpan(arrive, leave)}</span>}
          <Stepper value={stop.nights} unit="night" label={`Nights in ${city.name}`} max={MAX_NIGHTS} onChange={(nights) => onChange(setNights(trip, index, nights, book))} />
        </div>
        {arrive && <WeatherLine stop={plan.stops[index]} />}

        <fieldset className="stays">
          <legend>Stay <small>per night for {trip.people === 1 ? '1 person' : `${trip.people} people`}</small></legend>
          {STAYS.map((stay) => (
            <label key={stay}>
              <input type="radio" name="stay" checked={stop.stay === stay} onChange={() => onChange(setStay(trip, index, stay))} />
              <span>{STAY_NAMES[stay]}</span>
              <Money usd={nightCost(city, stay, trip.people)} currency={currency} />
            </label>
          ))}
        </fieldset>

        <fieldset className="days">
          <legend className="hidden">Day</legend>
          {days.map(({ number, date }, i) => (
            <label key={number}>
              <input type="radio" name="day" checked={i === day} onChange={() => onDay(i)} />
              <small>{date ? weekday(date) : 'Day'}</small>
              <span>{date ? Number(date.slice(8)) : number}</span>
            </label>
          ))}
        </fieldset>

        {today.start === null && <p className="note">{train ? 'You’re on the way or arrive too late for sights this day.' : 'This day goes on getting here.'}</p>}
        <ol className="sights">
          {visits.map((visit, i) => { const s = visit.sight; return (
            <Fragment key={s.id}>
            <SightRow city={city} visit={visit} sight={s} number={i + 1} photo={photos[s.id]} facts={guide?.sights[s.id]} onMap={onMap} open={s.id === sight} onToggle={() => onSight(s.id === sight ? null : s.id)} onRemove={() => onChange(removeSight(trip, index, s.id), `${s.name} removed.`)} />
            {lunch?.after === i && <Lunch at={lunch.from} near={s} />}
            </Fragment>
          ) })}
        </ol>

        {ideas.length > 0 || adding ? (
          <>
            {today.sights.length > 0
              ? (
                <div className="more">
                  <button className="quiet add" aria-expanded={adding === 'any'} onClick={() => setAdding(adding === 'any' ? null : 'any')}><Plus size={16} strokeWidth={2} aria-hidden />Add a place</button>
                  {hasIndoors && <button className="quiet" aria-expanded={adding === 'indoors'} onClick={() => setAdding(adding === 'indoors' ? null : 'indoors')}>If it rains</button>}
                </div>
              )
              : <p className="note">Nothing planned. Pick a place to start the day.</p>}
            <Reveal open={showIdeas}>
              <ul className="ideas">
                {ideas.map((idea) => (
                  <li key={idea.id}>
                    <button onClick={() => onChange(addSight(trip, index, day, idea.id, book))}>
                      <Photo src={photos[idea.id]} />
                      <span>{idea.name}<small>{about(idea, city)}{guide?.sights[idea.id]?.price && `. ${feeLine(guide.sights[idea.id].price)}`}</small></span>
                      <Plus size={16} strokeWidth={2} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </Reveal>
          </>
        ) : !today.sights.length && <p className="note">No sights on our map for this day. Leave it free, or spend the night somewhere else.</p>}

        {plan.stops.length > 1 && (
          <div className="actions">
            {before && <button className="quiet" onClick={() => move(-1)}>Visit earlier</button>}
            {after && <button className="quiet" onClick={() => move(1)}>Visit later</button>}
            <button className="quiet" onClick={() => { onChange(removeStop(trip, index), `${city.name} removed.`); onClose() }}>Remove {city.name}</button>
          </div>
        )}
      </div>

      {plan.stops.length > 1 && (
        <nav className="bar" aria-label="Other cities">
          {before ? <button className="quiet" onClick={() => onHop(index - 1)}><ArrowLeft size={16} strokeWidth={1.75} aria-hidden />{before.city.name}</button> : <span />}
          {after && <button className="quiet" onClick={() => onHop(index + 1)}>{after.city.name}<ArrowRight size={16} strokeWidth={1.75} aria-hidden /></button>}
        </nav>
      )}
    </section>
  )
}

const NO_HOURS: Record<string, Week> = {}
/** Opening hours from the map. The plan works without them. */
function useHours(city: City) {
  const [hours, setHours] = useState(NO_HOURS)
  useEffect(() => {
    const abort = new AbortController()
    loadHours(city, abort.signal).then(setHours).catch(() => {})
    return () => abort.abort()
  }, [city])
  return hours
}

function WeatherLine({ stop }: { stop: PlannedStop }) {
  const weather = useWeather([stop])?.[0]
  if (!weather) return <p className="weather" />
  const { forecast, high, low, wetDays, days } = weather
  return (
    <p className="weather ready">
      {forecast ? 'Forecast' : 'These dates last year'}: {high}° by day, {low}° at night, {wetDays ? `rain on ${wetDays} of ${plural(days, 'day')}` : 'no rain'}
    </p>
  )
}

/** The first price in a longer note about fees. */
const feeLine = (price: string) => price.split(/[;.](?=\s)|, but |\n/)[0]

type SightRowProps = { sight: Sight; visit: Visit; city: City; number: number; photo: string | undefined; facts: SightFacts | undefined; open: boolean; onMap: () => void; onToggle: () => void; onRemove: () => void }

function SightRow({ sight, visit, city, number, photo, facts, open, onMap, onToggle, onRemove }: SightRowProps) {
  const panel = useId()
  // Details load the first time a sight is opened, then stay for a smooth close.
  const [seen, setSeen] = useState(open)
  if (open && !seen) setSeen(true)
  return (
    <li className="sight" data-open={open} style={{ '--i': number } as CSSProperties}>
      <button className="row" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
        <i aria-hidden="true">{number}</i>
        <span>{sight.name}<small><span className="time">{clock(visit.from)} to {clock(visit.until)}</span>, {about(sight, city).replace(/, [^,]*(min|h)\b/, '')}</small>{facts?.price && <small className="fee">{feeLine(facts.price)}</small>}{visit.warning && <small className="warning">{visit.warning}</small>}</span>
        <Photo src={photo} />
      </button>
      <button className="icon" aria-label={`Remove ${sight.name}`} onClick={onRemove}><X size={16} strokeWidth={1.75} aria-hidden /></button>
      <Reveal id={panel} open={open}>{seen && <SightDetails id={sight.id} name={sight.name} facts={facts} onMap={onMap} />}</Reveal>
    </li>
  )
}

function SightDetails({ id, name, facts, onMap }: { id: string; name: string; facts: SightFacts | undefined; onMap: () => void }) {
  const [info, setInfo] = useState<SightInfo | 'none' | null>(null)
  useEffect(() => {
    const abort = new AbortController()
    loadSight(id, abort.signal).then(setInfo).catch(() => { if (!abort.signal.aborted) setInfo('none') })
    return () => abort.abort()
  }, [id])
  return (
    <div className="details">
      {info !== 'none' && (!info || info.photo) && (
        <div className="photo">
          {/* Wikimedia already serves these resized. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {info?.photo && <img src={info.photo.src} srcSet={info.photo.sizes} sizes="25rem" alt={name} onLoad={(event) => event.currentTarget.classList.add('loaded')} />}
        </div>
      )}
      {info && info !== 'none' && <p>{info.text}</p>}
      {facts && (
        <dl className="visit">
          {facts.price && <div><dt>Entry</dt><dd>{facts.price}</dd></div>}
          {facts.hours && <div><dt>Open</dt><dd>{facts.hours}</dd></div>}
          {facts.text && <div><dt>Tip</dt><dd>{facts.text}</dd></div>}
        </dl>
      )}
      {info === 'none' && !facts && <p className="note">No details for this place yet.</p>}
      <button className="out switched" onClick={onMap}>Show on Google Maps</button>
      {info && info !== 'none' && <a className="out" href={info.url} target="_blank" rel="noreferrer">Photo and text from Wikipedia</a>}
    </div>
  )
}
