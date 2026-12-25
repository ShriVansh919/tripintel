import 'server-only'

const HOUR = 3_600_000

/** Allows each visitor a number of requests an hour, so one person can't use up the free quota. */
export function limiter(limit: number) {
  const visits = new Map<string, { count: number; reset: number }>()
  return (request: Request) => {
    const visitor = (request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for'))?.split(',')[0] ?? 'local'
    const now = Date.now()
    if (visits.size > 5000) for (const [key, v] of visits) if (v.reset < now) visits.delete(key)
    const visit = visits.get(visitor)
    if (!visit || visit.reset < now) {
      visits.set(visitor, { count: 1, reset: now + HOUR })
      return true
    }
    return ++visit.count <= limit
  }
}
