// Turns a pasted link into a title + thumbnail for Quick Save and the Bitz Box. YouTube and
// TikTok have public oEmbed endpoints; everything else falls back to the
// page's Open Graph tags. Instagram/Facebook usually hide those behind a
// login wall, so those links often save with just the provider and address.

import { instagramPaneRatio, parseVideoLink } from '../../lib/video-links'

export type LinkProvider =
  | 'youtube'
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'pinterest'
  | 'reddit'
  | 'web'

export type LinkPreview = {
  url: string
  provider: LinkProvider
  title: string | null
  authorName: string | null
  thumbnailUrl: string | null
  // Instagram only: height / width of the video inside its player.
  paneRatio?: number | null
}

const FETCH_TIMEOUT_MS = 5000
const MAX_HTML_BYTES = 600_000

export function normalizeLinkUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  // Share sheets often paste "Title https://…"; keep the first link.
  const match = trimmed.match(/https?:\/\/\S+/i)
  const candidate = match ? match[0] : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(trimmed) ? `https://${trimmed}` : null
  if (!candidate) return null
  try {
    const url = new URL(candidate)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (!/\.[a-z]{2,}$/i.test(url.hostname)) return null
    return url.toString()
  } catch {
    return null
  }
}

export function detectProvider(url: string): LinkProvider {
  const host = new URL(url).hostname.replace(/^www\.|^m\./, '')
  if (host === 'youtu.be' || host.endsWith('youtube.com')) return 'youtube'
  if (host.endsWith('instagram.com')) return 'instagram'
  if (host.endsWith('facebook.com') || host === 'fb.watch' || host === 'fb.com') return 'facebook'
  if (host.endsWith('tiktok.com')) return 'tiktok'
  if (host.endsWith('pinterest.com') || host === 'pin.it') return 'pinterest'
  if (host.endsWith('reddit.com') || host === 'redd.it') return 'reddit'
  return 'web'
}

export const providerLabels: Record<LinkProvider, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  pinterest: 'Pinterest',
  reddit: 'Reddit',
  web: 'Web',
}

function youtubeVideoId(url: URL) {
  if (url.hostname === 'youtu.be') return url.pathname.slice(1).split('/')[0] || null
  if (url.searchParams.get('v')) return url.searchParams.get('v')
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') return parts[1] ?? null
  return null
}

// Never fetch private or local addresses on the user's behalf.
function isFetchableHost(hostname: string) {
  const host = hostname.toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false
  if (host.includes(':') || host.startsWith('[')) return false
  return host.includes('.')
}

async function fetchWithTimeout(url: string, accept: string) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        accept,
        // Ask for English so titles don't arrive in the server's local language.
        'accept-language': 'en-US,en;q=0.9',
        'user-agent': 'Mozilla/5.0 (compatible; ObsidianGalleryLinkPreview/1.0)',
      },
      cache: 'no-store',
    })
  } finally {
    clearTimeout(timer)
  }
}

async function fetchOEmbed(endpoint: string) {
  try {
    const response = await fetchWithTimeout(endpoint, 'application/json')
    if (!response.ok) return null
    const json = (await response.json()) as { title?: string; author_name?: string; thumbnail_url?: string }
    return json
  } catch {
    return null
  }
}

function decodeEntities(value: string) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .trim()
}

function metaContent(html: string, keys: string[]) {
  for (const key of keys) {
    const patterns = [
      new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']+)["']`, 'i'),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${key}["']`, 'i'),
    ]
    for (const pattern of patterns) {
      const match = html.match(pattern)
      if (match?.[1]) return decodeEntities(match[1])
    }
  }
  return null
}

async function readLimitedText(response: Response) {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let html = ''
  let bytes = 0
  while (bytes < MAX_HTML_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    html += decoder.decode(value, { stream: true })
    if (/<\/head>/i.test(html)) break
  }
  void reader.cancel().catch(() => {})
  return html
}

