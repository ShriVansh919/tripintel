'use client'

import { ClimateChart, Forecast, useClimate } from '@/components/climate'
import { Money, type Currency } from '@/components/bits'
import { LiveCheck } from '@/components/live-check'
import { Finds, Notes, Part, Source, Spots, Waiting } from '@/components/notes'
import { Photo } from '@/components/photo'
import { useGuide, useInfo, usePhotos, useWeather } from '@/components/use-info'
import { loadCountry } from '@/lib/api'
import type { Spot } from '@/lib/guide'
import { hotelLink } from '@/lib/links'
import { arrivalView, dayView, nearView, placeView, type MapView } from '@/lib/map-view'
import { nightCost, type Plan } from '@/lib/plan'
import { airText, emergencyText } from '@/lib/ready'
import type { Trip } from '@/lib/trip'

export const CITY_TABS = { see: 'See', eat: 'Eat', stay: 'Stay', around: 'Get around', tips: 'Tips' } as const
export type CityTab = keyof typeof CITY_TABS

type Props = { trip: Trip; plan: Plan; index: number; day: number; tab: CityTab; currency: Currency; live: boolean; picked: string; onShow: (view: MapView) => void }

/** Where a tab starts on the map, before anything in it is picked. */
export function cityView(plan: Plan, index: number, day: number, tab: CityTab): MapView {
  const stop = plan.stops[index]
  const { city } = stop
  const first = stop.days[day]?.sights[0] ?? stop.days.flatMap((d) => d.sights)[0]
  if (tab === 'see') return dayView(stop.days[day], city)
  if (tab === 'eat') return nearView('restaurants', first?.name ?? city.name, city)
  if (tab === 'stay') return { kind: 'search', query: `hotels in ${city.name}, ${city.country}`, label: `Hotels in ${city.name}` }
  if (tab === 'around') return arrivalView(stop, plan.legs.find((leg) => leg.to === city))
  return { kind: 'place', query: `${city.name}, ${city.country}`, zoom: 12, label: city.name }
}

