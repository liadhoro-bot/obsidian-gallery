'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState, useTransition } from 'react'
import type { ClipboardEvent as ReactClipboardEvent } from 'react'
import { OgDialog, OgDialogAction } from '@/src/components/v3'
import PrefetchLink from '../components/prefetch-link'
import { downscaleImageFile } from '../../utils/images/downscale-image'
import { MAX_GALLERY_IMAGE_BYTES } from '../../utils/images/gallery-upload'
import type { PaintPickerPaint } from '../../components/paints/paint-picker-dialog'
import {
  previewBitzLink,
  saveBitzImage,
  saveBitzLink,
  saveBitzLinkWithCover,
  saveBitzNote,
  saveBitzPaints,
} from '../bitz-box/actions'
import { normalizeLinkUrl, providerLabels, detectProvider, linkFallbackTitle } from '../bitz-box/link-preview'
import type { LinkPreview } from '../bitz-box/link-preview'
import type { BitzPaint } from '../bitz-box/bitz-types'
import styles from './quick-save.module.css'

const PaintPickerDialog = dynamic(() => import('../../components/paints/paint-picker-dialog'), { ssr: false })

type Stage = 'capture' | 'note' | 'paints' | 'saved'

type StagedImage = { file: File; previewUrl: string; source: 'clipboard' | 'library' }

export function BookmarkIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6.5 3.75h11v16.5L12 16.2l-5.5 4.05V3.75Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  )
}

function LinkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
      <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  )
}

function ClipboardIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M9 4.5h6v2.5H9V4.5Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M15 5.5h2.25c.7 0 1.25.55 1.25 1.25v12.5c0 .7-.55 1.25-1.25 1.25H6.75c-.7 0-1.25-.55-1.25-1.25V6.75c0-.7.55-1.25 1.25-1.25H9" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  )
}

function PhotoIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="14" rx="1.6" stroke="currentColor" strokeWidth="1.7" />
      <path d="m4 17 4.6-4.8 3.4 3.4 2.4-2.4L20 18" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <circle cx="15.5" cy="9.5" r="1.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function NoteIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5.5 3.75h9.25l3.75 3.75v12.75h-13V3.75Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M8.5 11h7M8.5 14.25h7M8.5 17.5h4.5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  )
}

function DropperIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m13.5 6.5 4 4M15.2 4.8a2.4 2.4 0 0 1 3.4 3.4l-1.7 1.7-3.4-3.4 1.7-1.7Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M13.8 8.2 6 16v2.5h2.5l7.8-7.8" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" />
    </svg>
  )
}

function ClearIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    </svg>
  )
}

async function prepareImage(file: File) {
  if (file.size <= MAX_GALLERY_IMAGE_BYTES * 0.9 && file.type !== 'image/png') return file
  try {
    return await downscaleImageFile(file)
  } catch {
    return file
  }
}

