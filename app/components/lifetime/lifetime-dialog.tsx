'use client'

import { useCallback, useEffect, useState } from 'react'
import { LIFETIME_PRICE_ILS, LIFETIME_YEARS } from '@/lib/subscription/plans'
import PremiumCheckoutForm from '../upgrade/premium-checkout-form'
import checkoutStyles from '../upgrade/premium-checkout.module.css'
import styles from './lifetime.module.css'

export type LifetimeInfo = {
  email: string
  isFounder: boolean
  isStaff: boolean
  hasLifetime: boolean
  offerOpen: boolean
  offerEndsAt: string
  gifts: { recipientEmail: string; paidAt: string }[]
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function fetchLifetimeInfo(): Promise<LifetimeInfo | null> {
  try {
    const response = await fetch('/api/subscription/lifetime', { cache: 'no-store' })
    return response.ok ? ((await response.json()) as LifetimeInfo) : null
  } catch {
    return null
  }
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value))
}

// Founders-only Lifetime Pass checkout: buy it for yourself, or for anyone
// else by email, as many times as you like.
export default function LifetimeDialog({
  info: initialInfo,
  onClose,
}: {
  info: LifetimeInfo
  onClose: () => void
}) {
  const [info, setInfo] = useState(initialInfo)
  const [mode, setMode] = useState<'self' | 'gift'>(initialInfo.hasLifetime ? 'gift' : 'self')
  const [recipient, setRecipient] = useState('')
  const [giftedTo, setGiftedTo] = useState<string | null>(null)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const recipientEmail = recipient.trim().toLowerCase()
  const recipientValid = EMAIL_PATTERN.test(recipientEmail)
  const recipientIsSelf = recipientEmail === info.email.trim().toLowerCase()

  const handleGiftPaid = useCallback(async () => {
    setGiftedTo(recipientEmail)
    setRecipient('')
    const next = await fetchLifetimeInfo()
    if (next) setInfo(next)
  }, [recipientEmail])

  const endsLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(info.offerEndsAt))

  return (
    <div className={checkoutStyles.backdrop} onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="lifetime-dialog-title"
        className={checkoutStyles.dialog}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className={checkoutStyles.closeButton} aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
        <p className={checkoutStyles.eyebrow}>Founders only · ends {endsLabel}</p>
        <h2 id="lifetime-dialog-title" className={checkoutStyles.title}>Lifetime Premium</h2>
        <p className={checkoutStyles.body}>
          One payment of ₪{LIFETIME_PRICE_ILS} for {LIFETIME_YEARS} years of Premium. Get it for
          yourself, or give it to a friend.
        </p>

        <div className={checkoutStyles.planCard}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" className={checkoutStyles.planIcon} />
          <div className={checkoutStyles.planText}>
            <span className={checkoutStyles.planName}>Lifetime Pass</span>
            <span className={checkoutStyles.planNote}>{LIFETIME_YEARS} years · no renewals</span>
          </div>
          <span className={checkoutStyles.planPrice}>₪{LIFETIME_PRICE_ILS}</span>
        </div>

        {info.hasLifetime ? (
          <p className={styles.note}>You already have a Lifetime Pass. You can still give one.</p>
        ) : (
          <div className={styles.segment} role="tablist" aria-label="Who is it for">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'self'}
              className={styles.segmentButton}
              onClick={() => setMode('self')}
            >
              For me
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'gift'}
              className={styles.segmentButton}
              onClick={() => setMode('gift')}
            >
              As a gift
            </button>
          </div>
        )}

        {giftedTo ? (
          <p className={styles.success} role="status">
            Paid. {giftedTo} has Lifetime Premium. Tell them to sign in with that email.
          </p>
        ) : null}

        {mode === 'self' ? (
          <PremiumCheckoutForm email={info.email} plan="lifetime" />
        ) : (
          <>
            <label htmlFor="lifetime-recipient" className={checkoutStyles.fieldLabel}>
              Recipient&apos;s email
            </label>
            <input
              id="lifetime-recipient"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="friend@example.com"
              value={recipient}
              onChange={(event) => {
                setRecipient(event.target.value)
                setGiftedTo(null)
              }}
              className={`${checkoutStyles.input} ${styles.recipientInput}`}
            />
            <p className={checkoutStyles.fieldHint}>
              The pass goes to this email. They get Premium when they sign in with it.
            </p>
            {recipientValid && !recipientIsSelf ? (
              <PremiumCheckoutForm
                key={recipientEmail}
                email={info.email}
                plan="lifetime"
                recipientEmail={recipientEmail}
                onPaid={handleGiftPaid}
              />
            ) : recipientIsSelf ? (
              <p className={styles.note}>That&apos;s your own email. Choose “For me” instead.</p>
            ) : null}
          </>
        )}

        {info.gifts.length > 0 ? (
          <div className={styles.gifts}>
            <p className={styles.giftsTitle}>Passes you&apos;ve given</p>
            <ul className={styles.giftList}>
              {info.gifts.map((gift) => (
                <li key={`${gift.recipientEmail}-${gift.paidAt}`}>
                  <span className="truncate">{gift.recipientEmail}</span>
                  <span className={styles.giftDate}>{formatDate(gift.paidAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <button type="button" className={checkoutStyles.notNow} onClick={onClose}>
          Close
        </button>
      </section>
    </div>
  )
}
