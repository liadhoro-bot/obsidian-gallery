'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import Link from '@/app/components/navigation-feedback/navigation-link'
import { OgPlaque, WorkbenchShell } from '@/src/components/v3'
import { deleteItem, refreshLinkPreview, saveBitzOrder } from './actions'
import { linkFallbackTitle, providerLabels } from './link-preview'
import LinkCoverButton from './link-cover-button'
import {
  applyBitzOrder,
  bitzKey,
  defaultLinkFields,
  defaultPictureFields,
  type BitzItem,
  type BitzKind,
  type BitzNote,
  type BitzPaintList,
  type BitzPicture,
  type EntityLink,
} from './bitz-types'
import MediaViewer, { embedFor } from './media-viewer'
import { useCardDrag } from './use-card-drag'
import styles from './bitz-box.module.css'

const QuickSaveDialog = dynamic(() => import('../dashboard/quick-save-dialog'), { ssr: false })
const MoveItemSheet = dynamic(() => import('./move-item-sheet'), { ssr: false })
const EditBitSheet = dynamic(() => import('./edit-bit-sheet'), { ssr: false })
const EditDetailsSheet = dynamic(() => import('./edit-details-sheet'), { ssr: false })

// Sites behind a login answer with their own name ("Facebook") instead of the post's title.
function linkTitle(item: { title: string | null; url: string; provider: keyof typeof providerLabels }) {
  if (item.title && item.title.toLowerCase() !== (providerLabels[item.provider] ?? '').toLowerCase()) return item.title
  try {
    return linkFallbackTitle(item.url)
  } catch {
    return item.url
  }
}

type Filter = 'all' | 'video' | 'link' | 'picture' | 'note' | 'paints'

const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'video', label: 'Videos' },
  { value: 'link', label: 'Links' },
  { value: 'picture', label: 'Pictures' },
  { value: 'note', label: 'Notes' },
  { value: 'paints', label: 'Paint Lists' },
]

function matches(item: BitzItem, filter: Filter) {
  if (filter === 'all') return true
  if (filter === 'video') return item.kind === 'link' && item.linkKind === 'video'
  if (filter === 'link') return item.kind === 'link' && item.linkKind !== 'video'
  return item.kind === filter
}

function formatDate(value: string) {
  // Fixed locale + UTC so the server and the browser print the same date (no hydration mismatch).
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

const ICON_PATHS = {
  note: (
    <>
      <path d="M6.5 3.5h8L19 8v12.5H6.5z" />
      <path d="M14.5 3.5V8H19M9.5 12h6M9.5 15h6M9.5 18h4" />
    </>
  ),
  paints: (
    <>
      <path d="M12 3.5c-4.9 0-8.5 3.6-8.5 8.2 0 3.2 2.3 5.3 4.6 5.3 1.4 0 1.9-.9 2.9-.9 1.2 0 1.5 1.4 1.5 2.4 0 1.3.9 2 2.1 2 3.4 0 5.9-3.6 5.9-8.4 0-4.8-3.7-8.6-8.5-8.6Z" />
      <circle cx="8" cy="10.5" r="1.2" />
      <circle cx="11.5" cy="7.5" r="1.2" />
      <circle cx="15.5" cy="9" r="1.2" />
    </>
  ),
  link: (
    <>
      <path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1.2 1.2" />
      <path d="M13.5 10.5a4 4 0 0 0-5.7 0L5 13.3a4 4 0 0 0 5.7 5.7l1.2-1.2" />
    </>
  ),
  picture: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m4 17 5-4.5 3.5 3 3-2.5 4.5 4" />
    </>
  ),
}

function LineIcon({ name, size = 22 }: { name: keyof typeof ICON_PATHS; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name]}
    </svg>
  )
}

function ProviderIcon({ provider }: { provider: string }) {
  if (provider === 'facebook') {
    return (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="currentColor" />
        <path d="M13.2 20v-6h2l.3-2.4h-2.3v-1.5c0-.7.2-1.2 1.2-1.2h1.2V6.8a16 16 0 0 0-1.8-.1c-1.8 0-3 1.1-3 3.1v1.8h-2V14h2v6z" fill="#efe4cf" />
      </svg>
    )
  }
  if (provider === 'youtube') {
    return (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor" />
        <path d="M10 9v6l5-3z" fill="#efe4cf" />
      </svg>
    )
  }
  if (provider === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
        <circle cx="12" cy="12" r="4" />
      </svg>
    )
  }
  if (provider === 'tiktok') {
    return (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M13 4v11a3.5 3.5 0 1 1-3.5-3.5M13 4c.5 2.5 2.3 4 5 4" />
      </svg>
    )
  }
  return <LineIcon name="link" size={16} />
}