async function fetchOpenGraph(url: string) {
  try {
    const response = await fetchWithTimeout(url, 'text/html,application/xhtml+xml')
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('html')) return null
    const html = await readLimitedText(response)
    const title = metaContent(html, ['og:title', 'twitter:title']) ?? (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ? decodeEntities(html.match(/<title[^>]*>([^<]+)<\/title>/i)![1]) : null)
    const image = metaContent(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src'])
    const author = metaContent(html, ['og:site_name', 'author'])
    let thumbnailUrl: string | null = null
    if (image) {
      try {
        const resolved = new URL(image, response.url || url)
        if (resolved.protocol === 'https:') thumbnailUrl = resolved.toString()
      } catch {
        thumbnailUrl = null
      }
    }
    const canonical = metaContent(html, ['og:url'])
    return { title, thumbnailUrl, authorName: author, finalUrl: canonical?.startsWith('https://') ? canonical : response.url || url }
  } catch {
    return null
  }
}

function stripHtml(html: string) {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
}

// Facebook's own public "embedded post" widget (plugins/post.php, video.php) is
// what other sites use to show a post without a login. It carries the photo,
// the author and the caption, so it stands in for the Open Graph tags that
// facebook.com only shows to logged-in visitors.
async function fetchFacebookEmbed(url: string, kind: 'video' | 'post' | 'link') {
  const plugin = kind === 'video' ? 'video' : 'post'
  try {
    const response = await fetchWithTimeout(
      `https://www.facebook.com/plugins/${plugin}.php?href=${encodeURIComponent(url)}&show_text=true&width=500`,
      'text/html'
    )
    if (!response.ok) return null
    const html = await response.text()
    const images = [...html.matchAll(/<img\b[^>]*>/gi)]
      .map((match) => match[0])
      // Skip the author's round avatar (role="img" with their name, 50x50).
      .filter((tag) => !/role="img"/.test(tag) && !/\bs\d{2}x\d{2}\b|_s\d{2}x\d{2}/.test(tag))
      .map((tag) => tag.match(/\ssrc="(https:\/\/[^"]+)"/)?.[1])
      .filter((src): src is string => Boolean(src && /(^https:\/\/[^/]*(fbcdn\.net|cdninstagram\.com))\//.test(src) && !src.includes('/rsrc.php/')))
      .map(decodeEntities)
    const author =
      html.match(/<img[^>]+aria-label="([^"]+)"[^>]+role="img"/)?.[1] ??
      html.match(/class="_2_79[^"]*">([^<]+)</)?.[1] ??
      null
    const messageHtml = html.match(/data-testid="post_message"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/)?.[1] ?? null
    const caption = messageHtml ? stripHtml(messageHtml).replace(/\n\s*\.\s*(?=\n)/g, '').trim() : null
    const firstLine = caption?.split('\n').find((line) => line.trim() && !line.trim().startsWith('#'))?.trim() ?? null
    return {
      thumbnailUrl: images[0] ?? null,
      authorName: author ? decodeEntities(author) : null,
      title: firstLine ? (firstLine.length > 90 ? `${firstLine.slice(0, 87).trimEnd()}…` : firstLine) : null,
      caption,
    }
  } catch {
    return null
  }
}

// Facebook's page title packs stats, caption and page name together:
// "371K views · 4.2K reactions | Learn how to paint… #40k | The Painting Coach".
export function cleanFacebookTitle(raw: string | null) {
  if (!raw) return { title: null, author: null }
  const text = raw.replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim()
  const parts = text.split(/\s+\|\s+/).map((part) => part.trim()).filter(Boolean)
  if (/^(facebook|log ?in|sign ?in)$/i.test(text)) return { title: null, author: null }
  if (parts.length > 1 && /^[\d.,]+\s*[KMB]?\b/i.test(parts[0])) parts.shift()
  const author = parts.length > 1 ? parts.pop() ?? null : null
  return { title: captionTitle(parts.join(' | ')), author }
}

function captionTitle(caption: string | null) {
  const firstLine = caption?.split('\n').find((line) => line.trim() && !line.trim().startsWith('#'))?.trim() ?? null
  if (!firstLine) return null
  return firstLine.length > 90 ? `${firstLine.slice(0, 87).trimEnd()}…` : firstLine
}

// Instagram's public embed page (/p/<code>/embed/captioned/) is what other
// sites load to show a post; it has the photo (or video poster), the username
// and the caption without a login.
async function fetchInstagramEmbed(url: string) {
  const code = new URL(url).pathname.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1]
  if (!code) return null
  try {
    const response = await fetchWithTimeout(`https://www.instagram.com/p/${code}/embed/captioned/`, 'text/html')
    if (!response.ok) return null
    const html = await response.text()
    const mediaTag =
      html.match(/<img\b[^>]*class="EmbeddedMediaImage"[^>]*>/i)?.[0] ??
      html.match(/<video\b[^>]*poster="[^"]+"[^>]*>/i)?.[0] ??
      null
    const src = mediaTag?.match(/\s(?:src|poster)="(https:\/\/[^"]+)"/)?.[1] ?? null
    const author = html.match(/class="UsernameText">([^<]+)</)?.[1] ?? null
    const captionHtml = html.match(/class="Caption">[\s\S]*?<\/a>([\s\S]*?)<div class="CaptionComments"/)?.[1] ?? null
    const caption = captionHtml ? stripHtml(captionHtml).trim() : null
    return {
      thumbnailUrl: src ? decodeEntities(src) : null,
      authorName: author ? decodeEntities(author) : null,
      title: captionTitle(caption),
      caption,
      paneRatio: instagramPaneRatio(html),
    }
  } catch {
    return null
  }
}

