import { addDays, daysBetween, shortDate } from './dates.ts'
import type { Country, Emergency, Facts, Visa } from './guide.ts'
import type { Plan } from './plan.ts'
import type { Topic } from './types.ts'

/** Something to do or bring, and why. */
export type Task = { title: string; text: string; link?: { text: string; url: string } }

/** Indian Railways sells tickets from this many days before the journey. */
const RAIL_OPENS = 60

export function visaText(visa: Visa, home: string, there: string): Task {
  const who = `With a passport from ${home}`
  if (typeof visa === 'number') return { title: 'No visa', text: `${who} you can stay in ${there} for up to ${visa} days.` }
  return {
    free: { title: 'No visa', text: `${who} you can enter ${there} freely.` },
    arrival: { title: 'Visa on arrival', text: `${who} you get a visa for ${there} when you land. Carry cash and a photo.` },
    online: { title: 'Visa online', text: `${who} you need an e-visa for ${there}. Apply on the government’s own site before you travel.` },
    eta: { title: 'Travel permit online', text: `${who} you need an electronic permit for ${there} before you travel.` },
    visa: { title: 'Visa needed', text: `${who} you need a visa for ${there}. Apply at the embassy or visa centre weeks ahead.` },
    no: { title: 'Entry refused', text: `${there} doesn’t currently admit people with a passport from ${home}.` },
  }[visa]
}

/** Train tickets in India go on sale on a fixed day, and the good ones are gone soon after. */
export function railTasks({ legs }: Pick<Plan, 'legs'>, today: string): Task[] {
  const indian = legs.filter((leg) => leg.ride.ride === 'train' && leg.from.country === 'India' && leg.to.country === 'India')
  if (!indian.length) return []
  const irctc = { text: 'Open IRCTC', url: 'https://www.irctc.co.in/nget/train-search' }
  const dated = indian.flatMap((leg) => (leg.date ? [{ leg, opens: addDays(leg.date, -RAIL_OPENS) }] : []))
  if (!dated.length) return [{ title: 'Trains', text: `Tickets go on sale ${RAIL_OPENS} days before each journey. Add dates to see the day.`, link: irctc }]
  const later = dated.filter(({ opens }) => opens > today)
  const tasks: Task[] = later.map(({ leg, opens }, i) => ({ title: `${leg.from.name} to ${leg.to.name}`, text: `On sale from ${shortDate(opens)} at 8:00.`, ...(i === later.length - 1 && { link: irctc }) }))
  const open = dated.filter(({ leg, opens }) => opens <= today && leg.date! >= today)
  if (open.length) tasks.unshift({ title: 'Book trains now', text: `${open.map(({ leg }) => `${leg.from.name} to ${leg.to.name}`).join(', ')} ${open.length > 1 ? 'are' : 'is'} already on sale. If a train is full, Tatkal tickets open the day before at 10:00 for AC and 11:00 for sleeper.`, link: irctc })
  return tasks
}

export function emergencyText(numbers: Emergency): string {
  if (numbers.any) return `Call ${numbers.any[0]} for any emergency.`
  const kinds = (['police', 'ambulance', 'fire'] as const).filter((kind) => numbers[kind])
  const said = new Map<string, string[]>()
  for (const kind of kinds) said.set(numbers[kind]![0], [...(said.get(numbers[kind]![0]) ?? []), kind])
  const text = [...said].map(([number, who]) => `${who.join(' and ')} ${number}`).join(', ')
  return text && `${text[0].toUpperCase()}${text.slice(1)}.`
}

const PINS: Record<string, string> = { A: 'two flat pins', B: 'two flat pins and a round one', C: 'two round pins', D: 'three large round pins', E: 'two round pins', F: 'two round pins', G: 'three flat pins', H: 'three pins', I: 'two slanted pins', J: 'three round pins', K: 'two round pins', L: 'three round pins in a line', N: 'three round pins', O: 'three round pins' }
/** Round-pin C plugs also fit E, F, K, J, L, N and O, and usually D. */
const FITS: Record<string, string> = { C: 'CDEFHJKLNO', D: 'D', E: 'EFK', F: 'EFK', A: 'AB', B: 'B', G: 'G', I: 'I' }

