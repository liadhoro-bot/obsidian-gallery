import { NextResponse } from 'next/server'
import { parseVideoLink } from '@/lib/video-links'
import { getLinkPreview, resolveVideoUrl } from '../../bitz-box/link-preview'

// Title and creator for a Video card that isn't on YouTube (see
// /api/youtube-oembed), and the real address behind a share link. Public,
// because shared guides are read signed out; it only looks up links the Video
// card can play, never an arbitrary address.
export async function GET(request: Request) {
  const link = parseVideoLink(new URL(request.url).searchParams.get('url'))
  if (!link) return NextResponse.json({ error: 'Not a supported video link.' }, { status: 400 })

  const url = await resolveVideoUrl(link.url)
  const preview = await getLinkPreview(url)
  const found = Boolean(preview?.title || preview?.authorName) && Boolean(parseVideoLink(url)?.embedUrl)

  return NextResponse.json(
    { url, title: preview?.title ?? null, authorName: preview?.authorName ?? null, paneRatio: preview?.paneRatio ?? null },
    {
      headers: {
        // A miss is often the platform rate-limiting us, so try again soon.
        'Cache-Control': found
          ? 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800'
          : 'public, max-age=300, s-maxage=300',
      },
    }
  )
}
