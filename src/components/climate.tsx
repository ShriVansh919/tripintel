'use client'

import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, Snowflake, Sun, type LucideIcon } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { plural } from '@/components/bits'
import { useInfo } from '@/components/use-info'
import { loadClimate, type Weather } from '@/lib/api'
import { weekday } from '@/lib/dates'
import type { City } from '@/lib/types'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const useClimate = (city: City) => useInfo(`climate ${city.lat.toFixed(1)},${city.lng.toFixed(1)}`, (signal) => loadClimate(city, signal))

/** A typical year: how warm the days and nights are, and under it how many days have rain. */
export function ClimateChart({ city, month, explain = true }: { city: City; month: number | null; explain?: boolean }) {
  const { data } = useClimate(city)
  const [pointed, setPointed] = useState<number | null>(null)
  if (!data) return <div className="climate waiting" />
  const { months } = data
  const top = Math.max(...months.map((m) => m.high))
  const bottom = Math.min(...months.map((m) => m.low))
  const place = (degrees: number) => ((degrees - bottom) / Math.max(1, top - bottom)) * 100
  const now = pointed ?? month ?? new Date().getMonth()
  const { high, low, wet } = months[now]
  return (
    <div className="climate" onPointerLeave={() => setPointed(null)}>
      <p aria-live="polite"><b>{MONTHS[now]}</b> {low}° to {high}°, {wet ? `${plural(wet, 'rainy day')}` : 'almost no rain'}</p>
      <div className="year" role="group" aria-label={`A typical year in ${city.name}`}>
        {months.map((m, i) => (
          <button
            key={i} data-on={i === now} data-trip={i === month} aria-label={`${MONTHS[i]}: ${m.low} to ${m.high} degrees, ${plural(m.wet, 'rainy day')}`}
            onPointerEnter={() => setPointed(i)} onFocus={() => setPointed(i)} onBlur={() => setPointed(null)} onClick={() => setPointed(i)}
          >
            <span className="warmth"><i style={{ bottom: `${place(m.low)}%`, top: `${100 - place(m.high)}%` }} /></span>
            <span className="rain"><i style={{ '--wet': m.wet / 30 } as CSSProperties} /></span>
            <span>{MONTHS[i][0]}</span>
          </button>
        ))}
      </div>
      {explain && <p className="note">Bars go from cool nights to warm days. Bigger dots mean more rain.</p>}
    </div>
  )
}

/** The names of the weather codes that forecasts use. */
const skyOf = (code: number): [LucideIcon, string] =>
  code <= 1 ? [Sun, 'Sunny'] : code === 2 ? [CloudSun, 'Some cloud'] : code === 3 ? [Cloud, 'Cloudy'] : code <= 48 ? [CloudFog, 'Fog'] : (code >= 71 && code <= 77) || code === 85 || code === 86 ? [Snowflake, 'Snow'] : code >= 95 ? [CloudLightning, 'Storms'] : [CloudRain, 'Rain']

/** The weather on the trip's dates: day by day when it is close enough to forecast. */
export function Forecast({ weather }: { weather: Weather }) {
  const { forecast, high, low, wetDays, days, list } = weather
  return (
    <>
      <p className="outlook"><strong>{high}°</strong> <span>by day, {low}° at night. {wetDays ? `Rain on ${wetDays} of ${plural(days, 'day')}` : 'No rain'}{forecast ? ' in the forecast.' : ' on these dates last year.'}</span></p>
      {list.length > 0 && (
        <ol className="forecast">
          {list.slice(0, 8).map((day) => {
            const [Icon, sky] = skyOf(day.code)
            return <li key={day.date}><small>{weekday(day.date)}</small><Icon size={20} strokeWidth={1.75} role="img" aria-label={sky} /><span>{day.high}°</span><small>{day.low}°</small>{day.chance >= 20 && <small className="chance">{day.chance}%</small>}</li>
          })}
        </ol>
      )}
    </>
  )
}
