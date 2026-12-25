import type { ReactNode } from 'react'
import type { Spot, Tip } from '@/lib/guide'
import type { Task } from '@/lib/ready'

/** One subject in the guide. */
export const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="part"><h3>{title}</h3>{children}</section>

export function Notes({ items }: { items: (Tip | Task)[] }) {
  return (
    <ul className="notes">
      {items.map((item) => (
        <li key={item.title + item.text}><b>{item.title}</b> {item.text}{'link' in item && item.link && <> <a href={item.link.url} target="_blank" rel="noreferrer">{item.link.text}</a></>}</li>
      ))}
    </ul>
  )
}

/** A price this short fits beside the name. Longer ones read better as a sentence. */
const SHORT = 24

/** Places from the guide. Picking one shows it on the map, with Google's rating. */
export function Spots({ items, picked, onPick }: { items: Spot[]; picked: string; onPick: (spot: Spot) => void }) {
  return (
    <ul className="spots">
      {items.map((spot) => (
        <li key={spot.name}>
          <button aria-pressed={spot.name === picked} onClick={() => onPick(spot)}>
            <span>{spot.name}</span>
            {spot.price && spot.price.length <= SHORT && <small className="fee">{spot.price}</small>}
            <small>{spot.text}{spot.price.length > SHORT && ` ${spot.price}`}</small>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function Finds({ items, picked, onPick }: { items: { text: string; label: string }[]; picked: string; onPick: (index: number) => void }) {
  return (
    <div className="chips tries">
      {items.map(({ text, label }, i) => <button key={text} aria-pressed={label === picked} onClick={() => onPick(i)}>{text}</button>)}
    </div>
  )
}

export const Waiting = ({ children }: { children: ReactNode }) => <p className="note pulse part" role="status">{children}</p>
export const Source = ({ url }: { url: string }) => <a className="out faint" href={url} target="_blank" rel="noreferrer">From Wikivoyage, CC BY-SA. Prices may have gone up.</a>