export function CityGuide({ trip, plan, index, day, tab, currency, live, picked, onShow }: Props) {
  const stop = plan.stops[index]
  const { city, days, arrive, leave } = stop
  const { data: guide, error, whole } = useGuide(city)
  const sights = [...new Map([...days[day].sights, ...days.flatMap((d) => d.sights), ...[...city.sights].sort((a, b) => b.fame - a.fame)].map((s) => [s.id, s])).values()].slice(0, 24)
  const photos = usePhotos(sights.map((s) => s.id))
  const showSpot = (spot: Spot) => onShow(placeView(spot.name, city, spot.at))
  const spots = (kind: Spot['kind']) => guide?.spots.filter((s) => s.kind === kind) ?? []
  const pick = (views: MapView[]) => (i: number) => onShow(views[i])
  const wait = !whole && !error && <Waiting>Reading the guide to {city.name}</Waiting>
  const none = error && <p className="note part">{error}</p>
  const source = guide && <Source url={guide.url} />
  const silent = whole && !error && <p className="note part">The guide says nothing about this yet. The buttons above still work on the map.</p>

  if (tab === 'see') {
    const shown = sights.filter((s) => photos[s.id]).slice(0, 3)
    const known = days[day].sights.flatMap((s) => (guide?.sights[s.id]?.price || guide?.sights[s.id]?.hours ? [{ sight: s, facts: guide.sights[s.id] }] : []))
    return (
      <>
        <div className="mosaic" data-count={shown.length}>
          {(shown.length ? shown : sights.slice(0, 3)).map((s) => (
            <button key={s.id} onClick={() => onShow(placeView(s.name, city, s))}><Photo src={photos[s.id]} className="fill" /><span>{s.name}</span></button>
          ))}
        </div>
        {guide?.intro && <p className="lead">{guide.intro}</p>}
        {wait}{none}
        {known.length > 0 && (
          <Part title="Entry and hours">
            <ul className="notes">{known.map(({ sight, facts }) => <li key={sight.id}><b>{sight.name}</b> {[facts.price, facts.hours && `Open ${facts.hours.replace(/^open /i, '')}`].filter(Boolean).join(facts.price.endsWith('.') ? ' ' : '. ')}</li>)}</ul>
          </Part>
        )}
        {!!guide?.areas.length && <Part title="Parts of town"><Notes items={guide.areas} /></Part>}
        {spots('buy').length > 0 && <Part title="Shopping"><Spots items={spots('buy')} picked={picked} onPick={showSpot} /></Part>}
        {source}
      </>
    )
  }

  if (tab === 'eat') {
    const views = [...days[day].sights.slice(0, 3).map((s) => nearView('restaurants', s.name, city)), nearView('vegetarian restaurants', city.name, city), nearView('cafes', city.name, city), nearView('street food', city.name, city)]
    const names = [...days[day].sights.slice(0, 3).map((s) => `Near ${s.name}`), 'Vegetarian', 'Cafés', 'Street food']
    return (
      <>
        <Finds items={views.map((v, i) => ({ text: names[i], label: v.label }))} picked={picked} onPick={pick(views)} />
        {wait}{none}
        {!!guide?.dishes.length && <Part title="Try"><Notes items={guide.dishes} /></Part>}
        {spots('eat').length > 0 && <Part title="Where to eat"><Spots items={spots('eat')} picked={picked} onPick={showSpot} /></Part>}
        {!guide?.dishes.length && !spots('eat').length && silent}
        {spots('drink').length > 0 && <Part title="Drinks"><Spots items={spots('drink')} picked={picked} onPick={showSpot} /></Part>}
        {source}
      </>
    )
  }

  if (tab === 'stay') {
    const views = [nearView('hostels', city.name, city), nearView('guest houses', city.name, city), ...(city.rail === 'none' ? [] : [nearView('hotels', `${city.name} railway station`, city)])]
    return (
      <>
        <Finds items={views.map((v, i) => ({ text: ['Hostels', 'Guest houses', 'Near the station'][i], label: v.label }))} picked={picked} onPick={pick(views)} />
        <p className="lead">A night here costs about <Money usd={nightCost(city, 'simple', trip.people)} currency={currency} /> for something simple, <Money usd={nightCost(city, 'comfort', trip.people)} currency={currency} /> for comfort and <Money usd={nightCost(city, 'luxury', trip.people)} currency={currency} /> for luxury.</p>
        <a className="out" href={hotelLink({ city: city.name, country: city.country }, arrive, leave, trip.people)} target="_blank" rel="noreferrer">See live prices on Booking.com</a>
        {wait}{none}
        {!!guide?.areas.length && <Part title="Where to stay"><Notes items={guide.areas} /></Part>}
        {spots('sleep').length > 0 && <Part title="Places in the guide"><Spots items={spots('sleep')} picked={picked} onPick={showSpot} /></Part>}
        {source}
      </>
    )
  }

  if (tab === 'around') {
    const views = [arrivalView(stop, plan.legs.find((leg) => leg.to === city)), dayView(days[day], city), nearView('bus and metro stations', city.name, city), nearView('bike and scooter rental', city.name, city)]
    return (
      <>
        <Finds items={views.map((v, i) => ({ text: ['Getting into town', days.length > 1 ? `Day ${day + 1}` : 'Your day', 'Bus and metro', 'Rent a scooter'][i], label: v.label }))} picked={picked} onPick={pick(views)} />
        {wait}{none}
        {!!guide?.around.length && <Part title="In the city"><Notes items={guide.around} /></Part>}
        {!!guide?.arrive.length && <Part title="Getting there"><Notes items={guide.arrive} /></Part>}
        {!guide?.around.length && !guide?.arrive.length && silent}
        {source}
      </>
    )
  }

  const nearby = [nearView('ATMs', city.name, city), nearView('pharmacies', city.name, city), nearView('hospitals', city.name, city), nearView('police stations', city.name, city)]
  return (
    <>
      <Finds items={nearby.map((v, i) => ({ text: ['ATMs', 'Pharmacies', 'Hospitals', 'Police'][i], label: v.label }))} picked={picked} onPick={pick(nearby)} />
      <CityWeather plan={plan} index={index} />
      {wait}{none}
      {!!guide?.tips.length && <Part title="Good to know"><Notes items={guide.tips} /></Part>}
      <Help country={city.country} home={trip.origin?.country ?? null} />
      {live && <LiveCheck trip={trip} stops={[stop]} />}
      {source}
    </>
  )
}

function CityWeather({ plan, index }: { plan: Plan; index: number }) {
  const stop = plan.stops[index]
  const { data: climate } = useClimate(stop.city)
  const weather = useWeather([stop])?.[0]
  return (
    <Part title={stop.arrive ? 'Weather on your dates' : 'Weather through the year'}>
      {weather && <Forecast weather={weather} />}
      <ClimateChart city={stop.city} month={stop.arrive ? Number(stop.arrive.slice(5, 7)) - 1 : null} />
      {(weather || climate?.air) && <p className="note">{[weather && `The sun rises at ${weather.sun[0]} and sets at ${weather.sun[1]}.`, climate?.air && `The air today is ${airText(climate.air)} (${climate.air} on the US index).`].filter(Boolean).join(' ')}</p>}
    </Part>
  )
}

function Help({ country, home }: { country: string; home: string | null }) {
  const { data } = useInfo(`country ${country}|${home}`, (signal) => loadCountry(country, home, signal))
  const text = data && emergencyText(data.facts.emergency)
  return text ? <Part title="Emergencies"><p>{text}</p></Part> : null
}
