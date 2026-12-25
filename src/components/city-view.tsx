'use client'

import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react'
import { useEffect, useId, useState, type CSSProperties, type RefObject } from 'react'
import { Money, plural, Reveal, Stepper, type Currency } from '@/components/bits'
import { loadSight, loadWeather, type SightInfo, type Weather } from '@/lib/api'
import { duration, shortDate, weekday } from '@/lib/dates'
import { suggest } from '@/lib/days'
import { km } from '@/lib/geo'
import { addSight, moveStop, nearerElsewhere, removeSight, removeStop, setNights, setStay } from '@/lib/edits'
import { hotelLink } from '@/lib/links'
import { nightCost, type Book, type Plan } from '@/lib/plan'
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
  onDay: (day: number) => void
  onSight: (id: string | null) => void
  onChange: (trip: Trip, message?: string) => void
  onHop: (stop: number) => void
  onClose: () => void
}

export function CityView({ trip, book, plan, index, day, sight, currency, heading, onDay, onSight, onChange, onHop, onClose }: Props) {
  const [adding, setAdding] = useState(false)
  const { stop, city, days, arrive, leave } = plan.stops[index]
  const today = days[day]
  const ideas = suggest(city, [...trip.stops.flatMap((s) => s.days.flat()), ...nearerElsewhere(trip, index, book)], today.sights)
  const showIdeas = adding || !today.sights.length
  const before = plan.stops[index - 1]
  const after = plan.stops[index + 1]

  function move(by: -1 | 1) {
    onChange(moveStop(trip, index, by))
    onHop(index + by)
  }

  return (
    <section className="panel trip city-panel" aria-label={city.name}>
      <div className="scroll">
        <button className="quiet back" onClick={onClose}><ArrowLeft size={16} strokeWidth={1.75} aria-hidden />{trip.title}</button>
        <h1 ref={heading} tabIndex={-1} className="title">{city.name}</h1>
        <div className="facts">
          {arrive && leave && <span>{shortDate(arrive)} to {shortDate(leave)}</span>}
          <Stepper value={stop.nights} unit="night" label={`Nights in ${city.name}`} max={MAX_NIGHTS} onChange={(nights) => onChange(setNights(trip, index, nights, book))} />
        </div>
        {arrive && <WeatherLine city={city} start={arrive} nights={stop.nights} />}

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
        <a className="out" href={hotelLink({ city: city.name, country: city.country }, arrive, leave, trip.people)} target="_blank" rel="noreferrer">See hotels on Booking.com</a>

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

        <ol className="sights">
          {today.sights.map((s, i) => (
            <SightRow city={city} key={s.id} sight={s} number={i + 1} open={s.id === sight} onToggle={() => onSight(s.id === sight ? null : s.id)} onRemove={() => onChange(removeSight(trip, index, s.id), `${s.name} removed.`)} />
          ))}
        </ol>

        {ideas.length > 0 ? (
          <>
            {today.sights.length > 0
              ? <button className="quiet add" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus size={16} strokeWidth={2} aria-hidden />Add a place</button>
              : <p className="note">Nothing planned. Pick a place to start the day.</p>}
            <Reveal open={showIdeas}>
              <ul className="ideas">
                {ideas.map((idea) => (
                  <li key={idea.id}>
                    <button onClick={() => onChange(addSight(trip, index, day, idea.id, book))}>
                      <span>{idea.name}<small>{about(idea, city)}</small></span>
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

function WeatherLine({ city, start, nights }: { city: City; start: string; nights: number }) {
  const [weather, setWeather] = useState<Weather | null>(null)
  useEffect(() => {
    const abort = new AbortController()
    loadWeather(city, start, nights, abort.signal).then(setWeather).catch(() => {})
    return () => abort.abort()
  }, [city, start, nights])
  if (!weather) return <p className="weather" />
  const { forecast, high, low, wetDays, days } = weather
  return (
    <p className="weather ready">
      {forecast ? 'Forecast' : 'These dates last year'}: {high}° by day, {low}° at night, {wetDays ? `rain on ${wetDays} of ${plural(days, 'day')}` : 'no rain'}
    </p>
  )
}

function SightRow({ sight, city, number, open, onToggle, onRemove }: { sight: Sight; city: City; number: number; open: boolean; onToggle: () => void; onRemove: () => void }) {
  const panel = useId()
  // Details load the first time a sight is opened, then stay for a smooth close.
  const [seen, setSeen] = useState(open)
  if (open && !seen) setSeen(true)
  return (
    <li className="sight" data-open={open} style={{ '--i': number } as CSSProperties}>
      <button className="row" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
        <i aria-hidden="true">{number}</i>
        <span>{sight.name}<small>{about(sight, city)}</small></span>
      </button>
      <button className="icon" aria-label={`Remove ${sight.name}`} onClick={onRemove}><X size={16} strokeWidth={1.75} aria-hidden /></button>
      <Reveal id={panel} open={open}>{seen && <SightDetails id={sight.id} name={sight.name} />}</Reveal>
    </li>
  )
}

function SightDetails({ id, name }: { id: string; name: string }) {
  const [info, setInfo] = useState<SightInfo | 'none' | null>(null)
  useEffect(() => {
    const abort = new AbortController()
    loadSight(id, abort.signal).then(setInfo).catch(() => { if (!abort.signal.aborted) setInfo('none') })
    return () => abort.abort()
  }, [id])
  if (info === 'none') return <p className="details note">No details for this place yet.</p>
  return (
    <div className="details">
      {(!info || info.photo) && (
        <div className="photo">
          {/* Wikimedia already serves these resized. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {info?.photo && <img src={info.photo.src} srcSet={info.photo.sizes} sizes="25rem" alt={name} onLoad={(event) => event.currentTarget.classList.add('loaded')} />}
        </div>
      )}
      {info && <p>{info.text}</p>}
      {info && <a className="out" href={info.url} target="_blank" rel="noreferrer">Photo and text from Wikipedia</a>}
    </div>
  )
}
