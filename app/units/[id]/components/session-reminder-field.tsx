'use client'

import { describePushStatus, usePushNotifications } from '../../../../lib/push/use-push-notifications'
import { listDevices } from '../../../../lib/push/push-reach'
import { formatReminderLead, splitReminderMinutes, toReminderMinutes } from '../../../../lib/sessions/reminder-lead'
import TimerWheel from './timer-wheel'
import workbench from '../unit-workbench-og.module.css'
import styles from './session-reminder-field.module.css'

type Push = ReturnType<typeof usePushNotifications>

/** One line on where a reminder will land, true for the whole account. */
export function describeReminderDelivery(push: Push) {
  const others = push.reach?.otherDevices ?? []
  if (push.busy) return 'Waiting for your browser to allow notifications…'
  if (push.status === 'on' && push.reach?.thisDevice !== false) {
    return others.length ? `You'll be notified here and on ${listDevices(others)}.` : "You'll be notified on this device."
  }
  if (others.length) {
    const here = `You'll be notified on ${listDevices(others)}.`
    return push.error ? `${here} ${push.error}` : here
  }
  if (push.error) return push.error
  if (push.status === 'loading' || !push.reach) return 'Checking your devices…'
  if (push.status === 'off' || push.status === 'on') {
    return 'Notifications are off in this browser, so the reminder has nowhere to go yet.'
  }
  return describePushStatus(push.status)
}

/** True when ticking "Notify me" should ask for permission straight away:
 *  only once we know no other device would get the reminder. */
export function shouldAskForPush(push: Push) {
  return push.status === 'off' && push.reach?.otherDevices.length === 0
}

function reminderTime(startAt: Date | null, minutes: number) {
  if (!startAt || Number.isNaN(startAt.getTime())) return null
  const at = new Date(startAt.getTime() - minutes * 60_000)
  if (at.getTime() <= Date.now()) return `That's less than ${formatReminderLead(minutes)} away, so the reminder goes out about a minute after you save.`
  const label = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(at)
  return `Reminder at ${label}`
}

export default function SessionReminderField({ minutes, onChange, startAt, push, disabled }: {
  minutes: number
  onChange: (minutes: number) => void
  startAt: Date | null
  push: Push
  disabled?: boolean
}) {
  const lead = splitReminderMinutes(minutes)
  const others = push.reach?.otherDevices ?? []
  const canTurnOnHere = !push.busy && (push.status === 'off' || (push.status === 'on' && push.reach?.thisDevice === false))

  return (
    <fieldset className={styles.box} disabled={disabled}>
      <legend className={styles.srOnly}>Reminder</legend>
      <p className={styles.heading}>Remind me before</p>
      <div className={styles.timer}>
        <TimerWheel label="Hours" value={lead.hours} max={24} disabled={disabled} onChange={(hours) => onChange(toReminderMinutes(hours, lead.minutes))} />
        <span className={styles.colon} aria-hidden="true">:</span>
        <TimerWheel label="Minutes" value={lead.minutes} max={59} disabled={disabled} onChange={(next) => onChange(toReminderMinutes(lead.hours, next))} />
      </div>

      <div className={styles.note} role="status" aria-live="polite">
        {startAt ? <p className={styles.when}>{reminderTime(startAt, minutes)}</p> : null}
        <p>{describeReminderDelivery(push)}</p>
      </div>
      {canTurnOnHere ? (
        <button type="button" className={others.length ? styles.quietButton : workbench.secondaryButton} onClick={() => void push.enable()}>
          {others.length ? 'Notify me in this browser too' : 'Turn on notifications'}
        </button>
      ) : null}
    </fieldset>
  )
}
