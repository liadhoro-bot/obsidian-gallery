import { PostHog } from 'posthog-node'
import { after } from 'next/server'
import { cookies, headers } from 'next/headers'
import { labelEvent } from './labels'
import { getScreenInfoFromUrl, type ScreenInfo } from './screens'
import { POSTHOG_SESSION_COOKIE } from './session-cookie'

let posthogClient: PostHog | null = null

function getPostHogClient() {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://eu.i.posthog.com'

  if (!key) return null
  if (process.env.NODE_ENV !== 'production') return null

  if (!posthogClient) {
    posthogClient = new PostHog(key, {
      host,
      flushAt: 1,
      flushInterval: 0,
    })
  }

  return posthogClient
}

// The browser writes its PostHog session id into a cookie, so events sent
// from the server land in the same session timeline as the pageviews.
// Outside a request (scripts, cron without cookies) there is no session.
async function readBrowserSessionId() {
  try {
    const value = (await cookies()).get(POSTHOG_SESSION_COOKIE)?.value
    return value && /^[\w-]{8,64}$/.test(value) ? value : null
  } catch {
    return null
  }
}

// Server actions and API calls come from a page; its URL is in the Referer
// header, which says which screen the action was taken on.
async function readRequestScreen(): Promise<ScreenInfo | null> {
  try {
    return getScreenInfoFromUrl((await headers()).get('referer'))
  } catch {
    return null
  }
}

export async function captureServerEvent({
  distinctId,
  event,
  properties = {},
}: {
  distinctId: string
  event: string
  properties?: Record<string, unknown>
}) {
  const client = getPostHogClient()

  if (!client) return

  const [sessionId, screen] = await Promise.all([
    readBrowserSessionId(),
    readRequestScreen(),
  ])

  const labelled = labelEvent(event, {
    ...(sessionId ? { $session_id: sessionId } : {}),
    ...(screen ? { screen: screen.screen, area: screen.area } : {}),
    source: 'server',
    ...properties,
  })

  const send = () =>
    client
      .captureImmediate({
        distinctId,
        event: labelled.event,
        properties: labelled.properties,
      })
      .catch((error: unknown) => {
        console.error('[analytics] PostHog capture failed', event, error)
      })

  // captureImmediate waits for PostHog to accept the event. Inside a request,
  // after() keeps the serverless function alive until it has been sent
  // without delaying the response; elsewhere, wait for it directly.
  try {
    after(send)
  } catch {
    await send()
  }
}
