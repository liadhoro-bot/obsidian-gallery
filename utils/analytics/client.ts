import { POSTHOG_SESSION_COOKIE } from './session-cookie'

type PostHogClient = typeof import('posthog-js').default

let posthogPromise: Promise<PostHogClient | null> | null = null

function canUsePostHog() {
  return Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY) &&
    process.env.NODE_ENV === 'production'
}

function writeSessionCookie(sessionId: string) {
  if (typeof document === 'undefined' || !sessionId) return

  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie =
    `${POSTHOG_SESSION_COOKIE}=${encodeURIComponent(sessionId)}` +
    `; Path=/; Max-Age=86400; SameSite=Lax${secure}`
}

export function getPostHogClient() {
  if (!canUsePostHog()) {
    return Promise.resolve(null)
  }

  posthogPromise ??= import('posthog-js').then(({ default: posthog }) => {
    const loadedPosthog = posthog as PostHogClient & { __loaded?: boolean }

    if (!loadedPosthog.__loaded) {
      loadedPosthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY ?? '', {
        api_host:
          process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com',
        advanced_disable_feature_flags_on_first_load: true,
        autocapture: false,
        capture_performance: false,
        // 'history_change' records the first load and every in-app
        // navigation; `true` only records full page loads.
        capture_pageview: 'history_change',
        capture_pageleave: true,
        disable_session_recording: true,
        disable_surveys: true,
        disable_surveys_automatic_display: true,
        rageclick: false,
      })

      loadedPosthog.onSessionId((sessionId) => {
        writeSessionCookie(sessionId)
      })
    }

    return posthog
  })

  return posthogPromise
}

export async function capturePostHog(
  event: string,
  properties?: Record<string, unknown>
) {
  const posthog = await getPostHogClient()
  posthog?.capture(event, properties)
}

export async function identifyPostHog(
  distinctId: string,
  properties?: Record<string, unknown>
) {
  const posthog = await getPostHogClient()
  if (!posthog) return

  // Every identify() with properties sends a "Set person properties" event.
  // Supabase fires auth events on every load and token refresh, so only send
  // it when the user or their properties actually changed.
  const signature = `${distinctId}|${JSON.stringify(properties ?? {})}`
  if (
    posthog.get_distinct_id() === distinctId &&
    readIdentifySignature() === signature
  ) {
    return
  }

  posthog.identify(distinctId, properties)
  writeIdentifySignature(signature)
}

const IDENTIFY_SIGNATURE_KEY = 'og_ph_identified'

function readIdentifySignature() {
  try {
    return window.localStorage.getItem(IDENTIFY_SIGNATURE_KEY)
  } catch {
    return null
  }
}

function writeIdentifySignature(signature: string | null) {
  try {
    if (signature) {
      window.localStorage.setItem(IDENTIFY_SIGNATURE_KEY, signature)
    } else {
      window.localStorage.removeItem(IDENTIFY_SIGNATURE_KEY)
    }
  } catch {
    // Storage can be unavailable (private mode); identify again next time.
  }
}

export async function resetPostHog() {
  const posthog = await getPostHogClient()
  writeIdentifySignature(null)
  posthog?.reset()
}
