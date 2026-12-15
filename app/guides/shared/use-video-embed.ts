'use client'

import { useEffect, useMemo, useState } from 'react'
import { instagramTallestRatio, parseVideoLink } from '@/lib/video-links'

type VideoMetadata = {
  title: string
  authorName: string
  authorAvatarUrl: string
  durationLabel: string
  // Set when the server had to follow a share link to find the video.
  url: string
  paneRatio: number | null
}

const metadataCache = new Map<string, VideoMetadata | null>()

const text = (value: unknown) => (typeof value === 'string' ? value : '')

// The player address plus title/creator for a Video card's link. YouTube keeps
// its own endpoint (it also reads the duration and channel picture).
export function useVideoEmbed(videoUrl: string | null | undefined) {
  const link = useMemo(() => parseVideoLink(videoUrl), [videoUrl])
  const metadataUrl = useMemo(() => {
    if (!link) return null
    if (link.provider === 'youtube') {
      return link.youtubeId ? `/api/youtube-oembed?videoId=${encodeURIComponent(link.youtubeId)}` : null
    }
    return `/api/video-preview?v=2&url=${encodeURIComponent(link.url)}`
  }, [link])
  const [loaded, setLoaded] = useState<{ metadataUrl: string; metadata: VideoMetadata | null } | null>(null)

  useEffect(() => {
    if (!metadataUrl || metadataCache.has(metadataUrl)) return
    const controller = new AbortController()

    fetch(metadataUrl, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const metadata =
          data && typeof data === 'object'
            ? {
                title: text(data.title),
                authorName: text(data.authorName),
                authorAvatarUrl: text(data.authorAvatarUrl),
                durationLabel: text(data.durationLabel),
                url: text(data.url),
                paneRatio: typeof data.paneRatio === 'number' ? data.paneRatio : null,
              }
            : null
        metadataCache.set(metadataUrl, metadata)
        setLoaded({ metadataUrl, metadata })
      })
      .catch(() => {
        if (controller.signal.aborted) return
        metadataCache.set(metadataUrl, null)
        setLoaded({ metadataUrl, metadata: null })
      })

    return () => controller.abort()
  }, [metadataUrl])

  const isLoading = Boolean(metadataUrl) && !metadataCache.has(metadataUrl!) && loaded?.metadataUrl !== metadataUrl
  const metadata = metadataUrl
    ? metadataCache.get(metadataUrl) ?? (loaded?.metadataUrl === metadataUrl ? loaded.metadata : null)
    : null
  const resolved = link && !link.embedUrl ? parseVideoLink(metadata?.url) : null

  return {
    link,
    embedUrl: link?.embedUrl ?? resolved?.embedUrl ?? null,
    isTall: resolved?.isTall ?? link?.isTall ?? false,
    // Set for Instagram, whose player has to be cropped down to the video.
    paneRatio: link?.provider === 'instagram' ? metadata?.paneRatio ?? instagramTallestRatio : null,
    metadata,
    isLoading,
  }
}
