'use client'

import { useState, useTransition } from 'react'
import type { FormEvent } from 'react'
import {
  OgDialog,
  OgDialogAction,
  OgDialogField,
  OgDialogSelect,
  OgDialogTextArea,
} from '@/src/components/v3'
import {
  CUSTOM_NEXT_ACTION_NOTE_MAX,
  CUSTOM_NEXT_ACTION_TITLE_MAX,
  type CustomNextAction,
} from '../../lib/next-action/types'
import { finishCustomNextAction, saveCustomNextAction } from './next-action-actions'
import styles from './next-action-dialog.module.css'

export type NextActionUnitOption = { id: string; name: string }

export default function NextActionDialog({
  open,
  onClose,
  current,
  units,
  suggestion,
  onSaved,
  onCleared,
}: {
  open: boolean
  onClose: () => void
  /** The active self-set action, when editing one. */
  current: CustomNextAction | null
  units: NextActionUnitOption[]
  /** The Recommended Action's title, offered as a starting point. */
  suggestion?: string | null
  onSaved: (action: CustomNextAction) => void
  onCleared: () => void
}) {
  const [title, setTitle] = useState(current?.title ?? '')
  const [note, setNote] = useState(current?.note ?? '')
  const [unitId, setUnitId] = useState(current?.unitId ?? '')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, startSaving] = useTransition()
  const [isClearing, startClearing] = useTransition()
  const busy = isSaving || isClearing

  // The linked unit may have left the active list; keep it selectable.
  const unitOptions =
    current?.unitId && !units.some((unit) => unit.id === current.unitId)
      ? [{ id: current.unitId, name: current.unitName ?? 'Linked unit' }, ...units]
      : units

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError(null)
    startSaving(async () => {
      const result = await saveCustomNextAction({ title, note, unitId: unitId || null })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onSaved(result.value)
    })
  }

  function clear() {
    if (!current || busy) return
    setError(null)
    startClearing(async () => {
      const result = await finishCustomNextAction(current.id, 'cleared')
      if (!result.ok) {
        setError(result.error)
        return
      }
      onCleared()
    })
  }

  const showSuggestion = Boolean(suggestion) && title.trim() !== suggestion

  return (
    <OgDialog
      open={open}
      onClose={onClose}
      dismissible={!busy}
      title={current ? 'Edit Your Next Action' : 'Set Your Next Action'}
      subtitle="Decide your own next step. It replaces the suggested action until you mark it done."
      onSubmit={submit}
      actions={
        <>
          <OgDialogAction type="submit" loading={isSaving} disabled={!title.trim() || isClearing}>
            {current ? 'Save Next Action' : 'Set as My Next Action'}
          </OgDialogAction>
          {current ? (
            <OgDialogAction variant="secondary" onClick={clear} loading={isClearing} disabled={isSaving}>
              Remove and Show Suggestion
            </OgDialogAction>
          ) : null}
        </>
      }
    >
      <OgDialogField
        label="What will you do next?"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={CUSTOM_NEXT_ACTION_TITLE_MAX}
        placeholder="e.g. Base coat the Intercessors' armour"
        required
        autoComplete="off"
        enterKeyHint="done"
        hint={
          showSuggestion ? (
            <span className={styles.suggestion}>
              Suggested: <strong>{suggestion}</strong>{' '}
              <button type="button" className={styles.useSuggestion} onClick={() => setTitle(suggestion ?? '')}>
                Use this
              </button>
            </span>
          ) : null
        }
      />
      {unitOptions.length ? (
        <OgDialogSelect
          label="Unit"
          labelNote="(Optional)"
          value={unitId}
          onChange={(event) => setUnitId(event.target.value)}
        >
          <option value="">No specific unit</option>
          {unitOptions.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </OgDialogSelect>
      ) : null}
      <OgDialogTextArea
        label="Notes"
        labelNote="(Optional)"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={CUSTOM_NEXT_ACTION_NOTE_MAX}
        rows={3}
        placeholder="Paints, technique, anything you want to remember"
      />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </OgDialog>
  )
}
