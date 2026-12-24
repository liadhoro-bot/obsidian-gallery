'use client'

import { useState, useTransition } from 'react'
import { OgDialog, OgDialogAction } from '@/src/components/v3'
import { updateBitzLink, updateBitzPicture } from './actions'
import { linkFallbackTitle, providerLabels } from './link-preview'
import { defaultLinkFields, defaultPictureFields, type BitzPicture, type DisplayField, type EntityLink } from './bitz-types'
import quickSave from '../dashboard/quick-save.module.css'
import styles from './edit-details-sheet.module.css'

// Rename a saved link, video or picture and pick which details its card shows.
export default function EditDetailsSheet({
  item,
  onClose,
  onSaved,
}: {
  item: EntityLink | BitzPicture
  onClose: () => void
  onSaved: () => void
}) {
  const isLink = item.kind === 'link'
  const startFields = item.displayFields ?? (isLink ? defaultLinkFields : defaultPictureFields)
  const [name, setName] = useState(isLink ? item.title ?? '' : item.caption ?? '')
  const [creator, setCreator] = useState(isLink ? item.authorName ?? '' : '')
  const [fields, setFields] = useState<DisplayField[]>(startFields)
  const [error, setError] = useState<string | null>(null)
  const [saving, startSaving] = useTransition()

  const options: { field: DisplayField; label: string }[] = isLink
    ? [
        { field: 'creator', label: 'Creator' },
        { field: 'source', label: providerLabels[item.provider] ? `Source (${providerLabels[item.provider]})` : 'Source' },
        { field: 'date', label: 'Date saved' },
      ]
    : [{ field: 'date', label: 'Date saved' }]

  function toggle(field: DisplayField) {
    setFields((current) => (current.includes(field) ? current.filter((value) => value !== field) : [...current, field]))
  }

  function save() {
    setError(null)
    startSaving(async () => {
      const result = isLink
        ? await updateBitzLink(item.id, { title: name, authorName: creator, displayFields: fields })
        : await updateBitzPicture(item.id, { caption: name, displayFields: fields })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onSaved()
    })
  }

  let placeholder = 'Name'
  if (isLink) {
    try {
      placeholder = linkFallbackTitle(item.url)
    } catch {}
  }

  return (
    <OgDialog
      open
      onClose={onClose}
      title={isLink ? (item.linkKind === 'video' ? 'Edit video' : 'Edit link') : 'Edit picture'}
      subtitle="Give it a name and choose what its card shows."
      className={quickSave.dialog}
      actions={
        <>
          <OgDialogAction variant="primary" onClick={save} loading={saving} disabled={saving}>
            Save changes
          </OgDialogAction>
          <button type="button" className={quickSave.textLink} onClick={onClose}>
            Cancel
          </button>
        </>
      }
    >
      <label className={styles.field}>
        <span className={styles.label}>Name</span>
        <input
          className={styles.input}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={300}
          placeholder={placeholder}
          autoFocus
        />
      </label>
      {isLink ? (
        <label className={styles.field}>
          <span className={styles.label}>Creator</span>
          <input
            className={styles.input}
            value={creator}
            onChange={(event) => setCreator(event.target.value)}
            maxLength={200}
            placeholder="Who made it"
          />
        </label>
      ) : null}
      <fieldset className={styles.field}>
        <legend className={styles.label}>Show on the card</legend>
        <div className={styles.chips}>
          {options.map((option) => (
            <button
              key={option.field}
              type="button"
              className={styles.chip}
              aria-pressed={fields.includes(option.field)}
              onClick={() => toggle(option.field)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {isLink && fields.includes('creator') && !creator.trim() ? <small className={styles.hint}>Add a creator above to show it.</small> : null}
      </fieldset>
      {error ? (
        <p className={quickSave.error} role="alert">
          {error}
        </p>
      ) : null}
    </OgDialog>
  )
}
