'use client'

import dynamic from 'next/dynamic'
import { useState, useTransition } from 'react'
import { OgDialog, OgDialogAction } from '@/src/components/v3'
import type { PaintPickerPaint } from '../../components/paints/paint-picker-dialog'
import { updateBitzNote, updateBitzPaints } from './actions'
import type { BitzNote, BitzPaint, BitzPaintList } from './bitz-types'
import styles from '../dashboard/quick-save.module.css'

const PaintPickerDialog = dynamic(() => import('../../components/paints/paint-picker-dialog'), { ssr: false })

// Opens a saved note or paint list in the same Scratch Pad / Paint List sheet
// Quick Save uses, so it can be read in full and changed.
export default function EditBitSheet({
  item,
  onClose,
  onSaved,
}: {
  item: BitzNote | BitzPaintList
  onClose: () => void
  onSaved: () => void
}) {
  const [noteText, setNoteText] = useState(item.kind === 'note' ? item.body : '')
  const [name, setName] = useState(item.kind === 'paints' ? item.name : '')
  const [paints, setPaints] = useState<BitzPaint[]>(() =>
    item.kind === 'paints' ? item.paints.map((paint) => ({
          id: paint.id,
          source: paint.source,
          name: paint.name,
          brand: paint.brand,
          line: paint.line,
          hex: paint.hex,
          swatch_image_url: paint.swatch_image_url,
        })) : []
  )
  const [pickerOpen, setPickerOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, startSaving] = useTransition()

  function save() {
    setError(null)
    startSaving(async () => {
      const result = item.kind === 'note' ? await updateBitzNote(item.id, noteText) : await updateBitzPaints(item.id, paints, name)
      if (!result.ok) {
        setError(result.error)
        return
      }
      onSaved()
    })
  }

  function addPaint(paint: PaintPickerPaint) {
    setPaints((current) =>
      current.some((existing) => existing.id === paint.id && existing.source === paint.source)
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
    setPickerOpen(false)
  }

  if (pickerOpen) {
    return (
      <PaintPickerDialog
        open
        onOpenChange={(next) => {
          if (!next) setPickerOpen(false)
        }}
        title="Paint List · Add a paint"
        source="quick_save"
        onSelectPaint={addPaint}
      />
    )
  }

  const unchanged =
    item.kind === 'note'
      ? noteText.trim() === item.body.trim()
      : name.trim() === item.name.trim() &&
        paints.length === item.paints.length &&
        paints.every((paint, index) => paint.id === item.paints[index]?.id && paint.source === item.paints[index]?.source)
  const canSave = item.kind === 'note' ? Boolean(noteText.trim()) : Boolean(name.trim() && paints.length)

  return (
    <OgDialog
      open
      onClose={onClose}
      title={item.kind === 'note' ? 'Scratch Pad' : 'Paint List'}
      subtitle={item.kind === 'note' ? 'Edit your note.' : 'Rename it, add paints or take some out.'}
      className={styles.dialog}
      actions={
        <>
          <OgDialogAction variant="primary" onClick={save} loading={saving} disabled={!canSave || unchanged || saving}>
            Save changes
          </OgDialogAction>
          <button type="button" className={styles.textLink} onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      {item.kind === 'note' ? (
        <>
          <textarea
            className={styles.noteArea}
            value={noteText}
            onChange={(event) => setNoteText(event.target.value)}
            maxLength={4000}
            aria-label="Note"
            autoFocus
          />
          {noteText.length > 3000 ? (
            <small className={styles.charCount} data-near={noteText.length > 3600}>
              {noteText.length.toLocaleString('en-US')} / 4,000
            </small>
          ) : null}
        </>
      ) : (
        <>
          <label className={styles.pasteField} style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <input
              className={styles.pasteInput}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              aria-label="List name"
              placeholder="List name"
            />
          </label>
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
                  onClick={() => setPaints((current) => current.filter((existing) => existing !== paint))}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className={styles.addPaintButton} onClick={() => setPickerOpen(true)}>
            + Add a paint
          </button>
        </>
      )}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </OgDialog>
  )
}
