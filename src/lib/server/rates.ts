import 'server-only'
import { z } from 'zod'
import { FALLBACK_RATES, type Rates } from '../money.ts'

const Reply = z.object({ rates: z.record(z.string(), z.number().positive()) })

/** Today's exchange rates from the European Central Bank, or typical ones if the service is down. */
export async function getRates(): Promise<Rates> {
  try {
    const response = await fetch('https://api.frankfurter.dev/v1/latest?base=USD', {
      next: { revalidate: 43_200 },
      signal: AbortSignal.timeout(4000),
    })
    if (!response.ok) throw new Error(`status ${response.status}`)
    return { ...FALLBACK_RATES, ...Reply.parse(await response.json()).rates, USD: 1 }
  } catch (error) {
    console.error('Exchange rates unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return FALLBACK_RATES
  }
}