function PlayBadge() {
  return (
    <span className={styles.playBadge} aria-label="Video">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M9 6v12l9.5-6z" fill="currentColor" />
      </svg>
    </span>
  )
}

// Notes have no title field: the first line reads as the title, the rest as the body.
function splitNote(body: string) {
  const lines = body.split('\n').map((line) => line.trim())
  const firstIndex = lines.findIndex(Boolean)
  const first = firstIndex >= 0 ? lines[firstIndex] : ''
  const rest = lines.slice(firstIndex + 1).join('\n').trim()
  if (rest) return { title: first, text: rest }
  if (first.length <= 48) return { title: first || 'Note', text: '' }
  return { title: 'Note', text: first }
}

function thumbOf(item: BitzItem, cover?: string) {
  return item.kind === 'link' ? cover ?? item.thumbnailUrl : null
}

// Rough card heights (in card widths) so the two columns stay level.
function estimateHeight(item: BitzItem, cover?: string) {
  if (item.kind === 'link') {
    if (!thumbOf(item, cover)) return 0.55
    return (item.linkKind === 'video' ? 1.25 : 1) + 0.4
  }
  if (item.kind === 'picture') return 1 + (item.caption ? 0.4 : 0.22)
  if (item.kind === 'paints') return 0.56
  return splitNote(item.body).text ? 0.75 : 0.45
}

function Meta({ icon, label, date }: { icon?: ReactNode; label: string; date: string }) {
  return <MetaLine icon={icon} parts={[label, formatDate(date)]} />
}

function MetaLine({ icon, parts }: { icon?: ReactNode; parts: string[] }) {
  if (!parts.length && !icon) return null
  return (
    <span className={styles.meta}>
      {icon ? <span className={styles.metaIcon}>{icon}</span> : null}
      <span className={styles.metaText}>{parts.join(' · ')}</span>
    </span>
  )
}

// The details the owner chose for a link card (creator, source, date saved).
function LinkMeta({ item }: { item: EntityLink }) {
  const fields = item.displayFields ?? defaultLinkFields
  const parts: string[] = []
  if (fields.includes('creator') && item.authorName) parts.push(item.authorName)
  if (fields.includes('source')) parts.push(providerLabels[item.provider] ?? 'Web')
  if (fields.includes('date')) parts.push(formatDate(item.createdAt))
  return <MetaLine icon={fields.includes('source') ? <ProviderIcon provider={item.provider} /> : undefined} parts={parts} />
}

function PictureMeta({ item }: { item: BitzPicture }) {
  const fields = item.displayFields ?? defaultPictureFields
  return <MetaLine icon={<LineIcon name="picture" size={16} />} parts={fields.includes('date') ? ['Image', formatDate(item.createdAt)] : ['Image']} />
}

// Pictures, videos and links with a picture open in the in-app viewer.
function opensInViewer(item: BitzItem, cover?: string) {
  if (item.kind === 'picture') return true
  return item.kind === 'link' && Boolean(thumbOf(item, cover) || embedFor(item))
}

