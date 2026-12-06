'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { saveSharedToBitz } from '../actions'
import styles from './share.module.css'

export default function ShareReceiver({ url, text, title }: { url: string; text: string; title: string }) {
  const router = useRouter()
  const started = useRef(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (started.current) return
    started.current = true
    saveSharedToBitz({ url, text, title })
      .then((result) => {
        if (!result.ok) {
          setError(result.error)
          return
        }
        router.replace(`/bitz-box?shared=${result.kind}${result.duplicate ? '&again=1' : ''}`)
      })
      .catch(() => setError('Couldn’t save that. Check your connection and try again.'))
  }, [router, text, title, url])

  return (
    <main className={styles.frame}>
      <div className={styles.card} role="status">
        {error ? (
          <>
            <p className={styles.heading}>Couldn’t save it</p>
            <p className={styles.body}>{error}</p>
            <div className={styles.actions}>
              <button type="button" className={styles.button} onClick={() => window.location.reload()}>
                Try again
              </button>
              <Link href="/bitz-box" className={styles.textLink}>
                Open The Bitz Box
              </Link>
            </div>
          </>
        ) : (
          <>
            <span className={styles.spinner} aria-hidden="true" />
            <p className={styles.heading}>Saving to The Bitz Box…</p>
          </>
        )}
      </div>
    </main>
  )
}
