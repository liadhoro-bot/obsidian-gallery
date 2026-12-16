import { NextResponse } from 'next/server'
import { isNewsCronRequest } from '../../../../lib/news/cron-auth'
import { isPushConfigured, sendPushToUser } from '../../../../lib/push/send'
import { formatReminderLead, isReminderDue, MAX_REMINDER_MINUTES, storedReminderMinutes } from '../../../../lib/sessions/reminder-lead'
import { createServiceRoleClient } from '../../../../utils/supabase/service-role'

// Called by Supabase Cron every minute (job 'session-reminders', same
// Vault secret as the news scheduler). Sends one push per scheduled session
// whose "Notify me" lead time has come, then marks it reminded.
export const maxDuration = 30

// A little past the longest lead, so a 24-hour reminder isn't a run late.
const LOOKAHEAD_MS = (MAX_REMINDER_MINUTES + 5) * 60 * 1000

type DueRow = {
  id: string
  user_id: string
  unit_id: string
  focus: string | null
  scheduled_start_at: string
  reminder_hours_before: number | null
  reminder_minutes_before: number | null
}

function leadLabel(msUntilStart: number) {
  return `in ${formatReminderLead(Math.max(1, Math.round(msUntilStart / 60000)))}`
}

export async function POST(request: Request) {
  if (!isNewsCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }
  if (!isPushConfigured()) return NextResponse.json({ ok: true, due: 0, sent: 0 })

  const supabase = createServiceRoleClient()
  const now = Date.now()
  const { data, error } = await supabase
    .from('unit_scheduled_sessions')
    .select('id, user_id, unit_id, focus, scheduled_start_at, reminder_hours_before, reminder_minutes_before')
    .eq('notify', true)
    .eq('status', 'scheduled')
    .is('reminder_sent_at', null)
    .gt('scheduled_start_at', new Date(now).toISOString())
    .lte('scheduled_start_at', new Date(now + LOOKAHEAD_MS).toISOString())
    .limit(500)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })

  const due = ((data ?? []) as DueRow[]).filter((row) =>
    isReminderDue(new Date(row.scheduled_start_at).getTime(), storedReminderMinutes(row), now)
  )
  if (due.length === 0) return NextResponse.json({ ok: true, due: 0, sent: 0 })

  const { data: units } = await supabase
    .from('units')
    .select('id, name')
    .in('id', [...new Set(due.map((row) => row.unit_id))])
  const unitName = new Map((units ?? []).map((unit) => [unit.id as string, (unit.name as string) || 'your unit']))

  let sent = 0
  let failed = 0
  for (const row of due) {
    // Claim it first so two overlapping runs never send twice.
    const { data: claimed } = await supabase
      .from('unit_scheduled_sessions')
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq('id', row.id)
      .is('reminder_sent_at', null)
      .select('id')
    if (!claimed?.length) continue

    const name = unitName.get(row.unit_id) ?? 'your unit'
    const focus = row.focus?.trim()
    try {
      const result = await sendPushToUser(row.user_id, {
        title: `Painting session ${leadLabel(new Date(row.scheduled_start_at).getTime() - now)}`,
        body: focus && focus !== 'Focused painting session' ? `${name}: ${focus}` : `Time to get ${name} on the bench.`,
        url: `/units/${row.unit_id}`,
        tag: `session-reminder-${row.id}`,
      })
      if (result.sent > 0) sent += 1
    } catch {
      failed += 1
    }
  }

  return NextResponse.json({ ok: true, due: due.length, sent, failed })
}