function CardContent({ item, cover, onEdit, onOpen }: { item: BitzItem; cover?: string; onEdit: () => void; onOpen: () => void }) {
  // Keeps the real address on the card (long-press, open in new tab) but shows it in the app.
  const openInApp = (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    onOpen()
  }
  if (item.kind === 'link') {
    const thumb = thumbOf(item, cover)
    const inViewer = opensInViewer(item, cover)
    if (!thumb) {
      return (
        <a href={item.url} target="_blank" rel="noopener noreferrer" className={styles.cardPlain} onClick={inViewer ? openInApp : undefined}>
          <span className={styles.cardHead}>
            <span className={styles.headIcon}>
              <LineIcon name="link" />
            </span>
            <strong className={styles.cardTitle}>{linkTitle(item)}</strong>
          </span>
          {item.note || item.authorName ? <span className={styles.cardText}>{item.note || item.authorName}</span> : null}
          <LinkMeta item={item} />
        </a>
      )
    }
    return (
      <a href={item.url} target="_blank" rel="noopener noreferrer" className={styles.cardMedia} onClick={openInApp}>
        <span className={styles.media} data-link-kind={item.linkKind}>
          {/* Whole picture, fitted, over a blurred copy of itself - tall reels aren't cropped. */}
          <span className={styles.mediaBackdrop} style={{ backgroundImage: `url("${thumb}")` }} aria-hidden="true" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.mediaFit} src={thumb} alt="" referrerPolicy="no-referrer" loading="lazy" />
          {item.linkKind === 'video' ? <PlayBadge /> : null}
        </span>
        <span className={styles.caption}>
          <strong className={styles.cardTitle}>{linkTitle(item)}</strong>
          <LinkMeta item={item} />
        </span>
      </a>
    )
  }

  if (item.kind === 'picture') {
    return (
      <a href={item.fullUrl} target="_blank" rel="noopener noreferrer" className={styles.cardMedia} onClick={openInApp}>
        <span className={styles.media} data-kind="picture">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.imageUrl} alt={item.caption ?? ''} loading="lazy" />
        </span>
        <span className={styles.caption}>
          {item.caption ? <strong className={styles.cardTitle}>{item.caption}</strong> : null}
          <PictureMeta item={item} />
        </span>
      </a>
    )
  }

  if (item.kind === 'note') {
    const note = splitNote(item.body)
    return (
      <button type="button" className={styles.cardPlain} data-editable="true" onClick={onEdit}>
        <span className={styles.cardHead}>
          <strong className={styles.cardTitle}>{note.title}</strong>
        </span>
        {note.text ? <span className={styles.cardText}>{note.text}</span> : null}
        <Meta label="Note" date={item.createdAt} />
      </button>
    )
  }

  return (
    <button type="button" className={styles.cardPlain} data-editable="true" onClick={onEdit}>
      <span className={styles.cardHead}>
        <strong className={styles.cardTitle}>{item.name}</strong>
      </span>
      <span className={styles.swatchRow} title={item.paints.map((paint) => paint.name ?? 'Paint').join(', ')}>
        {item.paints.slice(0, 5).map((paint) => (
          <span key={`${paint.source}-${paint.id}`} className={styles.swatch} style={{ background: paint.hex ?? 'var(--og-paper-200)' }} />
        ))}
        {item.paints.length > 5 ? <small>+{item.paints.length - 5}</small> : null}
      </span>
      <Meta label="Paint List" date={item.createdAt} />
    </button>
  )
}

type SharedArrival = { kind: 'link' | 'note' | 'failed'; again: boolean }

function sharedMessage(shared: SharedArrival | null) {
  if (!shared) return null
  if (shared.kind === 'failed') return 'Couldn’t save that share. Copy the link and tap + to save it.'
  const what = shared.kind === 'note' ? 'Note' : 'Link'
  return shared.again ? `${what} was already in The Bitz Box.` : `${what} saved to The Bitz Box.`
}

