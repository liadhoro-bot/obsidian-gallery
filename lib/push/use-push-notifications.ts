'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { PushReach } from './push-reach'
import {
  getPushReach,
  removePushSubscription,
  savePushSubscription,
  sendTestPush,
} from '../../app/settings/push-actions'
import { recordNotificationEvent } from '../../app/engage/actions'
import { capturePostHog } from '../../utils/analytics/client'

export type PushStatus =
  | 'loading'
  | 'unsupported' // browser has no Push API at all
  | 'needs-install' // iPhone/iPad Safari: only works from the Home Screen app
  | 'unconfigured' // server has no VAPID key yet
  | 'denied' // user blocked notifications in browser/OS settings
  | 'off'
  | 'on'

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i)
  return output
}

function isIos() {
  const ua = navigator.userAgent
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
  )
}

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

async function getRegistration() {
  const existing = await navigator.serviceWorker.getRegistration('/')
  if (existing) return existing
  return navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none',
  })
}

// Set when the painter turns notifications off in the app, so a permission
// that is still granted in the phone doesn't switch them back on.
const USER_OFF_KEY = 'og:push:user-off'

function readUserOff() {
  try {
    return window.localStorage.getItem(USER_OFF_KEY) === '1'
  } catch {
    return false
  }
}

function writeUserOff(off: boolean) {
  try {
    if (off) window.localStorage.setItem(USER_OFF_KEY, '1')
    else window.localStorage.removeItem(USER_OFF_KEY)
  } catch {}
}

// The permission this device had when we last looked. A switch to granted
// since then means it was allowed outside the app (phone settings, or a
// system box that answered late).
const LAST_PERMISSION_KEY = 'og:push:last-permission'

function readLastPermission() {
  try {
    return window.localStorage.getItem(LAST_PERMISSION_KEY)
  } catch {
    return null
  }
}

function writeLastPermission(current: NotificationPermission) {
  try {
    window.localStorage.setItem(LAST_PERMISSION_KEY, current)
  } catch {}
}

function isPhone() {
  return isIos() || /Android/i.test(navigator.userAgent)
}

/** Where to allow notifications by hand on this device. */
export function pushSettingsHelp() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  if (isIos()) return 'Open your iPhone Settings → Notifications → Obsidian Gallery and turn on Allow Notifications, then come back.'
  if (/Android/i.test(ua)) {
    return isStandalone()
      ? 'Open your phone Settings → Apps → Obsidian Gallery → Notifications and allow them, then come back.'
      : 'Tap the icon left of the address bar → Permissions → Notifications and allow them, then come back.'
  }
  return 'Click the bell or the icon left of the address bar, then allow Notifications for this site.'
}

/**
 * Asks for permission, but never waits forever: on some phones the system box
 * vanishes without an answer when the painter leaves the app (screenshot,
 * screen recorder, app switch). Whatever the permission is once they are
 * back, or after a minute, is the answer.
 */
function requestPermissionSafely(): Promise<NotificationPermission> {
  return new Promise((resolve) => {
    let done = false
    let wentAway = false
    const finish = (value: NotificationPermission) => {
      if (done) return
      done = true
      document.removeEventListener('visibilitychange', onVisibility)
      window.clearTimeout(timer)
      resolve(value)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        wentAway = true
        return
      }
      // Computers keep the box open while the painter is in another tab.
      if (!isPhone()) return
      // Give a still-open box a moment to report its own answer first.
      if (wentAway) window.setTimeout(() => finish(Notification.permission), 800)
    }
    const timer = window.setTimeout(() => finish(Notification.permission), 60_000)
    document.addEventListener('visibilitychange', onVisibility)
    try {
      const result = Notification.requestPermission((value) => finish(value))
      if (result && typeof result.then === 'function') {
        result.then(finish, () => finish(Notification.permission))
      }
    } catch {
      finish(Notification.permission)
    }
  })
}

async function subscribeAndSave(source: string) {
  if (!VAPID_PUBLIC_KEY) throw new Error('Notifications are not available yet.')
  const registration = await getRegistration()
  await navigator.serviceWorker.ready
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    }))
  const result = await savePushSubscription(JSON.parse(JSON.stringify(subscription)), navigator.userAgent)
  if (result.error) {
    await subscription.unsubscribe()
    throw new Error(result.error)
  }
  writeUserOff(false)
  track('permission_granted', source, 'granted')
}

/**
 * Notifications were just allowed outside the app (phone settings, or a
 * system box that answered late) and this device has no subscription yet:
 * finish the job without asking again. Never when the permission was already
 * granted last time we looked, so turning them off in the app sticks.
 */
export async function adoptGrantedPermission(source = 'settings_sync'): Promise<boolean> {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return false
  const current = Notification.permission
  const previous = readLastPermission()
  // Only a switch to granted is adopted; 'granted' is recorded once handled,
  // so a failed attempt is retried next time.
  if (current !== 'granted' || (previous !== 'default' && previous !== 'denied')) {
    writeLastPermission(current)
    return false
  }
  if (!VAPID_PUBLIC_KEY || readUserOff()) {
    writeLastPermission(current)
    return false
  }
  const registration = await navigator.serviceWorker.getRegistration('/')
  if (!(await registration?.pushManager.getSubscription())) await subscribeAndSave(source)
  writeLastPermission(current)
  return true
}

