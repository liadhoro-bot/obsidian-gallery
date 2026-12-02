'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import PrefetchLink from '../components/prefetch-link'
import styles from './quick-actions.module.css'

// The dialog (and its paint picker) loads on first tap, not with the dashboard.
const loadQuickSave = () => import('./quick-save-dialog')
const QuickSaveDialog = dynamic(loadQuickSave, { ssr: false })

function BookmarkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6.5 3.75h11v16.5L12 16.2l-5.5 4.05V3.75Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  )
}

// Corinthian helmet (T-shaped visor) with a plus - "a new model on the bench".
function NewUnitIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9 2.5C4.7 2.5 2 5.6 2 9.9v5.3c0 1.1.6 2 1.6 2.5l2.9 1.6v2.2h5v-2.2l2.9-1.6c1-.5 1.6-1.4 1.6-2.5V9.9C16 5.6 13.3 2.5 9 2.5ZM5.2 10.6h7.6v2.7h-2.5v8.4H7.7v-8.4H5.2Z"
        fill="currentColor"
      />
      <path d="M19.5 13.2v6.2M16.4 16.3h6.2" stroke="currentColor" strokeLinecap="round" strokeWidth="2.1" />
    </svg>
  )
}

function SessionIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M10.2 8.6v6.8l5.3-3.4-5.3-3.4Z" fill="currentColor" />
    </svg>
  )
}

export default function DashboardQuickActionsV3() {
  const searchParams = useSearchParams()
  const [quickSaveOpen, setQuickSaveOpen] = useState(false)
  const preview = searchParams.get('preview') === '1'
  const paintModeHref = preview ? '/paint-mode?preview=1' : '/paint-mode'
  const newUnitHref = preview ? '/projects?create=unit&preview=1' : '/projects?create=unit'

  return (
    <section className={styles.panel} aria-label="Quick actions" data-feature-guide-target="dashboard.quick_actions">
      <h2 className={styles.header}>
        <span className={styles.flourish} aria-hidden="true" />
        Quick Actions
        <span className={styles.flourish} aria-hidden="true" />
      </h2>
      <div className={styles.grid}>
        <button
          type="button"
          className={styles.tile}
          onPointerEnter={() => void loadQuickSave()}
          onTouchStart={() => void loadQuickSave()}
          onClick={() => setQuickSaveOpen(true)}
        >
          <span className={styles.icon}><BookmarkIcon /></span>
          <span className={styles.label}>Quick Save</span>
        </button>
        <PrefetchLink href={newUnitHref} prefetchHref="/projects" className={styles.tile}>
          <span className={styles.icon}><NewUnitIcon /></span>
          <span className={styles.label}>New Unit</span>
        </PrefetchLink>
        <PrefetchLink href={paintModeHref} prefetchHref="/paint-mode" className={styles.tile}>
          <span className={styles.icon}><SessionIcon /></span>
          <span className={styles.label}>Start Session</span>
        </PrefetchLink>
      </div>
      {quickSaveOpen ? <QuickSaveDialog open onClose={() => setQuickSaveOpen(false)} /> : null}
    </section>
  )
}
