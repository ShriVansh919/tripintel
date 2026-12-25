'use client'

import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Money, plural, RIDE_NAMES, Stepper, type Currency } from '@/components/bits'
import { Photo } from '@/components/photo'
import { PlaceSearch } from '@/components/place-search'
import { usePhotos } from '@/components/use-info'
import { findPlaces, type Place, type Reach } from '@/lib/api'
import { duration } from '@/lib/dates'
import { formatMoney, readAmount } from '@/lib/money'
import { MAX_PEOPLE, type PlaceRef } from '@/lib/trip'
import { TOPICS, type Topic } from '@/lib/types'

export type Wish = { from: PlaceRef; nights: number; people: number; budget: number; topic: Topic | null }
export type Found = { wish: Wish; reach: Reach }

const TOPIC_NAMES: Record<Topic, string> = { history: 'History', temples: 'Temples', museums: 'Museums', nature: 'Nature', city: 'City life', fun: 'Beaches and fun' }

type Props = {
  found: Found | null
  currency: Currency
  busy: boolean
  error: string
  onFound: (found: Found | null) => void
  onPoint: (index: number | null) => void
  onPick: (place: Place) => void
  onClose: () => void
}

/** Turns a budget, a number of nights and a starting city into places on the globe. */
export function Finder({ found, currency, busy, error, onFound, onPoint, onPick, onClose }: Props) {
  const [from, setFrom] = useState<PlaceRef | null>(found?.wish.from ?? null)
  const [nights, setNights] = useState(found?.wish.nights ?? 3)
  const [people, setPeople] = useState(found?.wish.people ?? 1)
  const [topic, setTopic] = useState<Topic | null>(found?.wish.topic ?? null)
  const [amount, setAmount] = useState(found ? formatMoney(found.wish.budget, currency.code).replace(/^[^\d]+/, '') : '')
  const [problem, setProblem] = useState('')
  const [looking, setLooking] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const task = useRef<AbortController | null>(null)
  const photos = usePhotos(found?.reach.places.flatMap((p) => p.ids) ?? [])
  const symbol = formatMoney(0, currency.code).replace(/[\d\s]/g, '')

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    return () => task.current?.abort()
  }, [])

  async function look(wish: Omit<Wish, 'from' | 'budget'>) {
    const budget = readAmount(amount)
    if (!from) return setProblem('Choose the city you start from.')
    if (!budget) return setProblem('Say how much you can spend.')
    task.current?.abort()
    const mine = (task.current = new AbortController())
    setProblem('')
    setLooking(true)
    try {
      const reach = await findPlaces({ from, nights: wish.nights, people: wish.people, usd: budget / currency.rate, topic: wish.topic }, mine.signal)
      onFound({ wish: { ...wish, from, budget }, reach })
      if (!reach.places.length) setProblem('Nothing fits that budget. Try more money, fewer people or a night less.')
    } catch (reason) {
      if (!mine.signal.aborted) setProblem(reason instanceof Error ? reason.message : 'Something went wrong. Try again.')
    } finally {
      if (task.current === mine) setLooking(false)
    }
  }

  /** Once there are results, every change updates them. */
  function refine(change: Partial<Omit<Wish, 'from' | 'budget'>>) {
    if (found) void look({ nights, people, topic, ...change })
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void look({ nights, people, topic })
  }

  return (
    <section className="panel trip finder" aria-label="Where can I go?">
      <div className="scroll">
        <button className="quiet back" onClick={onClose}><ArrowLeft size={16} strokeWidth={1.75} aria-hidden />Describe a trip</button>
        <h1 ref={heading} tabIndex={-1} className="title">Where can I go?</h1>
        <form onSubmit={submit} className="wish">
          {from
            ? <p className="from"><span>From</span><button type="button" onClick={() => setFrom(null)} aria-label={`From ${from.city}. Change`}>{from.city}</button></p>
            : <PlaceSearch label="Starting from" onPick={setFrom} />}
          <label className="amount wide">
            <i aria-hidden="true">{symbol}</i>
            <input aria-label="Budget for everyone" placeholder="Budget for everyone" inputMode="decimal" autoComplete="off" maxLength={20} value={amount} onChange={(event) => setAmount(event.target.value)} />
          </label>
          <div className="facts">
            <Stepper value={nights} unit="night" label="Nights" max={21} onChange={(next) => { setNights(next); refine({ nights: next }) }} />
            <Stepper value={people} unit="person" label="People" max={MAX_PEOPLE} onChange={(next) => { setPeople(next); refine({ people: next }) }} />
          </div>
          <fieldset className="chips">
            <legend className="hidden">What you like</legend>
            {[null, ...TOPICS].map((t) => (
              <label key={t ?? 'any'}><input type="radio" name="topic" checked={topic === t} onChange={() => { setTopic(t); refine({ topic: t }) }} /><span>{t ? TOPIC_NAMES[t] : 'Anything'}</span></label>
            ))}
          </fieldset>
          <button className="primary" aria-disabled={looking || busy}>{looking ? 'Looking' : busy ? 'Planning' : 'Show me'}</button>
        </form>
        <p className="status" role="status">{problem || error || (found?.reach.places.length ? `${plural(found.reach.places.length, 'place')} you can afford` : '')}</p>
        <ol className="finds" data-busy={looking}>
          {found?.reach.places.map((place, i) => (
            <li key={`${place.city}|${place.country}`} onPointerEnter={() => onPoint(i)} onPointerLeave={() => onPoint(null)}>
              <button disabled={busy} onClick={() => onPick(place)} onFocus={() => onPoint(i)} onBlur={() => onPoint(null)}>
                <Photo src={place.ids.map((id) => photos[id]).find(Boolean)} />
                <span className="name">{place.city}</span>
                <Money usd={place.usd} currency={currency} />
                <small>{place.best.join(', ')}</small>
                <small>{place.ride && RIDE_NAMES[place.ride]} {duration(place.minutes)}{place.country !== found.wish.from.country && `, ${place.country}`}</small>
              </button>
            </li>
          ))}
        </ol>
        {!!found?.reach.places.length && <p className="note">Estimates for travel both ways, stays, food and getting around. Other countries may need a visa.</p>}
      </div>
    </section>
  )
}
