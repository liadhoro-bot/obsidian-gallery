// What a Video card can play. Turns a pasted or saved link into the platform's
// official embed player. Shared by the card, its editor, the saves and the
// Bitz Box, and kept free of server-only imports so it can be unit tested.

export type VideoProvider = 'youtube' | 'instagram' | 'tiktok' | 'facebook' | 'vimeo'

export type VideoLink = {
  provider: VideoProvider
  // The link as stored: https, otherwise as the author gave it.
  url: string
  // Null when the address alone doesn't name the video: a share link
  // (vm.tiktok.com, /share/r/…) that the server has to follow first.
  embedUrl: string | null
  // Shorts, reels and TikToks get a tall frame.
  isTall: boolean
  youtubeId: string | null
}

export const videoProviderLabels: Record<VideoProvider, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  facebook: 'Facebook',
  vimeo: 'Vimeo',
}

export const videoProvidersText = 'YouTube, Instagram, TikTok, Facebook or Vimeo'

const onHost = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

export function parseVideoLink(value: string | null | undefined): VideoLink | null {
  const trimmed = value?.trim()
  if (!trimmed) return null

  let parsed: URL
  try {
    parsed = new URL(/^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
  parsed.protocol = 'https:'

  const host = parsed.hostname
  const path = parsed.pathname
  const link = (
    provider: VideoProvider,
    embedUrl: string | null,
    isTall = false,
    youtubeId: string | null = null
  ): VideoLink => ({ provider, url: parsed.toString(), embedUrl, isTall, youtubeId })

  if (host === 'youtu.be' || onHost(host, 'youtube.com')) {
    const id =
      host === 'youtu.be'
        ? path.split('/')[1]
        : parsed.searchParams.get('v') || path.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]
    const safeId = id && /^[\w-]+$/.test(id) ? id : null
    return link('youtube', safeId ? `https://www.youtube.com/embed/${safeId}` : null, path.startsWith('/shorts/'), safeId)
  }

  if (onHost(host, 'instagram.com')) {
    if (/^\/share\//.test(path)) return link('instagram', null, true)
    const code = path.match(/^\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]+)/)?.[1]
    return code ? link('instagram', `https://www.instagram.com/p/${code}/embed/`, true) : null
  }

  if (onHost(host, 'tiktok.com')) {
    const id = path.match(/\/(?:video|v1|v2|embed)\/(\d+)/)?.[1]
    if (id) return link('tiktok', `https://www.tiktok.com/player/v1/${id}?rel=0`, true)
    const isShareLink = /^(vm|vt)\./.test(host) ? path.length > 1 : path.startsWith('/t/')
    return isShareLink ? link('tiktok', null, true) : null
  }

  if (host === 'fb.watch' || onHost(host, 'facebook.com')) {
    if (host === 'fb.watch' ? path.length > 1 : /^\/share\/[rv]\//.test(path)) {
      return link('facebook', null, path.startsWith('/share/r/'))
    }
    const isReel = /^\/reel\/\d+/.test(path)
    const isVideo =
      isReel ||
      /\/videos\/(?:[^/]+\/)?\d+/.test(path) ||
      (/^\/(watch\/?|video\.php)$/.test(path) && Boolean(parsed.searchParams.get('v')))
    if (!isVideo) return null
    return link(
      'facebook',
      `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(parsed.toString())}&show_text=false`,
      isReel
    )
  }

  if (onHost(host, 'vimeo.com')) {
    const match = path.match(/^\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/)?(\d+)(?:\/([\da-f]+))?/)
    if (!match) return null
    // Unlisted videos carry a key, in the path or as ?h=.
    const key = match[2] || parsed.searchParams.get('h')
    return link('vimeo', `https://player.vimeo.com/video/${match[1]}${key ? `?h=${encodeURIComponent(key)}` : ''}`)
  }

  return null
}

// Instagram's player is a whole post: a 54px header, the video across the full
// width, then buttons and comments. Cards show only the video, so they need its
// height / width. Instagram's own pane stops at 4:5: a taller video plays there
// between black bars (cropped off too), while one it won't play on other sites
// shows a cover that fills the pane.
export const instagramTallestRatio = 1.25

export function instagramPaneRatio(embedHtml: string) {
  const size = embedHtml.match(/dimensions\\*":\{\\*"height\\*":(\d+),\\*"width\\*":(\d+)/)
  const ratio = size ? Number(size[1]) / Number(size[2]) : NaN
  if (!Number.isFinite(ratio) || ratio <= 0) return null
  return embedHtml.includes('WatchOnInstagram') ? Math.min(ratio, instagramTallestRatio) : ratio
}

// The first playable link inside a card's text ("Watch: https://…").
export function findVideoUrl(text: string | null | undefined) {
  for (const match of text?.match(/https?:\/\/\S+/gi) ?? []) {
    const link = parseVideoLink(match.replace(/[).,;]+$/, ''))
    if (link) return link.url
  }
  return null
}
