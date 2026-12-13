'use client'

import { useEffect } from 'react'
import { recordVisitOnly } from '../../engage/actions'

// Records a signed-in visit on pages without the ENGAGE host (EngageHost
// records its own). Once per browser session per UTC day.
const KEY = 'og:engage:visit-recorded'

export default function VisitRecorder() {
  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10)
    try {
      if (window.sessionStorage.getItem(KEY) === today) return
      window.sessionStorage.setItem(KEY, today)
    } catch {}
    void recordVisitOnly().catch(() => {})
  }, [])
  return null
}
