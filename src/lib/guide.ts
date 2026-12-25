import type { Point } from './types.ts'

/** What the browser gets to show about a city. */
export type Tip = { title: string; text: string }
export type Spot = { name: string; price: string; hours: string; text: string; kind: 'eat' | 'drink' | 'sleep' | 'buy'; tier: 'budget' | 'mid' | 'splurge' | null; at: Point | null }
export type SightFacts = { price: string; hours: string; text: string }
export type Guide = {
  intro: string
  dishes: Tip[]
  arrive: Tip[]
  around: Tip[]
  areas: Tip[]
  tips: Tip[]
  spots: Spot[]
  sights: Record<string, SightFacts>
  url: string
}
export type CountryTips = { tips: Tip[]; url: string }

/** `any` numbers work for everything, or for something the source doesn't name. */
export type Emergency = Partial<Record<'any' | 'police' | 'ambulance' | 'fire', string[]>>
export type Facts = { iso: string; currency: string; call: string; side: string; plugs: string; languages: string[]; emergency: Emergency }
/** Days you can stay without a visa, or what you need first. */
export type Visa = number | 'free' | 'arrival' | 'online' | 'eta' | 'visa' | 'no'
export type Country = { facts: Facts; home: Facts | null; visa: Visa | null }
