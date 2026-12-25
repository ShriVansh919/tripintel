'use client'

import { useEffect } from 'react'

/** Lets the browser install the app and open saved trips without a connection. */
export function Offline() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') navigator.serviceWorker?.register('/sw.js').catch(() => {})
  }, [])
  return null
}
