'use client'

import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useState, type CSSProperties, type RefObject } from 'react'
import { Money, Reveal, RIDE_NAMES, RideIcon, Stepper, type Currency } from '@/components/bits'
import { Photo } from '@/components/photo'
import { PlaceSearch } from '@/components/place-search'
import { later, TrainList, titleOf } from '@/components/trains'
import { usePhotos } from '@/components/use-info'
import { dateSpan, duration } from '@/lib/dates'
import { removeStop, setNights, setRide, setTrain } from '@/lib/edits'
import { rideLink } from '@/lib/links'
import { formatMoney, readAmount } from '@/lib/money'
import { buildPlan, fitBudget, type Book, type Costs, type Leg, type Plan, type PlannedStop } from '@/lib/plan'
import { legPace, ROUTE_DELAY_MS } from '@/lib/route'
import { clock } from '@/lib/schedule'
import { MAX_NIGHTS, MAX_PEOPLE, MAX_STOPS, type PlaceRef, type Train, type Trip } from '@/lib/trip'
import type { City, Sight } from '@/lib/types'

type Props = {
  trip: Trip
  book: Book
  plan: Plan
  currency: Currency
  heading: RefObject<HTMLHeadingElement | null>
  /** True while a city is open on top of the route. */
  away: boolean
  /** The journey that is open, which the guide's map follows. */
  openLeg: number | null
  onLeg: (leg: number | null) => void
  /** Brings up the guide, on screens where it is hidden. */
  onMap: () => void
  onChange: (trip: Trip, message?: string) => void
  onOpen: (stop: number) => void
  onPoint: (stop: number | null) => void
  onAddCity: (place: PlaceRef) => void
  onOrigin: (place: PlaceRef) => void
  onShare: () => Promise<boolean>
}

const refOf = (city: City): PlaceRef => ({ city: city.name, country: city.country })

export function RouteView({ trip, book, plan, currency, heading, away, openLeg, onLeg, onMap, onChange, onOpen, onPoint, onAddCity, onOrigin, onShare }: Props) {
  const [changingHome, setChangingHome] = useState(false)
  const [copied, setCopied] = useState(false)
  const [drawn, setDrawn] = useState(false)
  const home = plan.legs.find((leg) => leg.home)?.to
  const pace = { '--pace': `${legPace(plan.legs.length)}ms`, '--wait': `${ROUTE_DELAY_MS}ms` } as CSSProperties
  const best = plan.stops.map(bestOf)
  const photos = usePhotos(best.flatMap((sights) => sights.map((s) => s.id)))
  const over = trip.budget ? plan.costs.total * currency.rate - trip.budget.amount : 0

  // The line in the list fills in step with the route on the globe, but only the first time.
  const drawing = ROUTE_DELAY_MS + legPace(plan.legs.length) * plan.legs.length
  useEffect(() => {
    const timer = setTimeout(() => setDrawn(true), drawing)
    return () => clearTimeout(timer)
  }, [drawing])

  const journey = (index: number) => {
    const leg = plan.legs[index]
    // Without a starting city, the first journey goes from the first stop to the second.
    const stop = home ? index : index + 1
    return leg && (
      <Journey
        key={`to-${stop}`} leg={leg} order={index} open={openLeg === index} people={trip.people} currency={currency}
        onMap={onMap} onToggle={() => onLeg(openLeg === index ? null : index)} onPick={(ride) => onChange(setRide(trip, stop, ride))}
        onTrain={(train) => onChange(setTrain(trip, stop, train, book), plan.stops[stop] ? `${plan.stops[stop].city.name} is planned around this train.` : undefined)}
      />
    )
  }

  async function share() {
    if (!(await onShare())) return
    setCopied(true)
    setTimeout(() => setCopied(false), 2200)
  }

  return (
    <section className="panel trip" aria-label="Route" data-away={away} inert={away} style={pace}>
      <div className="scroll">
        <h1 ref={heading} tabIndex={-1} className="title">{trip.title}</h1>
        <div className="facts">
          <Dates trip={trip} end={plan.end} onChange={(start) => onChange({ ...trip, start })} />
          <Stepper value={trip.people} unit="person" label="People" max={MAX_PEOPLE} onChange={(people) => onChange({ ...trip, people })} />
        </div>

        <ol className="timeline" data-drawn={drawn}>
          <li className="end">
            {home && !changingHome ? (
              <button onClick={() => setChangingHome(true)} aria-label={`Starting from ${home.name}. Change`}>{home.name}</button>
            ) : (
              <PlaceSearch label="Starting from" onPick={(place) => { setChangingHome(false); onOrigin(place) }} />
            )}
          </li>
          {plan.stops.map((stop, i) => (
            <StopRows key={`${stop.city.name}|${plan.stops.slice(0, i).filter((s) => s.city === stop.city).length}`}>
              {home ? journey(i) : i > 0 && journey(i - 1)}
              <Stop
                stop={stop} best={best[i]} photo={best[i].map((s) => photos[s.id]).find(Boolean)} index={i} reached={home ? i + 0.85 : i - 0.15} onOpen={() => onOpen(i)} onPoint={onPoint} onNights={(nights) => onChange(setNights(trip, i, nights, book))}
                onRemove={plan.stops.length > 1 ? () => onChange(removeStop(trip, i), `${stop.city.name} removed.`) : undefined}
              />
            </StopRows>
          ))}
          {home && journey(plan.legs.length - 1)}
          {home && <li className="end"><span>{home.name}</span></li>}
        </ol>

        {plan.stops.length < MAX_STOPS && <PlaceSearch label="Add a city" onPick={onAddCity} />}
        <CostList costs={plan.costs} currency={currency} />
        <Budget trip={trip} book={book} plan={plan} currency={currency} over={over} onChange={onChange} />
      </div>

      <footer className="bar">
        <p>
          <strong><Money usd={plan.costs.total} currency={currency} /></strong>
          <small>
            {trip.budget && Math.abs(over) > trip.budget.amount * 0.02
              ? <><Money usd={Math.abs(over) / currency.rate} currency={currency} /> {over > 0 ? 'over' : 'under'} budget</>
              : `Estimate for ${trip.people === 1 ? '1 person' : `${trip.people} people`}`}
          </small>
        </p>
        <button className="primary" onClick={share}><span aria-live="polite">{copied ? 'Link copied' : 'Share trip'}</span></button>
      </footer>
    </section>
  )
}

