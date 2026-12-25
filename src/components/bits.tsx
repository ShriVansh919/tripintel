'use client'

import { Bus, CarFront, Minus, Plane, Plus, Ship, TrainFront, Trash2, type LucideIcon } from 'lucide-react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { formatMoney, roughly, type Rates } from '@/lib/money'
import type { Ride } from '@/lib/types'

export type Currency = { code: string; rate: number }
export const currencyOf = (code: string, rates: Rates): Currency => ({ code, rate: rates[code] ?? 1 })

export const RIDE_NAMES: Record<Ride, string> = { flight: 'Flight', train: 'Train', bus: 'Bus', car: 'Car', ferry: 'Ferry' }
const RIDE_ICONS: Record<Ride, LucideIcon> = { flight: Plane, train: TrainFront, bus: Bus, car: CarFront, ferry: Ship }

export function RideIcon({ ride }: { ride: Ride }) {
  const Icon = RIDE_ICONS[ride]
  return <Icon size={18} strokeWidth={1.75} aria-hidden />
}

export const plural = (count: number, word: string) => `${count} ${count === 1 ? word : word === 'person' ? 'people' : `${word}s`}`

/** An estimated price. When it changes, it counts to the new amount. */
export function Money({ usd, currency: { code, rate } }: { usd: number; currency: Currency }) {
  const node = useRef<HTMLSpanElement>(null)
  const shown = useRef<number | null>(null)
  const target = roughly(usd * rate)

  useLayoutEffect(() => {
    const from = shown.current
    shown.current = target
    if (from === null || from === target || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const text = node.current!
    const begin = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(Math.max(now - begin, 0) / 480, 1)
      const amount = from + (target - from) * (1 - (1 - t) ** 3)
      shown.current = amount
      text.textContent = formatMoney(roughly(amount, t < 1 ? 3 : 2), code)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    step(begin)
    return () => cancelAnimationFrame(frame)
  }, [target, code])

  return <span ref={node} className="money">{formatMoney(target, code)}</span>
}

type StepperProps = { value: number; unit: string; label: string; min?: number; max: number; onChange: (value: number) => void; onRemove?: () => void }

/** Minus, a count, plus. At the lowest value, minus can become remove. */
export function Stepper({ value, unit, label, min = 1, max, onChange, onRemove }: StepperProps) {
  const remove = value <= min && onRemove
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={remove ? 'Remove this stop' : `One ${unit} fewer`} disabled={value <= min && !onRemove} onClick={() => (remove ? remove() : onChange(value - 1))}>
        {remove ? <Trash2 size={15} strokeWidth={1.75} aria-hidden /> : <Minus size={15} strokeWidth={2} aria-hidden />}
      </button>
      <output>{plural(value, unit)}</output>
      <button type="button" aria-label={`One ${unit} more`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Plus size={15} strokeWidth={2} aria-hidden />
      </button>
    </div>
  )
}

/** Opens and closes smoothly. Closed content can't be reached with the keyboard. */
export function Reveal({ id, open, children }: { id?: string; open: boolean; children: ReactNode }) {
  return (
    <div id={id} className="reveal" data-open={open} inert={!open}>
      <div>{children}</div>
    </div>
  )
}
