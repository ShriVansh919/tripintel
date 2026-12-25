// Dates are plain "2027-03-12" strings, handled in UTC so they never shift by a day.
const DAY = 86_400_000
const parse = (date: string) => new Date(`${date}T00:00:00Z`)

export const addDays = (date: string, days: number) => new Date(parse(date).getTime() + days * DAY).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / DAY)

/** 0 for Monday to 6 for Sunday. */
export const weekdayOf = (date: string) => (parse(date).getUTCDay() + 6) % 7

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options })
  return (date: string) => formatter.format(parse(date)).replace(',', '')
}
export const shortDate = format({ day: 'numeric', month: 'short' })
export const dayDate = format({ weekday: 'short', day: 'numeric', month: 'short' })
export const weekday = format({ weekday: 'short' })

export function duration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} min`
  if (hours >= 10 || !rest) return `${Math.round(minutes / 60)} h`
  return `${hours} h ${rest} min`
}

/** Two dates as short as they can be: "12 to 14 Nov", or "30 Nov to 2 Dec". */
export const dateSpan = (from: string, to: string) => `${from.slice(0, 7) === to.slice(0, 7) && from !== to ? Number(from.slice(8)) : shortDate(from)} to ${shortDate(to)}`
