import type { Metadata } from 'next'
import ShareReceiver from './share-receiver'

export const metadata: Metadata = {
  title: 'Saving to The Bitz Box',
}

// Android's share sheet opens this page with ?title=&text=&url= (see
// app/manifest.ts share_target). Signed-out people are sent to /login by the
// proxy and come back here with the same query.
export default async function ShareToBitzPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? ''
  return <ShareReceiver url={first(params.url)} text={first(params.text)} title={first(params.title)} />
}
