import type { CaptureResult } from 'posthog-js'
import { labelEvent } from './labels'
import { getScreenInfoFromUrl } from './screens'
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

// --- Screen names on every event -------------------------------------------

// Adds `screen` and `area` (e.g. "Unit detail" / "Units") to every event, so
// the activity feed and filters read in app terms instead of raw URLs, then
// swaps the event key for its plain-English label.
function describeEvent(event: CaptureResult | null) {
  if (!event) return event

  let properties = event.properties ?? {}
  if (!properties.screen) {
    const info = getScreenInfoFromUrl(
      (properties.$current_url as string | undefined) ??
        (typeof window !== 'undefined' ? window.location.href : null)
    )
    if (info) properties = { ...properties, screen: info.screen, area: info.area }
  }

  const labelled = labelEvent(event.event, properties)
  event.event = labelled.event as CaptureResult['event']
  event.properties = labelled.properties
  return event
}

let previousScreen: string | null = null

// PostHog calls every page "Pageview". Its web reports need that event, so it
// stays, and each one is followed by a readable twin: "Viewed Unit detail".
function captureScreenView(posthog: PostHogClient, pageview: CaptureResult | undefined) {
  if (pageview?.event !== '$pageview') return

  const { screen, area, $current_url: url } = pageview.properties
  if (!screen) return

  const tab = typeof url === 'string' && URL.canParse(url)
    ? new URL(url).searchParams.get('tab')
    : null
  const properties = {
    screen,
    area,
    // Pinned: by the time this runs the address bar may have moved on.
    $current_url: url,
    ...(tab ? { tab } : {}),
    ...(previousScreen ? { from_screen: previousScreen } : {}),
  }
  previousScreen = String(screen)

  // After the pageview itself has been queued.
  queueMicrotask(() => posthog.capture('screen_viewed', properties))
}

// --- Visit start and end ---------------------------------------------------

type EntryInfo = {
  entry_point: string
  push_tag?: string
  referrer_domain?: string
  /** The URL itself says how the app was opened (push tap, PWA icon). */
  explicit: boolean
}

const OPENED_SESSION_KEY = 'og_ph_opened_session'
// PostHog starts a new session after 30 minutes without events.
const SESSION_IDLE_MS = 30 * 60 * 1000
// Shorter trips away (switching tabs, a quick message) are not a "resume".
const RESUME_MIN_AWAY_MS = 60 * 1000

let pageEntryUsed = false
let suppressNextOpen = false
let lastVisibleAt = Date.now()
let hiddenAt: number | null = null

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function getSurface() {
  return isStandalone() ? 'pwa' : 'browser'
}

function isReload() {
  const [navigation] = performance.getEntriesByType?.('navigation') ?? []
  const type = (navigation as PerformanceNavigationTiming | undefined)?.type
  return type === 'reload' || type === 'back_forward'
}

// How this page load was reached. Push taps carry og_entry=push (added by the
// service worker) and the PWA icon opens /dashboard?source=pwa.
function getExternalReferrer() {
  if (!document.referrer) return undefined
  try {
    const referrer = new URL(document.referrer)
    return referrer.host !== window.location.host ? referrer.host : undefined
  } catch {
    return undefined
  }
}

function detectEntry(): EntryInfo {
  const url = new URL(window.location.href)
  const params = url.searchParams
  const explicit = !isReload()
  const referrerDomain = getExternalReferrer()

  if (params.get('og_entry') === 'push') {
    return {
      entry_point: 'push',
      push_tag: params.get('og_push') || undefined,
      explicit,
    }
  }
  if (params.get('source') === 'pwa') {
    return { entry_point: 'pwa_icon', explicit }
  }
  if (url.pathname.startsWith('/s/')) {
    return { entry_point: 'shared_link', referrer_domain: referrerDomain, explicit: false }
  }
  if (referrerDomain) {
    return { entry_point: 'referral', referrer_domain: referrerDomain, explicit: false }
  }
  if (isStandalone()) return { entry_point: 'pwa', explicit: false }
  return { entry_point: 'direct', explicit: false }
}

const ENTRY_SESSION_PROPERTIES = ['entry_point', 'push_tag', 'referrer_domain']

function readOpenedSession() {
  try {
    return window.localStorage.getItem(OPENED_SESSION_KEY)
  } catch {
    return null
  }
}

function writeOpenedSession(sessionId: string) {
  try {
    window.localStorage.setItem(OPENED_SESSION_KEY, sessionId)
  } catch {
    // Without storage, a reload may record one extra app_opened.
  }
}

