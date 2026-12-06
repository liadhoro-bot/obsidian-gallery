'use client'

import Image from 'next/image'
import { useState, useTransition } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import { OgPlaque } from '@/src/components/v3'
import { prefetchRoute } from '../components/route-prefetch'
import type { CustomNextAction } from '../../lib/next-action/types'
import { finishCustomNextAction } from './next-action-actions'
import { clearDashboardReturn } from './dashboard-return-store'
import styles from './recommended-action-card.module.css'

const OPTIMIZED_IMAGE_HOST = 'vwshzvxsitiwyayawcvr.supabase.co'

function FlagIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 21V4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M6 4.5h11l-2.2 4 2.2 4H6" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  )
}

// The painter's own next step, shown in the Recommended Action card's place
// until they mark it done or remove it.
export default function MyNextActionCard({
  action,
  imageUrl,
  onEdit,
  onFinished,
}: {
  action: CustomNextAction
  /** Photo of the linked unit, when the dashboard has one. */
  imageUrl: string | null
  onEdit: () => void
  onFinished: (outcome: 'done' | 'cleared') => void
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isPreview = searchParams.get('preview') === '1'
  const [imageFailed, setImageFailed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [isNavigating, setIsNavigating] = useState(false)
  const busy = isPending || isNavigating

  const href = action.unitId ? `/units/${action.unitId}${isPreview ? '?preview=1' : ''}` : null

  function finish(outcome: 'done' | 'cleared') {
    if (busy) return
    setError(null)
    startTransition(async () => {
      const result = await finishCustomNextAction(action.id, outcome)
      if (!result.ok) {
        setError(result.error)
        return
      }
      onFinished(outcome)
    })
  }

  function openUnit() {
    if (!href || busy) return
    setIsNavigating(true)
    clearDashboardReturn()
    router.push(href)
  }

  return (
    <section
      className={styles.card}
      data-v3-dashboard-indicator="custom-next-action"
      data-feature-guide-target="dashboard.next_actions.panel"
      aria-label="Your next action"
    >
      <div className={styles.header}>
        <h2 className={styles.heading}>
          <OgPlaque>Your Next Action</OgPlaque>
        </h2>
        <span className={styles.curatorLabel}>Set by you</span>
      </div>

      <div className={styles.hero}>
        <div className={styles.imageMount}>
          <span className={styles.imageFrame}>
            {imageUrl && !imageFailed ? (
              <Image
                src={imageUrl}
                alt=""
                fill
                sizes="(max-width: 480px) 38vw, 160px"
                loading="eager"
                className={styles.image}
                unoptimized={!imageUrl.includes(OPTIMIZED_IMAGE_HOST)}
                onError={() => setImageFailed(true)}
              />
            ) : (
              <span className={styles.imageFallback} aria-hidden="true">
                <FlagIcon />
              </span>
            )}
          </span>
        </div>

        <div className={styles.copy}>
          <p className={styles.eyebrow}>{action.unitName ?? 'Your plan'}</p>
          <h3 className={styles.title}>{action.title}</h3>
          {action.note ? <p className={styles.description}>{action.note}</p> : null}
        </div>
      </div>

      {error ? (
        <p className={styles.note} role="alert">
          {error}
        </p>
      ) : null}

      {href ? (
        <button
          type="button"
          className={styles.cta}
          onClick={openUnit}
          onPointerEnter={() => prefetchRoute(router, href)}
          disabled={busy}
          aria-busy={isNavigating || undefined}
        >
          {isNavigating ? 'Opening…' : 'Open Unit'}
        </button>
      ) : (
        <button type="button" className={styles.cta} onClick={() => finish('done')} disabled={busy} aria-busy={isPending || undefined}>
          {isPending ? 'Saving…' : 'Mark Done'}
        </button>
      )}

      <div
        className={styles.feedback}
        role="group"
        aria-label="Next action options"
        style={href ? undefined : { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
      >
        {href ? (
          <button type="button" onClick={() => finish('done')} disabled={busy}>
            Mark done
          </button>
        ) : null}
        <button type="button" onClick={onEdit} disabled={busy}>
          Edit
        </button>
        <button type="button" onClick={() => finish('cleared')} disabled={busy}>
          Show suggestion
        </button>
      </div>
    </section>
  )
}
