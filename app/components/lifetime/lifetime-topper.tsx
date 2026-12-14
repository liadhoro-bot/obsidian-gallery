'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { OgTopper } from '@/src/components/v3'
import {
  LIFETIME_PRICE_ILS,
  LIFETIME_YEARS,
  isLifetimeOfferOpen,
} from '@/lib/subscription/plans'
import LifetimeDialog, { fetchLifetimeInfo, type LifetimeInfo } from './lifetime-dialog'
import styles from './lifetime.module.css'

// Founders-only banner for the ₪180 Lifetime Pass (until Sat Dec 19, Israel
// time). Only Founder's Pass holders see it; staff can preview it with
// ?lifetime=preview. Dismissing hides it until the app is reloaded.

const HIDDEN_PREFIXES = [
  '/login',
  '/auth',
  '/onboarding',
  '/offline',
  '/support',
  '/settings/terms',
  '/s/',
  '/payment-success',
  '/paint-mode',
  '/guides/decks',
  '/admin',
]

const PREVIEW_KEY = 'og-lifetime-topper-preview'

// One check per page load, shared by every route change.
let infoCheck: Promise<LifetimeInfo | null> | null = null
let dismissedThisLoad = false

function staffPreviewRequested() {
  try {
    if (new URLSearchParams(window.location.search).get('lifetime') === 'preview') {
      sessionStorage.setItem(PREVIEW_KEY, '1')
    }
    return sessionStorage.getItem(PREVIEW_KEY) === '1'
  } catch {
    return false
  }
}

export default function LifetimeTopper() {
  const pathname = usePathname()
  const [info, setInfo] = useState<LifetimeInfo | null>(null)
  const [dismissed, setDismissed] = useState(dismissedThisLoad)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!isLifetimeOfferOpen() || dismissed) return
    if (!document.cookie.includes('-auth-token')) return
    let cancelled = false
    infoCheck ??= fetchLifetimeInfo()
    infoCheck.then((next) => {
      if (cancelled || !next) return
      const visible = next.offerOpen && (next.isFounder || (next.isStaff && staffPreviewRequested()))
      setInfo(visible ? next : null)
    })
    return () => {
      cancelled = true
    }
  }, [dismissed])

  const hiddenHere =
    pathname === '/' || HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))

  const dismiss = () => {
    dismissedThisLoad = true
    setDismissed(true)
  }

  return (
    <>
      {info && !dismissed && !hiddenHere ? (
        <div className={styles.slot}>
          <OgTopper
            title={info.hasLifetime ? 'Give Lifetime Premium' : 'Founders only: Lifetime Premium'}
            subtitle={
              <>
                <span className={styles.price}>₪{LIFETIME_PRICE_ILS}</span> once for {LIFETIME_YEARS}{' '}
                years of Premium{info.hasLifetime ? ', for a friend' : ''}. Ends Saturday.
              </>
            }
            cta={{ label: info.hasLifetime ? 'GIVE ONE' : 'GET IT', onClick: () => setOpen(true) }}
            onDismiss={dismiss}
            dismissLabel="Hide the Lifetime Premium offer"
          />
        </div>
      ) : null}
      {open && info ? <LifetimeDialog info={info} onClose={() => setOpen(false)} /> : null}
    </>
  )
}
