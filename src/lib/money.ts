import type { Trip } from './trip.ts'

/** Units of each currency per US dollar. Used until today's rates arrive. */
export const FALLBACK_RATES: Rates = {
  USD: 1, INR: 89, EUR: 0.86, GBP: 0.75, JPY: 155, AUD: 1.52, CAD: 1.39, SGD: 1.3, CHF: 0.8, THB: 32.5, IDR: 16600, MYR: 4.15, NZD: 1.75, CNY: 7.1, KRW: 1450,
}
export type Rates = Record<string, number>
export const DEFAULT_CURRENCY = 'INR'

/** Estimates shouldn't look exact, so they are rounded to this many leading digits. */
export function roughly(amount: number, digits = 2) {
  if (amount <= 0) return 0
  const step = 10 ** (Math.floor(Math.log10(amount)) - digits + 1)
  return Math.round(amount / step) * step
}

const EURO = ['Austria', 'Belgium', 'Croatia', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Netherlands', 'Portugal', 'Slovakia', 'Slovenia', 'Spain']
const HOME_CURRENCY: Record<string, string> = {
  India: 'INR', 'United States': 'USD', 'United Kingdom': 'GBP', Japan: 'JPY', Australia: 'AUD', Canada: 'CAD', Singapore: 'SGD', Switzerland: 'CHF', Thailand: 'THB',
  Indonesia: 'IDR', Malaysia: 'MYR', 'New Zealand': 'NZD', China: 'CNY', 'South Korea': 'KRW', ...Object.fromEntries(EURO.map((country) => [country, 'EUR'])),
}

/** Prices are shown in the currency of the budget, or else of the country the trip starts from. */
export function currencyFor(trip: Pick<Trip, 'budget' | 'origin'>, rates: Rates) {
  const currency = trip.budget?.currency ?? HOME_CURRENCY[trip.origin?.country ?? '']
  return currency && rates[currency] ? currency : DEFAULT_CURRENCY
}

export function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-GB', {
    style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(amount)
}

const SCALE: Record<string, number> = { k: 1e3, l: 1e5, lac: 1e5, lakh: 1e5, lakhs: 1e5, m: 1e6, cr: 1e7, crore: 1e7 }

/** Reads an amount someone typed, like "1,50,000", "1.5 lakh" or "2k". */
export function readAmount(text: string) {
  const [, digits, unit = ''] = text.toLowerCase().match(/([\d.,]*\d)\s*([a-z]*)/) ?? []
  const amount = Math.round(Number((digits ?? '').replaceAll(',', '')) * (SCALE[unit] ?? 1))
  return amount > 0 && amount < 1e12 ? amount : null
}
