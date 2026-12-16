// How long before a scheduled session its reminder goes out. Stored as minutes
// (unit_scheduled_sessions.reminder_minutes_before); the picker shows it as
// hours and minutes, like a phone timer.

export const DEFAULT_REMINDER_MINUTES = 60
export const MAX_REMINDER_MINUTES = 24 * 60
/** What 00 : 00 becomes: a reminder has to come before the session. */
const NEAREST_REMINDER_MINUTES = 5

const MINUTE = 60_000
/** Half the job's one-minute interval: send on the run closest to the time. */
const HALF_RUN = 0.5 * MINUTE

/** A lead time the picker can show, or null when the value makes no sense. */
export function parseReminderMinutes(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const minutes = Math.round(Number(value))
  if (!Number.isFinite(minutes) || minutes < 1) return null
  return Math.min(MAX_REMINDER_MINUTES, minutes)
}

/** Sessions saved before the picker only have whole hours. */
export function storedReminderMinutes(row: {
  reminder_minutes_before?: number | null
  reminder_hours_before?: number | null
}) {
  return (
    parseReminderMinutes(row.reminder_minutes_before) ??
    parseReminderMinutes((row.reminder_hours_before ?? 1) * 60) ??
    DEFAULT_REMINDER_MINUTES
  )
}

export function splitReminderMinutes(total: number) {
  return { hours: Math.floor(total / 60), minutes: total % 60 }
}

export function toReminderMinutes(hours: number, minutes: number) {
  return Math.min(MAX_REMINDER_MINUTES, hours * 60 + minutes) || NEAREST_REMINDER_MINUTES
}

/** "13 minutes", "1 hour", "1 hour 13 minutes" */
export function formatReminderLead(total: number) {
  const { hours, minutes } = splitReminderMinutes(total)
  const parts = []
  if (hours) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`)
  if (minutes || !hours) parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`)
  return parts.join(' ')
}

export function isReminderDue(startAtMs: number, leadMinutes: number, nowMs: number) {
  return startAtMs > nowMs && startAtMs - leadMinutes * MINUTE <= nowMs + HALF_RUN
}