const bestOf = ({ days }: PlannedStop) => days.flatMap((day) => day.sights).sort((a, b) => b.fame - a.fame).slice(0, 3)

/** Keeps a stop and the journey to it together when the route changes. */
const StopRows = ({ children }: { children: React.ReactNode }) => <>{children}</>

function Dates({ trip, end, onChange }: { trip: Trip; end: string | null; onChange: (start: string | null) => void }) {
  return (
    <label className="dates">
      <span>{trip.start && end ? dateSpan(trip.start, end) : 'Add dates'}</span>
      <input
        type="date" aria-label="First day" value={trip.start ?? ''} onChange={(event) => onChange(event.target.value || null)}
        onClick={(event) => {
          try {
            event.currentTarget.showPicker()
          } catch {
            // Older browsers open their own picker.
          }
        }}
      />
    </label>
  )
}

function Stop({ stop: { city, arrive, leave, stop }, best, photo, index, reached, onOpen, onPoint, onNights, onRemove }: { stop: PlannedStop; best: Sight[]; photo: string | undefined; index: number; reached: number; onOpen: () => void; onPoint: (stop: number | null) => void; onNights: (nights: number) => void; onRemove?: () => void }) {
  return (
    <li className="stop" style={{ '--i': index, '--at': reached } as CSSProperties} onPointerEnter={() => onPoint(index)} onPointerLeave={() => onPoint(null)}>
      <button id={`stop-${index}`} className="place" onClick={onOpen}>
        <Photo src={photo} />
        <span className="about">
          <span className="name">{city.name}</span>
          {arrive && leave && <span className="when">{dateSpan(arrive, leave)}</span>}
          {best.length > 0 && <span className="peek">{best.map((sight) => sight.name).join(', ')}</span>}
        </span>
      </button>
      <Stepper value={stop.nights} unit="night" label={`Nights in ${city.name}`} max={MAX_NIGHTS} onChange={onNights} onRemove={onRemove} />
    </li>
  )
}

type JourneyProps = { leg: Leg; order: number; open: boolean; people: number; currency: Currency; onMap: () => void; onToggle: () => void; onPick: (ride: Leg['ride']['ride']) => void; onTrain: (train: Train) => void }

