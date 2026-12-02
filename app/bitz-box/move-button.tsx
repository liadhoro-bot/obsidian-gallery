'use client'

import styles from './move-item-sheet.module.css'

// The brass "Move to…" pill used on full-screen photos.
export default function MoveButton({ onClick, label = 'Move to…' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      className={styles.moveButton}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {label}
    </button>
  )
}