export default function BitzBoxView({
  items,
  shared = null,
}: {
  items: BitzItem[]
  // Set when the box was opened from another app's share sheet (Android).
  shared?: SharedArrival | null
}) {
  const router = useRouter()
  const [filter, setFilter] = useState<Filter>('all')
  const [gone, setGone] = useState<Set<string>>(() => new Set())
  const [quickSaveOpen, setQuickSaveOpen] = useState(false)
  const [filing, setFiling] = useState<BitzItem | null>(null)
  const [toast, setToast] = useState<string | null>(() => sharedMessage(shared))
  const [covers, setCovers] = useState<Record<string, string>>({})
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [editing, setEditing] = useState<BitzNote | BitzPaintList | null>(null)
  const [editingDetails, setEditingDetails] = useState<EntityLink | BitzPicture | null>(null)
  const [viewing, setViewing] = useState<EntityLink | BitzPicture | null>(null)
  const [toastLink, setToastLink] = useState<string | null>(null)

  // After a share, drop ?shared from the address so a reload doesn't say it again.
  useEffect(() => {
    if (!shared) return
    window.history.replaceState(window.history.state, '', '/bitz-box' + (window.location.search.includes('preview=1') ? '?preview=1' : ''))
    const timer = window.setTimeout(() => setToast(null), 3600)
    return () => window.clearTimeout(timer)
  }, [shared])
  const refreshed = useRef<Set<string>>(new Set())
  // The order after a drag, kept here so it holds while the page refreshes.
  const [order, setOrder] = useState<string[] | null>(null)

  // Facebook/Instagram links saved before the embed readers existed have no picture yet;
  // fetch it once in the background and show it when it arrives.
  useEffect(() => {
    const stale = items.filter(
      (item) => item.kind === 'link' && (item.provider === 'facebook' || item.provider === 'instagram') && !item.thumbnailUrl && !refreshed.current.has(item.id)
    )
    if (!stale.length) return
    for (const item of stale) refreshed.current.add(item.id)
    void Promise.all(stale.slice(0, 6).map((item) => refreshLinkPreview(item.id).catch(() => null))).then((results) => {
      if (results.some((result) => result?.ok && result.updated)) router.refresh()
    })
  }, [items, router])

  // Close the card menu on any outside tap.
  useEffect(() => {
    if (!menuFor) return
    const close = (event: PointerEvent) => {
      if (!(event.target as Element | null)?.closest?.('[data-card-menu]')) setMenuFor(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menuFor])
  const [, startRemoving] = useTransition()

  const remaining = useMemo(() => {
    const left = items.filter((item) => !gone.has(bitzKey(item)))
    return order ? applyBitzOrder(left, order) : left
  }, [gone, items, order])
  const visible = useMemo(() => remaining.filter((item) => matches(item, filter)), [filter, remaining])
  const counts = useMemo(() => {
    const map = new Map<Filter, number>()
    for (const option of filters) map.set(option.value, remaining.filter((item) => matches(item, option.value)).length)
    return map
  }, [remaining])

  // Two columns of different-height cards, in the saved order, each card going to the
  // shorter column (keeps the reading order roughly left-right, top-down).
  const columns = useMemo(() => {
    const result: [BitzItem[], BitzItem[]] = [[], []]
    const heights = [0, 0]
    for (const item of visible) {
      const target = heights[1] < heights[0] - 0.05 ? 1 : 0
      result[target].push(item)
      heights[target] += estimateHeight(item, covers[item.id]) + 0.06
    }
    return result
  }, [covers, visible])

  const visibleKeys = useMemo(() => visible.map(bitzKey), [visible])

  // A filtered drag moves only the cards on screen; the hidden ones keep their places.
  function mergeOrder(next: string[]) {
    const shown = new Set(next)
    const queue = [...next]
    return remaining.map(bitzKey).map((key) => (shown.has(key) ? queue.shift()! : key))
  }

  const { dragKey, cardProps } = useCardDrag({
    keys: visibleKeys,
    onStart: () => setMenuFor(null),
    onReorder: (next) => setOrder(mergeOrder(next)),
    onDrop: (next) => {
      const full = mergeOrder(next)
      setOrder(full)
      void saveBitzOrder(full).then((result) => {
        if (!result.ok) {
          setToastLink(null)
          setToast('Couldn’t save the new order.')
          window.setTimeout(() => setToast(null), 3200)
        }
      })
    },
  })

  function hide(item: { kind: BitzKind; id: string }, hidden: boolean) {
    setGone((current) => {
      const next = new Set(current)
      if (hidden) next.add(`${item.kind}:${item.id}`)
      else next.delete(`${item.kind}:${item.id}`)
      return next
    })
  }

  function remove(item: BitzItem) {
    setMenuFor(null)
    if (!window.confirm('Delete this from The Bitz Box? This can’t be undone.')) return
    hide(item, true)
    startRemoving(async () => {
      const result = await deleteItem(item.kind, item.id)
      if (!result.ok) {
        hide(item, false)
        window.alert(result.error)
      }
    })
  }

  function renderCard(item: BitzItem) {
    const key = `${item.kind}:${item.id}`
    const needsCover = item.kind === 'link' && !item.thumbnailUrl && !covers[item.id]
    const media = item.kind === 'picture' || Boolean(thumbOf(item, covers[item.id]))
    return (
      <li key={key} {...cardProps(key)} className={styles.item} data-kind={item.kind} data-media={media} data-dragging={dragKey === key || undefined}>
        <CardContent
          item={item}
          cover={covers[item.id]}
          onEdit={() => {
            if (item.kind === 'note' || item.kind === 'paints') setEditing(item)
          }}
          onOpen={() => {
            if (item.kind === 'link' || item.kind === 'picture') setViewing(item)
          }}
        />
        <span className={styles.menuWrap} data-card-menu>
          <button
            type="button"
            className={styles.menuButton}
            aria-label="More"
            aria-expanded={menuFor === key}
            onClick={() => setMenuFor((current) => (current === key ? null : key))}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <circle cx="6" cy="12" r="1.7" fill="currentColor" />
              <circle cx="12" cy="12" r="1.7" fill="currentColor" />
              <circle cx="18" cy="12" r="1.7" fill="currentColor" />
            </svg>
          </button>
          {menuFor === key ? (
            <span className={styles.menu} role="menu">
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => {
                  setMenuFor(null)
                  setFiling(item)
                }}
              >
                File it
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => {
                  setMenuFor(null)
                  if (item.kind === 'note' || item.kind === 'paints') setEditing(item)
                  else setEditingDetails(item)
                }}
              >
                Edit
              </button>
              {needsCover ? (
                <LinkCoverButton
                  linkId={item.id}
                  hasCover={false}
                  className={styles.menuItem}
                  onChanged={(url) => {
                    setMenuFor(null)
                    setCovers((current) => ({ ...current, [item.id]: url }))
                  }}
                  onError={(message) => window.alert(message)}
                />
              ) : null}
              <button type="button" role="menuitem" className={styles.menuItem} data-danger="true" onClick={() => remove(item)}>
                Delete
              </button>
            </span>
          ) : null}
        </span>
      </li>
    )
  }

  return (
    <WorkbenchShell contentClassName={styles.frame} maxWidth="var(--og-workbench-compact-max-width)">
      <header className={styles.header}>
        <Link href="/projects" className={styles.backLink} aria-label="Back to Projects">
          ‹
        </Link>
        <h1 className={styles.title}>The Bitz Box</h1>
        <button type="button" className={styles.addButton} onClick={() => setQuickSaveOpen(true)} aria-label="Quick Save">
          +
        </button>
      </header>
      <p className={styles.lede}>Everything you Quick Saved. File each piece to a unit, project or guide when you know where it goes. Hold a card to move it around.</p>

      <div className={styles.filters} role="tablist" aria-label="Filter">
        {filters
          .filter((option) => option.value === 'all' || (counts.get(option.value) ?? 0) > 0)
          .map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={filter === option.value}
              data-active={filter === option.value}
              className={styles.filter}
              onClick={() => setFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
      </div>

      {toast ? (
        <p className={styles.toast} role="status">
          {toast}
          {toastLink ? (
            <>
              {' '}
              <Link href={toastLink} className={styles.toastLink}>
                Edit guide
              </Link>
            </>
          ) : null}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <section className={styles.empty}>
          <OgPlaque>{remaining.length ? 'Nothing of this kind' : 'All filed!'}</OgPlaque>
          <p>Tap + or Quick Save on the dashboard to capture a link, picture, note or paint list.</p>
        </section>
      ) : (
        <div className={styles.masonry}>
          {columns.map((column, index) => (
            <ul key={index} className={styles.column}>
              {column.map(renderCard)}
            </ul>
          ))}
        </div>
      )}

      {editing ? (
        <EditBitSheet
          key={editing.id}
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            setToast(editing.kind === 'note' ? 'Note saved.' : 'Paint list saved.')
            window.setTimeout(() => setToast(null), 3200)
            router.refresh()
          }}
        />
      ) : null}

      {editingDetails ? (
        <EditDetailsSheet
          key={editingDetails.id}
          item={editingDetails}
          onClose={() => setEditingDetails(null)}
          onSaved={() => {
            const kind = editingDetails.kind === 'picture' ? 'Picture' : editingDetails.linkKind === 'video' ? 'Video' : 'Link'
            setEditingDetails(null)
            setToastLink(null)
            setToast(kind + ' saved.')
            window.setTimeout(() => setToast(null), 3200)
            router.refresh()
          }}
        />
      ) : null}

      {viewing ? <MediaViewer item={viewing} cover={covers[viewing.id]} onClose={() => setViewing(null)} /> : null}

      {filing ? (
        <MoveItemSheet
          key={`${filing.kind}:${filing.id}`}
          open
          mode="file"
          kind={filing.kind}
          itemId={filing.id}
          bit={filing}
          onClose={() => setFiling(null)}
          onAddedToGuide={(result) => {
            hide(filing, true)
            const editorHref = `/guides/${result.guideId}?preview=1&edit=1`
            // A guide just started from this bit: carry on building it.
            if (result.isNew) {
              router.push(editorHref)
              return
            }
            setToast(
              result.guideCount > 1
                ? `Added to ${result.guideCount} guides as a ${result.cardName}.`
                : `Added to ${result.guideTitle} as a ${result.cardName}.`
            )
            setToastLink(editorHref)
            window.setTimeout(() => {
              setToast(null)
              setToastLink(null)
            }, 8000)
            router.refresh()
          }}
          onMoved={(targetName) => {
            hide(filing, true)
            setToastLink(null)
            setToast(`Filed to ${targetName}.`)
            window.setTimeout(() => setToast(null), 3200)
            router.refresh()
          }}
        />
      ) : null}

      {quickSaveOpen ? (
        <QuickSaveDialog
          open
          onClose={() => {
            setQuickSaveOpen(false)
            router.refresh()
          }}
        />
      ) : null}
    </WorkbenchShell>
  )
}
