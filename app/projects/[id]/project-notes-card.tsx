'use client'

import dynamic from 'next/dynamic'
import { useState, useTransition } from 'react'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import { addProjectNote, deleteItem, updateProjectNote } from '../../bitz-box/actions'
import type { ProjectNote } from './types'
import panel from './project-detail-silver.module.css'
import styles from './project-notes-card.module.css'

const MoveItemSheet = dynamic(() => import('../../bitz-box/move-item-sheet'), { ssr: false })

function formatNoteDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(date)
}

// Notes on a project: same table as unit Painting Notes (unit_notes with a
// project_id), so a note can move between units, projects and The Bitz Box.
export default function ProjectNotesCard({ projectId, notes: initialNotes }: { projectId: string; notes: ProjectNote[] }) {
  const router = useRouter()
  const [notes, setNotes] = useState(initialNotes)
  const [newNote, setNewNote] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [movingId, setMovingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, startSaving] = useTransition()

  function run(work: () => Promise<void>) {
    setError(null)
    startSaving(async () => {
      try {
        await work()
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not save the note.')
      }
    })
  }

  function add() {
    const text = newNote.trim()
    if (!text) return
    run(async () => {
      const saved = await addProjectNote(projectId, text)
      setNotes((current) => [saved, ...current])
      setNewNote('')
    })
  }

  function save(note: ProjectNote) {
    run(async () => {
      const saved = await updateProjectNote(projectId, note.id, draft)
      setNotes((current) => current.map((item) => (item.id === note.id ? saved : item)))
      setEditingId(null)
    })
  }

  function remove(note: ProjectNote) {
    run(async () => {
      const result = await deleteItem('note', note.id)
      if (!result.ok) throw new Error(result.error)
      setNotes((current) => current.filter((item) => item.id !== note.id))
      setConfirmDeleteId(null)
    })
  }

  return (
    <section className={panel.panel} data-project-indicator="project-notes">
      <p className={panel.eyebrow}>Notes</p>

      <div className={styles.editor}>
        <textarea
          rows={3}
          value={newNote}
          onChange={(event) => setNewNote(event.target.value)}
          placeholder="Plans, scheme ideas, things to remember for this project…"
          aria-label="New note"
          disabled={saving}
        />
        <button type="button" onClick={add} disabled={saving || !newNote.trim()} className={styles.button}>
          + Add note
        </button>
      </div>

      {notes.length ? (
        <ul className={styles.list}>
          {notes.map((note) => (
            <li key={note.id} className={styles.note}>
              <div className={styles.noteHead}>
                <span className={styles.date}>{formatNoteDate(note.created_at)}</span>
                {editingId === note.id ? null : (
                  <span className={styles.actions}>
                    <button
                      type="button"
                      className={styles.quiet}
                      disabled={saving}
                      onClick={() => {
                        setEditingId(note.id)
                        setDraft(note.body)
                        setConfirmDeleteId(null)
                      }}
                    >
                      Edit
                    </button>
                    <button type="button" className={styles.quiet} disabled={saving} onClick={() => setMovingId(note.id)}>
                      Move
                    </button>
                    {confirmDeleteId === note.id ? (
                      <button type="button" className={styles.danger} disabled={saving} onClick={() => remove(note)}>
                        Delete?
                      </button>
                    ) : (
                      <button type="button" className={styles.quiet} disabled={saving} onClick={() => setConfirmDeleteId(note.id)}>
                        Delete
                      </button>
                    )}
                  </span>
                )}
              </div>
              {editingId === note.id ? (
                <div className={styles.editor}>
                  <textarea rows={3} value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Edit note" disabled={saving} />
                  <span className={styles.actions}>
                    <button type="button" className={styles.quiet} onClick={() => setEditingId(null)} disabled={saving}>
                      Cancel
                    </button>
                    <button type="button" className={styles.button} onClick={() => save(note)} disabled={saving || !draft.trim()}>
                      {saving ? 'Saving…' : 'Save'}
                    </button>
                  </span>
                </div>
              ) : (
                <p className={styles.body}>{note.body}</p>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}

      {movingId ? (
        <MoveItemSheet
          open
          mode="move"
          kind="note"
          itemId={movingId}
          current={{ type: 'project', id: projectId }}
          onClose={() => setMovingId(null)}
          onMoved={() => {
            const movedId = movingId
            setNotes((current) => current.filter((item) => item.id !== movedId))
            router.refresh()
          }}
        />
      ) : null}
    </section>
  )
}
