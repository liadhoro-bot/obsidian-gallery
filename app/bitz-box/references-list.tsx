'use client'

import dynamic from 'next/dynamic'
import { useState, useTransition } from 'react'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import { addEntityLink, deleteItem, previewBitzLink } from './actions'
import { linkFallbackTitle, normalizeLinkUrl, providerLabels } from './link-preview'
import LinkCoverButton from './link-cover-button'
import type { BitzTarget, EntityLink } from './bitz-types'
import styles from './references-list.module.css'

const MoveItemSheet = dynamic(() => import('./move-item-sheet'), { ssr: false })

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

// Links and videos on a unit or project. Each can be opened, moved to another
// unit/project, or removed; new ones can be pasted straight in.
export default function ReferencesList({ target, links }: { target: BitzTarget; links: EntityLink[] }) {
  const router = useRouter()
  const [hidden, setHidden] = useState<Set<string>>(() => new Set())
  const [moving, setMoving] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [covers, setCovers] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startPending] = useTransition()

  const visible = links.filter((link) => !hidden.has(link.id))

  function hide(id: string, value: boolean) {
    setHidden((current) => {
      const next = new Set(current)
      if (value) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function add() {
    const url = normalizeLinkUrl(draft)
    if (!url) {
      setError('Paste a link that starts with https://')
      return
    }
    setError(null)
    startPending(async () => {
      const preview = await previewBitzLink(url).catch(() => null)
      const result = await addEntityLink(target, {
        url,
        title: preview?.title ?? null,
        authorName: preview?.authorName ?? null,
        thumbnailUrl: preview?.thumbnailUrl ?? null,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setDraft('')
      router.refresh()
    })
  }

  function remove(link: EntityLink) {
    hide(link.id, true)
    setConfirmId(null)
    startPending(async () => {
      const result = await deleteItem('link', link.id)
      if (!result.ok) {
        hide(link.id, false)
        setError(result.error)
      }
    })
  }

  return (
    <div className={styles.wrap}>
      {visible.length ? (
        <ul className={styles.list}>
          {visible.map((link) => (
            <li key={link.id} className={styles.row}>
              <a href={link.url} target="_blank" rel="noopener noreferrer" className={styles.open}>
                <span className={styles.thumb} aria-hidden="true">
                  {covers[link.id] ?? link.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={covers[link.id] ?? link.thumbnailUrl ?? ''} alt="" referrerPolicy="no-referrer" loading="lazy" />
                  ) : (
                    <span>{(providerLabels[link.provider] ?? 'Web').slice(0, 2)}</span>
                  )}
                  {link.linkKind === 'video' ? (
                    <span className={styles.play}>
                      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                        <path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor" />
                      </svg>
                    </span>
                  ) : null}
                </span>
                <span className={styles.text}>
                  <strong>
                    {link.title && link.title.toLowerCase() !== (providerLabels[link.provider] ?? '').toLowerCase()
                      ? link.title
                      : link.provider === 'web'
                        ? hostOf(link.url)
                        : linkFallbackTitle(link.url)}
                  </strong>
                  <small>
                    {[link.linkKind === 'video' ? 'Video' : null, providerLabels[link.provider] ?? 'Web', link.authorName]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
              </a>
              <span className={styles.actions}>
                {!link.thumbnailUrl && !covers[link.id] ? (
                  <LinkCoverButton
                    linkId={link.id}
                    hasCover={false}
                    className={styles.quiet}
                    onChanged={(url) => setCovers((current) => ({ ...current, [link.id]: url }))}
                    onError={setError}
                  />
                ) : null}
                <button type="button" className={styles.quiet} onClick={() => setMoving(link.id)} disabled={pending}>
                  Move
                </button>
                {confirmId === link.id ? (
                  <button type="button" className={styles.danger} onClick={() => remove(link)} disabled={pending}>
                    Remove?
                  </button>
                ) : (
                  <button type="button" className={styles.quiet} onClick={() => setConfirmId(link.id)} disabled={pending}>
                    Remove
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>Tutorials, posts and pages you want at hand. File them from The Bitz Box or paste one here.</p>
      )}

      <form
        className={styles.add}
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <input
          type="url"
          inputMode="url"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Paste a link…"
          aria-label="Add a link"
          disabled={pending}
        />
        <button type="submit" disabled={pending || !draft.trim()}>
          {pending ? 'Adding…' : 'Add'}
        </button>
      </form>
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}

      {moving ? (
        <MoveItemSheet
          open
          mode="move"
          kind="link"
          itemId={moving}
          current={target}
          onClose={() => setMoving(null)}
          onMoved={() => {
            hide(moving, true)
            router.refresh()
          }}
        />
      ) : null}
    </div>
  )
}
