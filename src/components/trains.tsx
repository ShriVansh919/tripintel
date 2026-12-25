'use client'

import { useEffect, useState } from 'react'
import { plural } from '@/components/bits'
import { loadTrains, type Trains } from '@/lib/api'
import { duration, shortDate } from '@/lib/dates'
import { clock } from '@/lib/schedule'
import type { Train } from '@/lib/trip'
import type { City } from '@/lib/types'

const FEW = 5
export const later = (minutes: number) => (minutes >= 1440 ? ` +${Math.floor(minutes / 1440)}` : '')
export const titleOf = (train: Train) => [train.number, train.name].filter(Boolean).join(' ') || 'Train'
const same = (a: Train, b: Train | null) => !!b && a.number === b.number && a.leave === b.leave && a.name === b.name

/** Quick trains at a normal hour first. */
const awkward = (t: Train) => t.minutes + (t.leave < 330 ? 240 : 0) + (t.arrive % 1440 < 300 && t.arrive > 1440 ? 90 : 0)

type Props = { from: City; to: City; date: string | null; picked: Train | null; onPick: (train: Train) => void }

/** The trains that really run between two cities that day. */
export function TrainList({ from, to, date, picked, onPick: choose }: Props) {
  const [state, setState] = useState<Trains | string | null>(null)
  const [all, setAll] = useState(false)
  const [asked, setAsked] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    loadTrains(from, to, date, abort.signal).then(setState).catch((reason) => { if (!abort.signal.aborted) setState(reason instanceof Error ? reason.message : 'Train times aren’t available right now.') })
    return () => {
      abort.abort()
      setState(null)
    }
  }, [from, to, date, asked])

  if (state === null) return <p className="note trains-note" role="status">Finding real trains</p>
  if (typeof state === 'string') return <p className="note trains-note">{state} <button className="link" onClick={() => setAsked(asked + 1)}>Try again</button></p>
  if (!state.trains.length) return <p className="note trains-note">No direct train in the open timetables for this day.</p>

  // A train from a similar day stands in for the one on the day of the trip.
  const onPick = (train: Train) => choose(date ? { ...train, date } : train)
  const best = [...state.trains].sort((a, b) => awkward(a) - awkward(b)).slice(0, FEW)
  const shown = all ? state.trains : state.trains.filter((t) => best.includes(t) || same(t, picked))
  const backup = picked && (state.trains.find((t) => t.leave > picked.leave && !same(t, picked)) ?? state.trains.findLast((t) => t.leave < picked.leave))
  const inIndia = from.country === 'India' && to.country === 'India'
  return (
    <div className="trains">
      <p className="note trains-note">{date === state.date ? `Real trains on ${shortDate(date)}` : date ? `The timetable for ${shortDate(date)} isn’t out yet. These run on ${shortDate(state.date)}, the same weekday.` : `Real trains on a usual day, ${shortDate(state.date)}`}</p>
      <ul>
        {shown.map((train) => (
          <li key={`${train.number}${train.name}${train.leave}`}>
            <button aria-pressed={same(train, picked)} onClick={() => onPick(train)}>
              <span className="time">{clock(train.leave)} to {clock(train.arrive)}{later(train.arrive)}</span>
              <span className="time">{duration(train.minutes)}</span>
              <small>{titleOf(train)}</small>
              <small>{train.from} to {train.to}</small>
            </button>
          </li>
        ))}
      </ul>
      {state.trains.length > shown.length && <button className="quiet" onClick={() => setAll(true)}>Show all {plural(state.trains.length, 'train')}</button>}
      {picked && <p className="note plan-b">{backup
        ? <>If your ticket doesn’t confirm: {titleOf(backup)} at {clock(backup.leave)}. <button className="link" onClick={() => onPick(backup)}>Switch</button></>
        : 'This is the only direct train that day, so book early or keep the bus in mind.'}</p>}
      {inIndia && <a className="out" href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">Check seats and book on IRCTC</a>}
      <a className="out faint" href="https://transitous.org/sources/" target="_blank" rel="noreferrer">Times from Transitous</a>
    </div>
  )
}
