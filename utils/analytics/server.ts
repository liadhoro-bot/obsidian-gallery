import { PostHog } from 'posthog-node'
import { after } from 'next/server'
import { cookies } from 'next/headers'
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

  const sessionId = await readBrowserSessionId()

  const send = () =>
    client
      .captureImmediate({
        distinctId,
        event,
        properties: {
          ...(sessionId ? { $session_id: sessionId } : {}),
          source: 'server',
          ...properties,
        },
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