export default function QuickSaveDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [stage, setStage] = useState<Stage>('capture')
  const [linkText, setLinkText] = useState('')
  // The link only becomes a preview once pasted, or on Enter/leaving the field, so typing isn't interrupted.
  const [committedText, setCommittedText] = useState('')
  const [preview, setPreview] = useState<LinkPreview | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [fromClipboard, setFromClipboard] = useState(false)
  const [image, setImage] = useState<StagedImage | null>(null)
  // A cover picture for links whose site hides its preview (Facebook, Instagram).
  const [cover, setCover] = useState<StagedImage | null>(null)
  // Tall pictures (reels, stories) get a portrait thumbnail slot.
  const [tallThumb, setTallThumb] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [paints, setPaints] = useState<BitzPaint[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, startSaving] = useTransition()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)
  const linkInputRef = useRef<HTMLInputElement>(null)

  const normalizedUrl = normalizeLinkUrl(committedText)

  function reset() {
    setStage('capture')
    setLinkText('')
    setCommittedText('')
    setPreview(null)
    setFromClipboard(false)
    setImage((current) => {
      if (current) URL.revokeObjectURL(current.previewUrl)
      return null
    })
    setCover((current) => {
      if (current) URL.revokeObjectURL(current.previewUrl)
      return null
    })
    setNoteText('')
    setPaints([])
    setHint(null)
    setError(null)
  }

  function close() {
    reset()
    onClose()
  }

  // Fetch a title + thumbnail once the field holds a real link.
  useEffect(() => {
    if (!normalizedUrl) {
      setPreview(null)
      setPreviewLoading(false)
      return
    }
    let cancelled = false
    setPreviewLoading(true)
    // Show the link right away; the title and thumbnail fill in when they arrive.
    setPreview((current) =>
      current?.url === normalizedUrl
        ? current
        : { url: normalizedUrl, provider: detectProvider(normalizedUrl), title: null, authorName: null, thumbnailUrl: null }
    )
    const timer = setTimeout(() => {
      previewBitzLink(normalizedUrl)
        .then((result) => {
          if (!cancelled && result) setPreview(result)
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setPreviewLoading(false)
        })
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [normalizedUrl])

  // If the browser already lets us read the clipboard, offer what's on it.
  useEffect(() => {
    if (!open || stage !== 'capture' || linkText || image) return
    let cancelled = false
    ;(async () => {
      try {
        const status = await navigator.permissions?.query({ name: 'clipboard-read' as PermissionName })
        if (status?.state !== 'granted') return
        const text = await navigator.clipboard.readText()
        if (!cancelled && normalizeLinkUrl(text) && /https?:\/\//i.test(text)) {
          setLinkText(text.trim())
          setCommittedText(text.trim())
          setFromClipboard(true)
        }
      } catch {
        // Not supported or not allowed: the Paste button still works.
      }
    })()
    return () => {
      cancelled = true
    }
    // Only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function stageImage(file: File, source: StagedImage['source']) {
    setError(null)
    setHint(null)
    const prepared = await prepareImage(file)
    if (prepared.size > MAX_GALLERY_IMAGE_BYTES) {
      setError('That picture is too large. Try one under 4MB.')
      return
    }
    setLinkText('')
    setCommittedText('')
    setPreview(null)
    setImage((current) => {
      if (current) URL.revokeObjectURL(current.previewUrl)
      return { file: prepared, previewUrl: URL.createObjectURL(prepared), source }
    })
  }

  async function stageCover(file: File, source: StagedImage['source']) {
    setError(null)
    setHint(null)
    const prepared = await prepareImage(file)
    if (prepared.size > MAX_GALLERY_IMAGE_BYTES) {
      setError('That picture is too large. Try one under 4MB.')
      return
    }
    setCover((current) => {
      if (current) URL.revokeObjectURL(current.previewUrl)
      return { file: prepared, previewUrl: URL.createObjectURL(prepared), source }
    })
  }

  async function pasteCover() {
    setError(null)
    setHint(null)
    try {
      const items = navigator.clipboard?.read ? await navigator.clipboard.read() : []
      for (const item of items) {
        const imageType = item.types.find((type) => type.startsWith('image/'))
        if (imageType) {
          const blob = await item.getType(imageType)
          await stageCover(new File([blob], `cover.${imageType.split('/')[1] ?? 'png'}`, { type: imageType }), 'clipboard')
          return
        }
      }
      setHint('No picture on your clipboard. Take a screenshot of the post, copy it, then tap Paste picture.')
    } catch {
      setHint('Couldn’t read the clipboard. Choose a photo instead.')
    }
  }

  async function pasteFromClipboard() {
    setError(null)
    setHint(null)
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read()
        for (const item of items) {
          const imageType = item.types.find((type) => type.startsWith('image/'))
          if (imageType) {
            const blob = await item.getType(imageType)
            const extension = imageType.split('/')[1] ?? 'png'
            await stageImage(new File([blob], `clipboard.${extension}`, { type: imageType }), 'clipboard')
            return
          }
        }
        for (const item of items) {
          if (item.types.includes('text/plain')) {
            const text = await (await item.getType('text/plain')).text()
            acceptPastedText(text)
            return
          }
        }
      } else if (navigator.clipboard?.readText) {
        acceptPastedText(await navigator.clipboard.readText())
        return
      }
      setHint('Your clipboard is empty.')
    } catch {
      linkInputRef.current?.focus()
      setHint('Press and hold the field, then choose Paste.')
    }
  }

  function acceptPastedText(text: string) {
    if (!normalizeLinkUrl(text)) {
      setHint('No link on your clipboard. Copy one from YouTube, Instagram or Facebook, then tap Paste.')
      return
    }
    setImage(null)
    setLinkText(text.trim())
    setCommittedText(text.trim())
    setFromClipboard(true)
  }

  function commitTypedLink() {
    if (!linkText.trim()) return
    if (normalizeLinkUrl(linkText)) setCommittedText(linkText)
    else setHint('That doesn’t look like a link yet.')
  }

  function onFieldPaste(event: ReactClipboardEvent<HTMLInputElement>) {
    const file = Array.from(event.clipboardData.files).find((candidate) => candidate.type.startsWith('image/'))
    if (file) {
      event.preventDefault()
      void stageImage(file, 'clipboard')
    }
  }

  function addPaint(paint: PaintPickerPaint) {
    setPaints((current) =>
      current.some((item) => item.id === paint.id && item.source === paint.source)
        ? current
        : [
            ...current,
            {
              id: paint.id,
              source: paint.source,
              name: paint.name,
              brand: paint.brand,
              line: paint.line,
              hex: paint.hex ?? paint.hex_approx ?? null,
              swatch_image_url: paint.swatch_image_url ?? null,
            },
          ]
    )
    setStage('paints')
  }

  function save() {
    setError(null)
    startSaving(async () => {
      let result: { ok: boolean; error?: string }
      if (stage === 'note') {
        result = await saveBitzNote(noteText)
      } else if (stage === 'paints') {
        result = await saveBitzPaints(paints)
      } else if (image) {
        const formData = new FormData()
        formData.set('image', image.file)
        formData.set('source', image.source)
        result = await saveBitzImage(formData)
      } else if (normalizedUrl && cover) {
        const formData = new FormData()
        formData.set('url', normalizedUrl)
        formData.set('cover', cover.file)
        if (preview?.title) formData.set('title', preview.title)
        if (preview?.authorName) formData.set('authorName', preview.authorName)
        result = await saveBitzLinkWithCover(formData)
      } else if (normalizedUrl) {
        result = await saveBitzLink({
          url: normalizedUrl,
          title: preview?.title,
          authorName: preview?.authorName,
          thumbnailUrl: preview?.thumbnailUrl,
        })
      } else {
        setError('Paste a link or pick something to save.')
        return
      }
      if (!result.ok) {
        setError(result.error ?? 'Could not save. Try again.')
        return
      }
      setStage('saved')
    })
  }

  const hasStagedItem = Boolean(image || normalizedUrl)

  if (pickerOpen) {
    return (
      <PaintPickerDialog
        open
        onOpenChange={(next) => {
          if (!next) setPickerOpen(false)
        }}
        title="Quick Save · Paints"
        source="quick_save"
        onSelectPaint={addPaint}
      />
    )
  }

  if (stage === 'saved') {
    return (
      <OgDialog open={open} onClose={close} title="Saved!" subtitle="Added to The Bitz Box." className={styles.dialog}>
        <div className={styles.savedSeal} aria-hidden="true">
          <CheckIcon />
        </div>
        <div className={styles.savedActions}>
          <PrefetchLink href="/bitz-box" className={styles.secondaryButton} onClick={close}>
            View Bitz Box
          </PrefetchLink>
          <button type="button" className={styles.primaryButton} onClick={reset}>
            Save Another
          </button>
        </div>
      </OgDialog>
    )
  }

  if (stage === 'note') {
    return (
      <OgDialog
        open={open}
        onClose={close}
        title="Scratch Pad"
        subtitle="Jot it down now, file it later."
        className={styles.dialog}
        actions={
          <>
            <OgDialogAction variant="primary" icon={<BookmarkIcon size={20} />} onClick={save} loading={isSaving} disabled={!noteText.trim() || isSaving}>
              Save to The Bitz Box
            </OgDialogAction>
            <button type="button" className={styles.textLink} onClick={() => setStage('capture')}>
              Back
            </button>
          </>
        }
      >
        <textarea
          className={styles.noteArea}
          value={noteText}
          onChange={(event) => setNoteText(event.target.value)}
          placeholder="A colour idea, a technique to try, a kit to buy…"
          maxLength={4000}
          aria-label="Note"
        />
        {noteText.length > 3000 ? (
          <small className={styles.charCount} data-near={noteText.length > 3600}>
            {noteText.length.toLocaleString('en-US')} / 4,000
          </small>
        ) : null}
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </OgDialog>
    )
  }

  if (stage === 'paints') {
    return (
      <OgDialog
        open={open}
        onClose={close}
        title="Paint List"
        subtitle="Paints you want to remember for later."
        className={styles.dialog}
        actions={
          <>
            <OgDialogAction variant="primary" icon={<BookmarkIcon size={20} />} onClick={save} loading={isSaving} disabled={!paints.length || isSaving}>
              Save to The Bitz Box
            </OgDialogAction>
            <button type="button" className={styles.textLink} onClick={() => setStage('capture')}>
              Back
            </button>
          </>
        }
      >
        <ul className={styles.paintList}>
          {paints.map((paint) => (
            <li key={`${paint.source}-${paint.id}`} className={styles.paintRow}>
              <span className={styles.paintSwatch} style={{ background: paint.hex ?? 'var(--og-paper-200)' }} aria-hidden="true" />
              <span className={styles.paintText}>
                <strong>{paint.name ?? 'Paint'}</strong>
                <small>{[paint.brand, paint.line].filter(Boolean).join(' · ')}</small>
              </span>
              <button
                type="button"
                className={styles.iconButton}
                aria-label={`Remove ${paint.name ?? 'paint'}`}
                onClick={() => setPaints((current) => current.filter((item) => item !== paint))}
              >
                <ClearIcon />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className={styles.addPaintButton} onClick={() => setPickerOpen(true)}>
          + Add a paint
        </button>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </OgDialog>
    )
  }

  return (
    <OgDialog
      open={open}
      onClose={close}
      title="Quick Save"
      subtitle={
        hasStagedItem
          ? undefined
          : 'Capture inspiration in seconds. Paste a link from YouTube, Instagram or Facebook, or a copied picture. File it to a unit or project later.'
      }
      className={styles.dialog}
    >
      <div className={styles.gem} aria-hidden="true">
        <BookmarkIcon size={18} />
      </div>

      {hasStagedItem ? (
        <>
          {fromClipboard && normalizedUrl ? (
            <p className={styles.detected}>
              <ClipboardIcon /> Link detected in clipboard
            </p>
          ) : null}
          <div className={styles.previewCard} data-loading={previewLoading && !image}>
            <span className={styles.previewThumb} data-tall={tallThumb && !image ? 'true' : undefined}>
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image.previewUrl} alt="" />
              ) : cover ?? preview?.thumbnailUrl ? (
                <>
                  <span
                    className={styles.previewBackdrop}
                    style={{ backgroundImage: `url("${cover?.previewUrl ?? preview?.thumbnailUrl}")` }}
                    aria-hidden="true"
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    className={styles.previewFit}
                    src={cover?.previewUrl ?? preview?.thumbnailUrl ?? ''}
                    alt=""
                    referrerPolicy="no-referrer"
                    onLoad={(event) => setTallThumb(event.currentTarget.naturalHeight > event.currentTarget.naturalWidth * 1.1)}
                  />
                </>
              ) : (
                <LinkIcon />
              )}
            </span>
            <span className={styles.previewText}>
              <strong>
                {image
                  ? image.source === 'clipboard'
                    ? 'Pasted picture'
                    : 'Picture from your library'
                  : preview?.title ?? (previewLoading ? 'Reading link…' : linkFallbackTitle(normalizedUrl!))}
              </strong>
              <small>
                {image
                  ? `${Math.max(1, Math.round(image.file.size / 1024))} KB`
                  : [providerLabels[preview?.provider ?? 'web'], preview?.authorName].filter(Boolean).join(' · ')}
              </small>
            </span>
            <button type="button" className={styles.iconButton} onClick={reset} aria-label="Clear">
              <ClearIcon />
            </button>
          </div>
          {!image && normalizedUrl && !previewLoading && !preview?.thumbnailUrl ? (
            <div className={styles.coverPrompt}>
              <p>
                {cover
                  ? 'Your picture will be this link’s cover.'
                  : `${providerLabels[preview?.provider ?? 'web'] === 'Web' ? 'This site' : providerLabels[preview?.provider ?? 'web']} doesn’t share a preview picture. Add a screenshot so you’ll recognise it later.`}
              </p>
              <span className={styles.coverButtons}>
                <button type="button" className={styles.coverButton} onClick={pasteCover}>
                  <ClipboardIcon /> Paste picture
                </button>
                <button type="button" className={styles.coverButton} onClick={() => coverInputRef.current?.click()}>
                  <PhotoIcon /> Choose photo
                </button>
                {cover ? (
                  <button
                    type="button"
                    className={styles.textLink}
                    onClick={() =>
                      setCover((current) => {
                        if (current) URL.revokeObjectURL(current.previewUrl)
                        return null
                      })
                    }
                  >
                    Remove
                  </button>
                ) : null}
              </span>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) void stageCover(file, 'library')
                }}
              />
              {hint ? <p className={styles.hint}>{hint}</p> : null}
            </div>
          ) : null}
          <OgDialogAction variant="primary" icon={<BookmarkIcon size={20} />} onClick={save} loading={isSaving} disabled={isSaving}>
            Save to The Bitz Box
          </OgDialogAction>
          <button type="button" className={styles.textLink} onClick={reset}>
            Change or add something else
          </button>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
        </>
      ) : (
        <>
          <div className={styles.pasteField}>
            <LinkIcon />
            <input
              ref={linkInputRef}
              className={styles.pasteInput}
              type="url"
              inputMode="url"
              value={linkText}
              onChange={(event) => {
                const next = event.target.value
                setFromClipboard(false)
                setHint(null)
                setLinkText(next)
                // A big jump in length is a paste (keyboard, long-press or share sheet).
                if (next.length - linkText.length > 8) setCommittedText(next)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commitTypedLink()
                }
              }}
              onBlur={commitTypedLink}
              onPaste={onFieldPaste}
              placeholder="Paste a link…"
              aria-label="Link to save"
            />
            <button type="button" className={styles.pasteButton} onClick={pasteFromClipboard}>
              <ClipboardIcon /> Paste
            </button>
          </div>
          {hint ? <p className={styles.hint}>{hint}</p> : null}
          {error ? <p className={styles.error} role="alert">{error}</p> : null}

          <p className={styles.divider}>
            <span>or quick add</span>
          </p>

          <div className={styles.quickAddList}>
            <button type="button" className={styles.quickAddRow} onClick={() => fileInputRef.current?.click()}>
              <span className={styles.quickAddIcon}><PhotoIcon /></span>
              <span className={styles.quickAddText}>
                <strong>Photo Library</strong>
                <small>Add a picture from your device</small>
              </span>
            </button>
            <button type="button" className={styles.quickAddRow} onClick={() => setStage('note')}>
              <span className={styles.quickAddIcon}><NoteIcon /></span>
              <span className={styles.quickAddText}>
                <strong>Scratch Pad</strong>
                <small>Write a quick note or idea</small>
              </span>
            </button>
            <button type="button" className={styles.quickAddRow} onClick={() => setPickerOpen(true)}>
              <span className={styles.quickAddIcon}><DropperIcon /></span>
              <span className={styles.quickAddText}>
                <strong>Paint List</strong>
                <small>Paints you spotted and want to remember</small>
              </span>
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void stageImage(file, 'library')
            }}
          />
        </>
      )}
    </OgDialog>
  )
}
