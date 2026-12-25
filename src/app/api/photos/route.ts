import { photosOf } from '@/lib/server/photos'

/** Photos for up to 50 sights at once. */
export async function GET(request: Request) {
  const ids = [...new Set((new URL(request.url).searchParams.get('ids') ?? '').split(','))]
  if (ids.length > 50 || !ids.every((id) => /^Q\d{1,12}$/.test(id))) return Response.json({ error: 'Unknown places.' }, { status: 400 })
  try {
    return Response.json({ photos: await photosOf(ids) }, { headers: { 'cache-control': 'public, max-age=86400, s-maxage=2592000' } })
  } catch (error) {
    console.error('Photos unavailable:', error instanceof Error ? error.message.slice(0, 120) : 'unknown')
    return Response.json({ error: 'Photos aren’t available right now.' }, { status: 503 })
  }
}
