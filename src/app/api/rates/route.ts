import { getRates } from '@/lib/server/rates'

export async function GET() {
  return Response.json({ rates: await getRates() }, { headers: { 'cache-control': 'public, max-age=3600' } })
}
