'use client'

import { useEffect } from 'react'
import {
  getPostHogClient,
  identifyPostHog,
  resetPostHog,
  setPostHogPlan,
} from '../../utils/analytics/client'

const INTERNAL_EMAILS = [
  'liadhoro@gmail.com',
]

function getIsInternalUser(email: string | undefined) {
  if (!email) return false

  return INTERNAL_EMAILS.includes(email.toLowerCase())
}

const PLAN_CHECKED_KEY = 'og_ph_plan_checked'

// Free or Premium, looked up once per tab and signed-in user.
async function registerPlan(userId: string) {
  try {
    if (window.sessionStorage.getItem(PLAN_CHECKED_KEY) === userId) return
    const response = await fetch('/api/subscription/status', { cache: 'no-store' })
    if (!response.ok) return
    const status = (await response.json()) as { isActive?: boolean }
    await setPostHogPlan(status.isActive ? 'premium' : 'free')
    window.sessionStorage.setItem(PLAN_CHECKED_KEY, userId)
  } catch {
    // Analytics only: try again on the next page load.
  }
}

export default function PostHogUserIdentifier() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return

    // Load PostHog for every visitor, signed in or not, so each visit records
    // how it started (app_opened) and every screen along the way.
    void getPostHogClient()

    let isMounted = true

    async function identifyUser() {
      const { createClient } = await import('../../utils/supabase/client')
      if (!isMounted) return

      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user) {
        const email = user.email?.toLowerCase()

        identifyPostHog(user.id, {
          email,
          is_internal: getIsInternalUser(email),
        })
        void registerPlan(user.id)
      }

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          resetPostHog()
          window.sessionStorage.removeItem(PLAN_CHECKED_KEY)
          return
        }

        if (session?.user) {
          const email = session.user.email?.toLowerCase()

          identifyPostHog(session.user.id, {
            email,
            is_internal: getIsInternalUser(email),
          })
        }
      })

      return subscription
    }

    const subscriptionPromise = identifyUser()

    return () => {
      isMounted = false
      subscriptionPromise.then((subscription) => subscription?.unsubscribe())
    }
  }, [])

  return null
}
