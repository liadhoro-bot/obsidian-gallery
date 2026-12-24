import { NextResponse, type NextRequest } from 'next/server'
import { saveSharedToBitz } from '../actions'

// Android's share sheet opens /bitz-box/share?title=&text=&url= (see the
// share_target in app/manifest.ts). Saving here on the server and answering
// with a redirect keeps it to one request: there is no page script that can
// stall while the app is still starting up. Signed-out people are sent to
// /login by the proxy and come back here with the same query.
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const back = new URL('/bitz-box', request.url)
  if (params.get('preview') === '1') back.searchParams.set('preview', '1')

  const result = await saveSharedToBitz({
    url: params.get('url'),
    text: params.get('text'),
    title: params.get('title'),
  }).catch(() => null)

  if (result?.ok) {
    back.searchParams.set('shared', result.kind)
    if (result.duplicate) back.searchParams.set('again', '1')
  } else {
    back.searchParams.set('shared', 'failed')
  }
  return NextResponse.redirect(back, 303)
}
