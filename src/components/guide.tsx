'use client'

import { CITY_TABS, CityGuide, cityView, type CityTab } from '@/components/city-guide'
import type { Currency } from '@/components/bits'
import { GoogleMap } from '@/components/google-map'
import { TRIP_TABS, TripGuide, type TripTab } from '@/components/trip-guide'
import { legView, placeView, tripView, type MapView } from '@/lib/map-view'
import type { Plan } from '@/lib/plan'
import type { Trip } from '@/lib/trip'

export type Tabs = { trip: TripTab; city: CityTab }
/** What was touched last, which is what the map shows. */
export type Focus = { kind: 'tab' } | { kind: 'sight'; id: string } | { kind: 'leg'; index: number } | { kind: 'view'; view: MapView }

type Props = {
  trip: Trip
  plan: Plan
  /** The open city, or null for the whole trip. */
  index: number | null
  day: number
  tabs: Tabs
  focus: Focus
  currency: Currency
  live: boolean
  /** On phones the guide is behind a switch, and its map only loads when it is looked at. */
  visible: boolean
  big: boolean
  onBig: (big: boolean) => void
  onTab: (tabs: Tabs) => void
  onShow: (view: MapView) => void
}

function viewOf({ plan, index, day, tabs, focus }: Pick<Props, 'plan' | 'index' | 'day' | 'tabs' | 'focus'>): MapView {
  if (focus.kind === 'view') return focus.view
  if (focus.kind === 'leg' && plan.legs[focus.index]) return legView(plan.legs[focus.index])
  if (index === null) return tripView(plan)
  const { city, days } = plan.stops[index]
  const sight = focus.kind === 'sight' && days.flatMap((d) => d.sights).find((s) => s.id === focus.id)
  return sight ? placeView(sight.name, city, sight) : cityView(plan, index, day, tabs.city)
}

/** The side of the screen that answers questions: a live map, and what to know under it. */
export function Guide(props: Props) {
  const { trip, plan, index, day, tabs, currency, live, visible, big, onBig, onTab, onShow } = props
  const view = viewOf(props)
  const inCity = index !== null
  const names: Record<string, string> = inCity ? CITY_TABS : TRIP_TABS
  const tab = inCity ? tabs.city : tabs.trip
  return (
    <aside className="panel guide" aria-label={inCity ? `Guide to ${plan.stops[index].city.name}` : 'Trip guide'} data-visible={visible} data-big={big} inert={!visible}>
      {visible && <GoogleMap view={view} big={big} onBig={onBig} />}
      <div className="under" inert={big}>
        <fieldset className="tabs">
          <legend className="hidden">What to show</legend>
          {Object.entries(names).map(([key, name]) => (
            <label key={key}><input type="radio" name="guide" checked={key === tab} onChange={() => onTab(inCity ? { ...tabs, city: key as CityTab } : { ...tabs, trip: key as TripTab })} /><span>{name}</span></label>
          ))}
        </fieldset>
        <div className="scroll" key={`${index}/${tab}`}>
          {inCity
            ? <CityGuide trip={trip} plan={plan} index={index} day={day} tab={tabs.city} currency={currency} live={live} picked={view.label} onShow={onShow} />
            : <TripGuide trip={trip} plan={plan} tab={tabs.trip} currency={currency} live={live} />}
        </div>
      </div>
    </aside>
  )
}
