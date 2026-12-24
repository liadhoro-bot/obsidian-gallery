'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState, useTransition } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import EyedropperIcon from '@/components/color-sampler/EyedropperIcon'
import { useVideoEmbed } from '@/app/guides/shared/use-video-embed'
import { parseVideoLink } from '@/lib/video-links'
import { linkFallbackTitle, providerLabels } from './link-preview'
import type { BitzPicture, EntityLink } from './bitz-types'
import styles from './media-viewer.module.css'

const BitzColorSampler = dynamic(() => import('./bitz-color-sampler'), { ssr: false })

// The V3 Paints page, sorted by closeness to the picked colour.
function paintsMatchHref(hex: string) {
  const params = new URLSearchParams({ match: hex.toUpperCase() })
  if (new URLSearchParams(window.location.search).get('preview') === '1') params.set('preview', '1')
  return `/paints?${params.toString()}`
}

type Embed = { src: string; tall: boolean }

function autoplay(embedUrl: string) {
  const url = new URL(embedUrl)
  // YouTube's no-cookie player is the same video without the tracking.
  if (url.hostname === 'www.youtube.com') {
    url.hostname = 'www.youtube-nocookie.com'
    url.searchParams.set('playsinline', '1')
    url.searchParams.set('rel', '0')
  }
  if (!url.hostname.endsWith('instagram.com')) url.searchParams.set('autoplay', url.hostname.endsWith('facebook.com') ? 'true' : '1')
  return url.toString()
}

function pinterestEmbed(address: string): Embed | null {
  try {
    const url = new URL(address)
    const id = /(^|\.)pinterest\.[a-z.]+$/.test(url.hostname) ? url.pathname.match(/\/pin\/(\d+)/)?.[1] : null
    return id ? { src: `https://assets.pinterest.com/ext/embed.html?id=${id}`, tall: true } : null
  } catch {
    return null
  }
}

// The site's own player for a saved link, when the address alone names it.
// Share links (vm.tiktok.com, facebook.com/share/r/…) need the server to follow
// them first, which the viewer does with useVideoEmbed.
export function embedFor(link: Pick<EntityLink, 'url'>): Embed | null {
  const video = parseVideoLink(link.url)
  if (video?.embedUrl) return { src: autoplay(video.embedUrl), tall: video.isTall }
  return pinterestEmbed(link.url)
}

function titleOf(link: EntityLink) {
  if (link.title) return link.title
  try {
    return linkFallbackTitle(link.url)
  } catch {
    return link.url
  }
}

export default function MediaViewer({
  item,
  cover,
  onClose,
}: {
  item: EntityLink | BitzPicture
  cover?: string
  onClose: () => void
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [sampling, setSampling] = useState(false)
  const video = useVideoEmbed(item.kind === 'link' ? item.url : null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !sampling) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, sampling])

  const embed: Embed | null = video.embedUrl
    ? { src: autoplay(video.embedUrl), tall: video.isTall }
    : item.kind === 'link'
      ? pinterestEmbed(item.url)
      : null
  const image = item.kind === 'picture' ? item.fullUrl : cover ?? item.thumbnailUrl
  const title = item.kind === 'link' ? titleOf(item) : item.caption
  const site = item.kind === 'link' ? providerLabels[item.provider] ?? 'the site' : null
  // The sampler reads pixels, so link pictures from other sites come through our
  // own route; a playing video can't be read, so videos sample their picture.
  const sampleSrc =
    item.kind === 'picture' ? item.fullUrl : item.thumbnailUrl || cover ? `/api/bitz-box/cover?id=${item.id}` : null

  // The sheet replaces the viewer while it's open, which also stops a playing video.
  if (sampling && sampleSrc) {
    return (
      <BitzColorSampler
        src={sampleSrc}
        alt={title ?? undefined}
        onClose={() => setSampling(false)}
        onMatch={(hex) => {
          onClose()
          startTransition(() => router.push(paintsMatchHref(hex)))
        }}
      />
    )
  }

  return createPortal(
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label={title ?? 'Viewer'} onClick={onClose}>
      <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
      <div className={styles.stage} data-tall={embed?.tall || undefined} onClick={(event) => event.stopPropagation()}>
        {embed ? (
          <iframe
            className={styles.frame}
            src={embed.src}
            title={title ?? 'Video'}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.image} src={image} alt={title ?? ''} referrerPolicy="no-referrer" />
        ) : null}
      </div>
      <div className={styles.footer} onClick={(event) => event.stopPropagation()}>
        {title ? <p className={styles.title}>{title}</p> : null}
        {sampleSrc || item.kind === 'link' ? (
          <div className={styles.actions}>
            {sampleSrc ? (
              <button type="button" className={styles.open} onClick={() => setSampling(true)}>
                <EyedropperIcon />
                Match paint
              </button>
            ) : null}
            {item.kind === 'link' ? (
              <a className={styles.open} href={item.url} target="_blank" rel="noopener noreferrer">
                Open in {site} ↗
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  )
}
