'use client'

import type { Currency } from '@/components/bits'
import { ClimateChart, Forecast, useClimate } from '@/components/climate'
import { LiveCheck } from '@/components/live-check'
import { Notes, Part, Source, Waiting } from '@/components/notes'
import { useInfo, useWeather } from '@/components/use-info'
import { loadCountry, loadCountryTips, loadRates } from '@/lib/api'
import { dateSpan } from '@/lib/dates'
import type { Country } from '@/lib/guide'
import { formatMoney } from '@/lib/money'
import { PHRASES } from '@/lib/phrases'
import type { Plan } from '@/lib/plan'
import { clockGap, emergencyText, packing, plugText, railTasks, visaText, type Task } from '@/lib/ready'
import type { Trip } from '@/lib/trip'
import type { City } from '@/lib/types'

export const TRIP_TABS = { ready: 'Get ready', weather: 'Weather', pack: 'Pack', latest: 'Latest' } as const
export type TripTab = keyof typeof TRIP_TABS

type Props = { trip: Trip; plan: Plan; tab: TripTab; currency: Currency; live: boolean }

const today = () => new Date().toLocaleDateString('en-CA')
/** One city for each country on the trip, in order. */
const countriesOf = (plan: Plan) => [...new Map(plan.stops.map(({ city }) => [city.country, city])).values()]

export function TripGuide({ trip, plan, tab, currency, live }: Props) {
  const home = trip.origin?.country ?? null
  const cities = countriesOf(plan)
  if (tab === 'latest') return live ? <LiveCheck trip={trip} stops={plan.stops} /> : <p className="note part">The live check isn’t switched on.</p>
  if (tab === 'weather') return <Weathers plan={plan} />
  if (tab === 'pack') return <Pack trip={trip} plan={plan} home={home} />
  const rail = railTasks(plan, today())
  return (
    <>
      {rail.length > 0 && <Part title="Train tickets"><Notes items={rail} /></Part>}
      {cities.map((city) => <CountryFacts key={city.country} city={city} home={home} currency={currency} alone={cities.length === 1} />)}
    </>
  )
}

const useCountry = (country: string, home: string | null) => useInfo(`country ${country}|${home}`, (signal) => loadCountry(country, home, signal)).data

function CountryFacts({ city, home, currency, alone }: { city: City; home: string | null; currency: Currency; alone: boolean }) {
  const { country } = city
  const known = useCountry(country, home)
  const { data: rates } = useInfo('rates', () => loadRates())
  const { data: climate } = useClimate(city)
  const { data: tips, error } = useInfo(`tips ${country}`, (signal) => loadCountryTips(country, signal))
  if (!known) return <Waiting>Collecting the facts about {country}</Waiting>
  const { facts, visa } = known
  const abroad = country !== home
  const tasks: Task[] = []
  if (home && visa !== null) tasks.push(visaText(visa, home, country))
  const rate = rates && facts.currency !== currency.code && rates[facts.currency]
  // A whole number of their money is easier to picture than a fraction of it.
  if (rate) {
    const one = [1, 10, 100, 1000, 10_000, 100_000].find((n) => (n / rate) * currency.rate >= 1) ?? 1
    tasks.push({ title: 'Money', text: `${new Intl.NumberFormat('en', { style: 'currency', currency: facts.currency, currencyDisplay: 'code', maximumFractionDigits: 0 }).format(one).replace(/\s/, ' ')} is about ${formatMoney((one / rate) * currency.rate, currency.code)}.` })
  }
  const plug = abroad ? plugText(facts, known.home) : null
  if (plug) tasks.push(plug)
  if (climate?.zone && abroad) {
    const gap = clockGap(climate.zone, Intl.DateTimeFormat().resolvedOptions().timeZone, new Date())
    const [hours, minutes] = [Math.floor(Math.abs(gap) / 60), Math.abs(gap) % 60]
    tasks.push({ title: 'Clock', text: gap ? `${hours ? `${hours} h` : ''}${minutes ? ` ${minutes} min` : ''} ${gap > 0 ? 'ahead of' : 'behind'} your time now.`.trim() : 'The same time as yours.' })
  }
  if (abroad && facts.side && facts.side !== known.home?.side) tasks.push({ title: 'Roads', text: `Cars drive on the ${facts.side}. Look the other way before you cross.` })
  const help = emergencyText(facts.emergency)
  if (help) tasks.push({ title: 'Emergency', text: help })
  const language = facts.languages.find((l) => PHRASES[l])
  const [hello, thanks, howMuch] = (language && PHRASES[language]) || []
  return (
    <>
      <Part title={alone && !abroad ? 'Good to have' : country}><Notes items={tasks} /></Part>
      {tips ? <Part title={abroad ? `How things work in ${country}` : 'Worth remembering'}><Notes items={tips.tips} /><Source url={tips.url} /></Part> : !error && <Waiting>Reading the guide to {country}</Waiting>}
      {abroad && hello && (
        <Part title={`A little ${language!.replace('Standard ', '')}`}>
          <dl className="phrases"><div><dt>Hello</dt><dd>{hello}</dd></div><div><dt>Thank you</dt><dd>{thanks}</dd></div><div><dt>How much?</dt><dd>{howMuch}</dd></div></dl>
        </Part>
      )}
    </>
  )
}

function Weathers({ plan }: { plan: Plan }) {
  const list = useWeather(plan.stops)
  const seen = new Set<City>()
  return plan.stops.map(({ city, arrive, leave }, i) => {
    const again = seen.has(city)
    seen.add(city)
    const weather = list?.[i]
    return (
      <Part key={i} title={city.name}>
        {arrive && leave && <p className="note">{dateSpan(arrive, leave)}</p>}
        {weather && <Forecast weather={weather} />}
        {!again && <ClimateChart city={city} month={arrive ? Number(arrive.slice(5, 7)) - 1 : null} explain={i === 0} />}
      </Part>
    )
  })
}

function Pack({ trip, plan, home }: { trip: Trip; plan: Plan; home: string | null }) {
  const list = useWeather(plan.stops)?.filter((w) => w !== null)
  const countries = countriesOf(plan).map((city) => city.country)
  const known = useInfo(`countries ${countries.join()}|${home}`, (signal) => Promise.all(countries.map((c) => loadCountry(c, home, signal).catch(() => null)))).data?.filter((c): c is Country => c !== null) ?? []
  const weather = list?.length ? { high: Math.max(...list.map((w) => w.high)), low: Math.min(...list.map((w) => w.low)), wetDays: list.reduce((n, w) => n + w.wetDays, 0), days: list.reduce((n, w) => n + w.days, 0) } : null
  const kinds = new Set(plan.stops.flatMap((s) => s.days.flatMap((d) => d.sights.map((sight) => sight.kind))))
  return (
    <>
      {!trip.start && <p className="note part">Add dates to pack for the weather too.</p>}
      <Part title="For this trip"><Notes items={packing(weather, trip.likes, kinds, known, countries.some((c) => c !== home))} /></Part>
    </>
  )
}