// Follows a share link (vm.tiktok.com, instagram.com/share/…) to the video it
// stands for. Anything else, or a link that won't resolve, comes back as is.
export async function resolveVideoUrl(url: string) {
  const link = parseVideoLink(url)
  if (!link || link.embedUrl || link.provider === 'youtube') return url
  const finalUrl = (await fetchOpenGraph(link.url))?.finalUrl
  if (!finalUrl || !parseVideoLink(finalUrl)?.embedUrl) return url
  // A shared reel names itself /videos/…; keep it a reel so it gets a tall frame.
  const reelId = link.provider === 'facebook' && link.isTall ? new URL(finalUrl).pathname.match(/\/videos\/(?:[^/]+\/)?(\d+)/)?.[1] : null
  return reelId ? `https://www.facebook.com/reel/${reelId}` : finalUrl
}

// Instagram's /p/ addresses cover photos and videos alike; the embed page says which.
export async function isInstagramVideo(url: string) {
  const embedUrl = parseVideoLink(url)?.embedUrl
  if (!embedUrl) return false
  if (/\/(reel|reels|tv)\//.test(new URL(url).pathname)) return true
  try {
    const response = await fetchWithTimeout(embedUrl, 'text/html')
    return response.ok && (await response.text()).includes('data-media-type="GraphVideo"')
  } catch {
    return false
  }
}

export async function getLinkPreview(rawUrl: string): Promise<LinkPreview | null> {
  const normalized = normalizeLinkUrl(rawUrl)
  if (!normalized) return null
  const url = new URL(normalized)
  const provider = detectProvider(normalized)
  const preview: LinkPreview = {
    url: normalized,
    provider,
    title: null,
    authorName: null,
    thumbnailUrl: null,
  }

  if (!isFetchableHost(url.hostname)) return preview

  if (provider === 'youtube') {
    const videoId = youtubeVideoId(url)
    if (videoId) preview.thumbnailUrl = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`
    const oembed = await fetchOEmbed(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(normalized)}`)
    if (oembed) {
      preview.title = oembed.title ?? null
      preview.authorName = oembed.author_name ?? null
      preview.thumbnailUrl = oembed.thumbnail_url ?? preview.thumbnailUrl
    }
    return preview
  }

  if (provider === 'tiktok') {
    const oembed = await fetchOEmbed(`https://www.tiktok.com/oembed?url=${encodeURIComponent(normalized)}`)
    if (oembed) {
      preview.title = oembed.title ?? null
      // TikTok often answers without the names; the link has the handle.
      preview.authorName = oembed.author_name ?? url.pathname.match(/^\/(@[\w.-]+)\//)?.[1] ?? null
      preview.thumbnailUrl = oembed.thumbnail_url ?? null
      return preview
    }
  }

  if (parseVideoLink(normalized)?.provider === 'vimeo') {
    const oembed = await fetchOEmbed(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(normalized)}`)
    if (oembed) {
      preview.title = oembed.title ?? null
      preview.authorName = oembed.author_name ?? null
      preview.thumbnailUrl = oembed.thumbnail_url ?? null
      return preview
    }
  }

  // The embed page gives the caption and username cleanly; Instagram's page
  // tags (when it shows them at all) read 'Warhammer on Instagram: "…"'.
  if (provider === 'instagram') {
    const embed = await fetchInstagramEmbed(normalized)
    preview.paneRatio = embed?.paneRatio ?? null
    if (embed?.thumbnailUrl) {
      preview.thumbnailUrl = embed.thumbnailUrl
      preview.authorName = embed.authorName
      preview.title = embed.title
      return preview
    }
  }

  const og = await fetchOpenGraph(normalized)

  // Facebook: the embed widget has the clean caption, page name and cover
  // frame. Share links (/share/r/…) are followed to the real post first.
  if (provider === 'facebook') {
    const target = og?.finalUrl && detectProvider(og.finalUrl) === 'facebook' ? og.finalUrl : normalized
    const embed = await fetchFacebookEmbed(target, detectLinkKind(target) === 'video' || detectLinkKind(normalized) === 'video' ? 'video' : 'post')
    if (embed?.thumbnailUrl) {
      preview.thumbnailUrl = embed.thumbnailUrl
      preview.authorName = embed.authorName
      preview.title = embed.title
      return preview
    }
    if (og) {
      const cleaned = cleanFacebookTitle(og.title)
      preview.title = cleaned.title
      preview.authorName = cleaned.author
      preview.thumbnailUrl = og.thumbnailUrl
    }
    return preview
  }

  if (og) {
    // Login walls answer with the site's name ("Facebook", "Log in"), not the post's.
    const genericTitle = !og.title || og.title.toLowerCase() === providerLabels[provider].toLowerCase() || /^(log ?in|sign ?in)\b/i.test(og.title)
    preview.title = genericTitle && provider !== 'web' ? null : og.title
    preview.thumbnailUrl = og.thumbnailUrl
    preview.authorName = og.authorName
  }

  if (provider === 'instagram' && !preview.thumbnailUrl) {
    const embed = await fetchInstagramEmbed(normalized)
    if (embed) {
      preview.thumbnailUrl = embed.thumbnailUrl
      preview.authorName = embed.authorName ?? (preview.authorName === 'Instagram' ? null : preview.authorName)
      preview.title = embed.title ?? preview.title
    }
  }
  return preview
}

// A readable name when the site gives no title: "Facebook photo", "Instagram reel"…
export function linkFallbackTitle(url: string) {
  const parsed = new URL(url)
  const provider = detectProvider(url)
  if (provider === 'web') return parsed.hostname.replace(/^www\./, '')
  const path = parsed.pathname.toLowerCase()
  const thing = /\/(reel|reels)\b/.test(path) ? 'reel'
    : /\/(watch|videos?|tv)\b/.test(path) || parsed.hostname === 'fb.watch' ? 'video'
    : /\/(photo|photos)\b/.test(path) ? 'photo'
    : /\/groups\//.test(path) ? 'group post'
    : 'post'
  return `${providerLabels[provider]} ${thing}`
}

// Videos get a play badge and can be watched from the unit; posts are social
// posts; everything else is a plain reference link.
export function detectLinkKind(url: string): 'video' | 'post' | 'link' {
  const parsed = new URL(url)
  const host = parsed.hostname.replace(/^www\.|^m\./, '')
  const path = parsed.pathname
  const provider = detectProvider(url)
  if (provider === 'youtube' || provider === 'tiktok') return 'video'
  if (provider === 'instagram') return /^\/(reel|reels|tv)\//.test(path) ? 'video' : 'post'
  if (provider === 'facebook') return host === 'fb.watch' || /\/(watch|videos|reel)\b|^\/share\/[rv]\//.test(path) ? 'video' : 'post'
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) return 'video'
  if (provider === 'reddit' || provider === 'pinterest') return 'post'
  return 'link'
}