/** What this device's push state is right now, without asking anything. */
export async function detectPushStatus(): Promise<PushStatus> {
  const supported =
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window

  if (!supported) return isIos() && !isStandalone() ? 'needs-install' : 'unsupported'
  if (!VAPID_PUBLIC_KEY) return 'unconfigured'
  if (Notification.permission === 'denied') return 'denied'

  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager.getSubscription()
  return subscription ? 'on' : 'off'
}

function track(
  eventType: Parameters<typeof recordNotificationEvent>[0],
  source: string,
  permission?: Parameters<typeof recordNotificationEvent>[2]
) {
  // Onboarding records its own answer to the notifications question.
  if (eventType === 'permission_granted' && source !== 'onboarding') {
    void capturePostHog('notifications_enabled', { asked_from: source })
  }
  if (eventType === 'subscription_removed') {
    void capturePostHog('notifications_disabled', { asked_from: source })
  }
  // Never let tracking break enabling notifications.
  void recordNotificationEvent(eventType, source, permission).catch(() => {})
}

/**
 * source names the surface asking (onboarding, settings, engage popup...)
 * so the permission funnel can be measured per surface.
 */
export function usePushNotifications(source = 'settings') {
  const [status, setStatus] = useState<PushStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [reach, setReach] = useState<PushReach | null>(null)
  const busyRef = useRef(false)

  // Only the reminder forms say where a push lands; skip the request elsewhere.
  const wantsReach = source === 'session_reminder'
  useEffect(() => {
    if (!wantsReach || status === 'loading') return
    let cancelled = false
    async function load() {
      const registration = await navigator.serviceWorker?.getRegistration('/')
      const subscription = await registration?.pushManager?.getSubscription()
      const next = await getPushReach(subscription?.endpoint ?? null)
      // Unknown (offline, signed out): fall back to what this browser says.
      if (!cancelled) setReach(next ?? { thisDevice: status === 'on', otherDevices: [] })
    }
    load().catch(() => {
      if (!cancelled) setReach({ thisDevice: status === 'on', otherDevices: [] })
    })
    return () => {
      cancelled = true
    }
  }, [status, wantsReach])

  // Re-read the device whenever the painter comes back to the app: they may
  // have allowed or blocked notifications in the phone's settings meanwhile.
  useEffect(() => {
    let cancelled = false

    async function sync() {
      if (busyRef.current) return
      try {
        if (await adoptGrantedPermission(source)) setError(null)
      } catch (adoptError) {
        if (!cancelled) setError(adoptError instanceof Error ? adoptError.message : 'Could not turn on notifications.')
      }
      const next = await detectPushStatus().catch(() => 'off' as const)
      if (cancelled) return
      setStatus(next)
      if (next === 'on') setError(null)
    }

    void sync()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void sync()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)

    let permissionStatus: PermissionStatus | null = null
    navigator.permissions
      ?.query({ name: 'notifications' as PermissionName })
      .then((result) => {
        if (cancelled) return
        permissionStatus = result
        result.onchange = () => void sync()
      })
      .catch(() => {})

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      if (permissionStatus) permissionStatus.onchange = null
    }
  }, [source])

  const enable = useCallback(async () => {
    if (!VAPID_PUBLIC_KEY || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      // Must run straight from the tap: iOS only shows the prompt for a
      // user gesture.
      // The tracking call isn't awaited, so the prompt still comes from the tap.
      if (Notification.permission !== 'granted') track('native_prompt_requested', source, 'prompt')
      const permission =
        Notification.permission === 'granted' ? 'granted' : await requestPermissionSafely()
      writeLastPermission(permission)
      if (permission !== 'granted') {
        track(
          permission === 'denied' ? 'permission_denied' : 'permission_observed',
          source,
          permission === 'denied' ? 'denied' : 'prompt'
        )
        setStatus(permission === 'denied' ? 'denied' : 'off')
        // Closed without an answer, or the phone stopped showing the box
        // after earlier dismissals: say where to allow it by hand.
        if (permission === 'default') {
          setError(`Notifications aren't allowed in this browser yet. Try again, or allow them yourself: ${pushSettingsHelp()}`)
        }
        return
      }

      await subscribeAndSave(source)
      setStatus('on')
      setReach((current) => (current ? { ...current, thisDevice: true } : current))
    } catch (enableError) {
      setError(
        enableError instanceof Error
          ? enableError.message
          : 'Could not turn on notifications.'
      )
      setStatus('off')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [source])

  const disable = useCallback(async () => {
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      const registration = await navigator.serviceWorker.getRegistration('/')
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) {
        await removePushSubscription(subscription.endpoint)
        await subscription.unsubscribe()
        track('subscription_removed', source, 'granted')
      }
      writeUserOff(true)
      setStatus('off')
    } catch (disableError) {
      setError(
        disableError instanceof Error
          ? disableError.message
          : 'Could not turn off notifications.'
      )
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [source])

  const sendTest = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await sendTestPush()
      if (result.error) setError(result.error)
    } finally {
      setBusy(false)
    }
  }, [])

  return { status, error, busy, reach, enable, disable, sendTest }
}

export function describePushStatus(status: PushStatus) {
  switch (status) {
    case 'loading':
      return 'Checking this device…'
    case 'unsupported':
      return "This browser doesn't support notifications."
    case 'needs-install':
      return 'On iPhone, tap Share → Add to Home Screen, then open the app from there to turn on notifications.'
    case 'unconfigured':
      return 'Notifications are not available yet.'
    case 'denied':
      return `Notifications are blocked on this device. ${pushSettingsHelp()}`
    case 'off':
      return 'Get reminders and updates on this device.'
    case 'on':
      return 'Notifications are on for this device.'
  }
}