function Journey({ leg: { from, to, options, ride, date, train }, order, open, people, currency, onMap, onToggle, onPick, onTrain }: JourneyProps) {
  const panel = useId()
  // Trains are only looked up once someone opens the journey.
  const [seen, setSeen] = useState(open)
  if (open && !seen) setSeen(true)
  const byTrain = ride.ride === 'train'
  const cheapest = options.reduce((a, b) => (b.usd < a.usd ? b : a))
  const fastest = options.reduce((a, b) => (b.minutes < a.minutes ? b : a))
  const tag = (option: Leg['ride']) => (options.length < 2 ? '' : option === fastest ? 'Fastest' : option === cheapest ? 'Cheapest' : '')
  return (
    <li className={ride.ride === 'flight' ? 'journey air' : 'journey'} style={{ '--i': order, '--at': order } as CSSProperties}>
      <button className="ride" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
        <RideIcon ride={ride.ride} />
        <span>{RIDE_NAMES[ride.ride]}<span className="hidden"> from {from.name} to {to.name}</span></span>
        <span className="time">{train ? `${clock(train.leave)} to ${clock(train.arrive)}${later(train.arrive)}` : duration(ride.minutes)}</span>
        <Money usd={ride.usd} currency={currency} />
        <ChevronDown size={16} strokeWidth={1.75} aria-hidden />
      </button>
      <Reveal id={panel} open={open}>
        <fieldset className="options">
          <legend className="hidden">How to get from {from.name} to {to.name}</legend>
          {options.map((option) => (
            <label key={option.ride}>
              <input type="radio" name={panel} checked={option === ride} onChange={() => onPick(option.ride)} />
              <span>{RIDE_NAMES[option.ride]}{option.from && <small> {option.from} to {option.to}</small>}</span>
              <span className="tag">{tag(option)}</span>
              <span className="time">{duration(option.minutes)}</span>
              <Money usd={option.usd} currency={currency} />
            </label>
          ))}
        </fieldset>
        {train && <p className="note trains-note">{titleOf(train)}, {duration(train.minutes)}. The fare is our estimate.</p>}
        {seen && byTrain && <TrainList from={from} to={to} date={date} picked={train} onPick={onTrain} />}
        {ride.ride === 'flight'
          ? <a className="out" href={rideLink(ride, refOf(from), refOf(to), date, people)} target="_blank" rel="noreferrer">See live fares on Google Flights</a>
          : <button className="out switched" onClick={onMap}>See the way on Google Maps</button>}
      </Reveal>
    </li>
  )
}

const COSTS: [keyof Costs, string][] = [['travel', 'Travel'], ['stays', 'Stays'], ['food', 'Food'], ['around', 'Getting around']]

function CostList({ costs, currency }: { costs: Costs; currency: Currency }) {
  return (
    <section className="costs" aria-label="Costs">
      <div className="split" aria-hidden="true">
        {COSTS.map(([key]) => <i key={key} data-cost={key} style={{ flexGrow: costs[key] / costs.total }} />)}
      </div>
      <dl>
        {COSTS.map(([key, name]) => (
          <div key={key} data-cost={key}>
            <dt>{name}</dt>
            <dd><Money usd={costs[key]} currency={currency} /></dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Budget({ trip, book, plan, currency, over, onChange }: { trip: Trip; book: Book; plan: Plan; currency: Currency; over: number; onChange: Props['onChange'] }) {
  const amount = trip.budget?.amount ?? null
  const symbol = formatMoney(0, currency.code).replace(/[\d\s]/g, '')
  const cheaper = over > 0 && trip.budget ? fitBudget(trip, book, trip.budget.amount / currency.rate) : null
  const canSave = cheaper && (buildPlan(cheaper, book)?.costs.total ?? Infinity) < plan.costs.total * 0.99

  function commit(text: string) {
    const next = readAmount(text)
    if (next !== amount) onChange({ ...trip, budget: next ? { amount: next, currency: currency.code } : null })
  }

  return (
    <div className="budget">
      <label>
        <span>Budget</span>
        <span className="amount">
          <i aria-hidden="true">{symbol}</i>
          <input
            key={`${amount}${currency.code}`} inputMode="decimal" autoComplete="off" placeholder="Any" maxLength={20} defaultValue={amount ? formatMoney(amount, currency.code).replace(symbol, '').trim() : ''}
            onBlur={(event) => commit(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
          />
        </span>
      </label>
      {canSave && <button className="quiet" onClick={() => onChange(cheaper, 'Switched to cheaper stays and rides.')}>Make it cheaper</button>}
      <p className="note">Prices are estimates from typical local costs. Check live prices before you book.</p>
    </div>
  )
}
