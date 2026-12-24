import { NextResponse, type NextRequest } from 'next/server'
import { createClient, getSessionUser } from '../../../../utils/supabase/server'

export const dynamic = 'force-dynamic'

const MAX_BYTES = 12 * 1024 * 1024

// Serves the picture of one of the signed-in user's own Bitz Box links from this
// origin, so the colour sampler can read its pixels. Sites like YouTube and
// Instagram don't allow pages to read their images directly. Takes a link id,
// never a URL, so it can only fetch pictures already saved on the user's links.
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 400 })

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) return new NextResponse(null, { status: 401 })

  const { data: link } = await supabase
    .from('entity_links')
    .select('thumbnail_url')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  const src = typeof link?.thumbnail_url === 'string' ? link.thumbnail_url : null
  if (!src?.startsWith('https://')) return new NextResponse(null, { status: 404 })

  const upstream = await fetch(src, { redirect: 'follow', signal: AbortSignal.timeout(10_000) }).catch(() => null)
  const type = upstream?.headers.get('content-type') ?? ''
  if (!upstream?.ok || !type.startsWith('image/')) return new NextResponse(null, { status: 502 })
  const body = await upstream.arrayBuffer()
  if (body.byteLength > MAX_BYTES) return new NextResponse(null, { status: 502 })

  return new NextResponse(body, {
    headers: { 'content-type': type, 'cache-control': 'private, max-age=3600' },
  })
}
