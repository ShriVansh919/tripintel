'use client'

import type { CSSProperties } from 'react'
import { LOOKS, LOOK_NAMES, saveLook, type LookName } from '@/lib/looks'

export function Looks({ current }: { current: LookName }) {
  return (
    <fieldset className="looks">
      <legend className="hidden">Colour</legend>
      {LOOK_NAMES.map((name) => (
        <label key={name} title={LOOKS[name].label} style={{ '--swatch': LOOKS[name].swatch } as CSSProperties}>
          <input type="radio" name="look" value={name} checked={name === current} onChange={() => saveLook(name)} />
          <span className="hidden">{LOOKS[name].label}</span>
        </label>
      ))}
    </fieldset>
  )
}
