import { searchCities } from '@/lib/server/atlas'

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('q')?.slice(0, 60) ?? ''
  return Response.json({ places: searchCities(query) }, { headers: { 'cache-control': 'public, max-age=3600' } })
}
