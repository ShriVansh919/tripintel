import 'server-only'
import { daysBetween } from '../dates.ts'
import type { SampleId } from '../samples.ts'
import type { Outline } from './compose.ts'

const OUTLINES: Record<SampleId, Outline & { month: string }> = {
  japan: {
    title: 'Japan in spring', month: '03-28', origin: { city: 'Delhi', country: 'India' }, people: 2, likes: ['temples', 'nature'],
    stops: [{ city: 'Tokyo', country: 'Japan', nights: 3 }, { city: 'Kyoto', country: 'Japan', nights: 3 }, { city: 'Hiroshima', country: 'Japan', nights: 1 }],
  },
  rajasthan: {
    title: 'Royal Rajasthan', month: '11-12', origin: { city: 'Delhi', country: 'India' }, people: 2, likes: ['history'],
    stops: [{ city: 'Jaipur', country: 'India', nights: 2 }, { city: 'Jodhpur', country: 'India', nights: 2 }, { city: 'Udaipur', country: 'India', nights: 2 }],
  },
  europe: {
    title: 'Istanbul to Lisbon', month: '05-10', origin: { city: 'Mumbai', country: 'India' }, people: 2, likes: ['history', 'museums'],
    stops: [{ city: 'Istanbul', country: 'Turkey', nights: 3 }, { city: 'Rome', country: 'Italy', nights: 3 }, { city: 'Barcelona', country: 'Spain', nights: 3 }, { city: 'Lisbon', country: 'Portugal', nights: 2 }],
  },
}

/** A sample trip starting on its next good date, at least two weeks away. */
export function sampleOutline(id: SampleId, today: string): Outline {
  const { month, ...outline } = OUTLINES[id]
  const year = Number(today.slice(0, 4))
  const start = [year, year + 1].map((y) => `${y}-${month}`).find((date) => daysBetween(today, date) >= 14)
  return { ...outline, start }
}
