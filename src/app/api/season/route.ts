import { z } from 'zod'
import { goodIn } from '@/lib/server/season'

const Input = z.object({ month: z.coerce.number().int().min(1).max(12), home: z.string().max(60).default('') })

/** Where to go this month. */
export async function GET(request: Request) {
  const input = Input.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!input.success) return Response.json({ error: 'Unknown month.' }, { status: 400 })
  try {
    return Response.json({ places: await goodIn(input.data.month, input.data.home) }, { headers: { 'cache-control': 'public, max-age=86400, s-maxage=604800' } })
  } catch (error) {
    console.error('Season places unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'Suggestions aren’t available right now.' }, { status: 503 })
  }
}