export function plugText(there: Facts, home: Facts | null): Task | null {
  if (!there.plugs) return null
  const kinds = [...new Set([...there.plugs].map((letter) => PINS[letter]))].slice(0, 2).join(' or ')
  if (!home?.plugs || home === there) return { title: `Plug type ${[...there.plugs].join(', ')}`, text: `Sockets take ${kinds}.` }
  const fits = [...home.plugs].filter((letter) => [...(FITS[letter] ?? letter)].some((socket) => there.plugs.includes(socket)))
  if (fits.length === home.plugs.length) return { title: 'No adapter', text: 'Your plugs fit the sockets there.' }
  return { title: fits.length ? 'Adapter for some plugs' : 'Bring an adapter', text: `Sockets are type ${[...there.plugs].join(', ')}, with ${kinds}.${fits.length ? ' Two-pin chargers from home usually fit.' : ''}` }
}

export type Conditions = { high: number; low: number; wetDays: number; days: number }
/** What to pack for the weather and the plans, most important first. */
export function packing(weather: Conditions | null, likes: Topic[], kinds: Set<string>, countries: Country[], abroad: boolean): Task[] {
  const items: Task[] = []
  if (weather) {
    const { high, low, wetDays, days } = weather
    if (low <= 3) items.push({ title: 'Warm coat, hat and gloves', text: `Nights drop to ${low}°.` })
    else if (low <= 10) items.push({ title: 'Jacket and a sweater', text: `Nights drop to ${low}°${high >= 20 ? `, though days reach ${high}°` : ''}.` })
    else if (low <= 17) items.push({ title: 'Light jacket', text: `Evenings cool to ${low}°.` })
    if (high >= 24) items.push({ title: 'Light cotton clothes', text: `Days reach ${high}°.` })
    if (high >= 28) items.push({ title: 'Hat, sunscreen and a water bottle', text: high >= 36 ? 'Stay indoors from noon to four.' : 'You’ll be outside for hours.' })
    if (wetDays && wetDays / days >= 0.2) items.push({ title: 'Rain jacket or umbrella', text: `Expect rain on about ${wetDays} of ${days} days.` })
  }
  if (likes.includes('temples') || ['Temple', 'Mosque', 'Shrine', 'Cathedral', 'Monastery', 'Stupa'].some((kind) => kinds.has(kind))) items.push({ title: 'Something to cover shoulders and knees', text: 'Temples, mosques and churches often ask for it. Wear shoes that slip off.' })
  if (kinds.has('Beach') || likes.includes('fun')) items.push({ title: 'Swimwear', text: 'There’s water on this trip.' })
  if (kinds.has('National park') || kinds.has('Mountain') || likes.includes('nature')) items.push({ title: 'Walking shoes and insect repellent', text: 'For the outdoor days.' })
  else items.push({ title: 'Comfortable shoes', text: 'Most days are spent on foot.' })
  for (const { facts, home } of countries) {
    const plug = plugText(facts, home)
    if (plug && home && home !== facts && !items.includes(plug) && /adapter/i.test(plug.title) && plug.title !== 'No adapter') items.push(plug)
  }
  items.push(abroad
    ? { title: 'Passport and copies', text: 'Many countries want it valid for six months after you arrive. Keep a photo of it on your phone.' }
    : { title: 'Photo ID', text: 'Trains, flights and hotels ask for the original.' })
  items.push({ title: 'Power bank', text: 'In your hand luggage, because planes don’t allow it in checked bags.' })
  return items
}

/** Air quality in words, on the US scale. */
export const airText = (index: number) => (index <= 50 ? 'good' : index <= 100 ? 'fair' : index <= 150 ? 'poor for sensitive people' : index <= 200 ? 'unhealthy' : index <= 300 ? 'very unhealthy' : 'hazardous')

/** How far a clock there is from a clock at home, in minutes. */
export function clockGap(there: string, home: string, at: Date): number {
  const wall = (zone: string) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
  }
  return Math.round((wall(there) - wall(home)) / 60_000)
}
export const daysUntil = (date: string, today: string) => daysBetween(today, date)