// Called with the current session id at start-up and whenever it changes.
// Records `app_opened` once per visit: a new PostHog session, or a page load
// that was explicitly an app launch (push tap, PWA icon).
function handleSessionId(posthog: PostHogClient, sessionId: string) {
  writeSessionCookie(sessionId)

  if (suppressNextOpen) {
    suppressNextOpen = false
    writeOpenedSession(sessionId)
    return
  }

  const isNewSession = readOpenedSession() !== sessionId
  const entry: EntryInfo = pageEntryUsed
    ? { entry_point: 'resumed', explicit: false }
    : detectEntry()
  pageEntryUsed = true

  if (!isNewSession && !entry.explicit) return

  const entryProperties = Object.fromEntries(
    Object.entries(entry).filter(
      ([key, value]) => key !== 'explicit' && value !== undefined
    )
  )
  // Session properties outlive a session change in the same tab, so clear
  // the previous visit's entry before recording this one.
  for (const key of ENTRY_SESSION_PROPERTIES) {
    posthog.unregister_for_session(key)
  }
  posthog.register_for_session(entryProperties)
  posthog.capture('app_opened', { ...entryProperties, new_session: isNewSession })
  writeOpenedSession(sessionId)
}

function handleVisibilityChange(posthog: PostHogClient) {
  const now = Date.now()

  if (document.visibilityState === 'hidden') {
    if (hiddenAt !== null) return
    hiddenAt = now
    posthog.capture(
      'app_backgrounded',
      { visible_seconds: Math.round((now - lastVisibleAt) / 1000) },
      // The page may be closed right after this; beacons survive that.
      { transport: 'sendBeacon', send_instantly: true }
    )
    return
  }

  if (hiddenAt === null) return
  const awayMs = now - hiddenAt
  hiddenAt = null
  lastVisibleAt = now

  // After a long absence PostHog starts a new session and app_opened records
  // the return, so app_resumed only covers shorter breaks.
  if (awayMs >= RESUME_MIN_AWAY_MS && awayMs < SESSION_IDLE_MS) {
    posthog.capture('app_resumed', { away_seconds: Math.round(awayMs / 1000) })
  }
}

// --- Client ----------------------------------------------------------------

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
        before_send: describeEvent,
      })

      // Sent with every event from this device.
      loadedPosthog.register({ surface: getSurface() })

      loadedPosthog.on('eventCaptured', (event: CaptureResult | undefined) => {
        captureScreenView(loadedPosthog, event)
      })

      loadedPosthog.onSessionId((sessionId) => {
        handleSessionId(loadedPosthog, sessionId)
      })
      // Starts the session now when there is none yet, so app_opened comes
      // before the first pageview instead of after it.
      loadedPosthog.get_session_id()

      document.addEventListener('visibilitychange', () => {
        handleVisibilityChange(loadedPosthog)
      })
    }

    return posthog
  })

  return posthogPromise
}

export async function capturePostHog(
  event: string,
  properties?: Record<string, unknown>,
  /** leavingPage: the page is about to reload or navigate away. */
  { leavingPage = false }: { leavingPage?: boolean } = {}
) {
  const posthog = await getPostHogClient()
  posthog?.capture(
    event,
    properties,
    leavingPage ? { transport: 'sendBeacon', send_instantly: true } : undefined
  )
}

/** Puts free/premium on every event from this device. */
export async function setPostHogPlan(plan: 'free' | 'premium') {
  const posthog = await getPostHogClient()
  posthog?.register({ plan })
}

const trackedSearches = new Set<string>()

/**
 * Records a finished search once per page load. The set also absorbs the
 * searches that lists restore when the user navigates back to them.
 */
export function trackSearch(
  event: 'paint_searched' | 'guide_searched',
  query: string,
  properties?: Record<string, unknown>
) {
  const searchQuery = query.trim().toLowerCase().slice(0, 60)
  const key = `${event}|${searchQuery}`
  if (searchQuery.length < 2 || trackedSearches.has(key)) return
  trackedSearches.add(key)
  void capturePostHog(event, { ...properties, search_query: searchQuery })
}

export async function identifyPostHog(
  distinctId: string,
  properties?: Record<string, unknown>
) {
  const posthog = await getPostHogClient()
  if (!posthog) return

  // Lets every event be filtered on internal vs real users.
  if (properties && 'is_internal' in properties) {
    posthog.register({ is_internal: Boolean(properties.is_internal) })
  }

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
  if (!posthog) return

  // reset() starts a new session; signing out is not opening the app.
  suppressNextOpen = true
  posthog.reset()
  posthog.register({ surface: getSurface() })
}
