'use client'

import { ArrowUpRight, Maximize2, Minimize2, PersonStanding } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { embedUrl, openUrl, streetUrl, type MapView } from '@/lib/map-view'

const watchLine = (change: () => void) => {
  addEventListener('online', change)
  addEventListener('offline', change)
  return () => {
    removeEventListener('online', change)
    removeEventListener('offline', change)
  }
}

/** Google Maps, showing whatever the rest of the page is about. */
export function GoogleMap({ view, big, onBig }: { view: MapView; big: boolean; onBig: (big: boolean) => void }) {
  const online = useSyncExternalStore(watchLine, () => navigator.onLine, () => true)
  const [street, setStreet] = useState('')
  const spot = view.kind === 'place' ? view.at : undefined
  const flat = embedUrl(view)
  const inStreet = !!spot && street === flat
  const url = inStreet ? streetUrl(spot) : flat
  // The last map stays until the next one is ready, so it never flashes white.
  const [shown, setShown] = useState(url)
  return (
    <figure className="gmap" data-big={big}>
      <div className="frame" data-waiting={shown !== url}>
        {!online ? <p className="note">The map needs a connection. Everything else here still works.</p> : [...new Set([shown, url])].map((src) => (
          <iframe key={src} src={src} title={`Google Maps: ${view.label}`} allow="fullscreen; accelerometer; gyroscope" referrerPolicy="strict-origin-when-cross-origin" data-on={src === shown} onLoad={() => { if (src === url) setShown(url) }} />
        ))}
      </div>
      <figcaption>
        <span>{view.label}</span>
        {spot && <button className="icon" aria-pressed={inStreet} aria-label="Street View" title="Street View" onClick={() => setStreet(inStreet ? '' : flat)}><PersonStanding size={18} strokeWidth={1.75} aria-hidden /></button>}
        <button className="icon" aria-label={big ? 'Smaller map' : 'Bigger map'} title={big ? 'Smaller map' : 'Bigger map'} onClick={() => onBig(!big)}>{big ? <Minimize2 size={17} strokeWidth={1.75} aria-hidden /> : <Maximize2 size={17} strokeWidth={1.75} aria-hidden />}</button>
        <a className="icon" href={openUrl(view)} target="_blank" rel="noreferrer" aria-label="Open in Google Maps" title="Open in Google Maps"><ArrowUpRight size={19} strokeWidth={1.75} aria-hidden /></a>
      </figcaption>
    </figure>
  )
}
