import { NextResponse } from 'next/server'
import { isNewsCronRequest } from '../../../../lib/news/cron-auth'
import { isPushConfigured, sendPushToUser } from '../../../../lib/push/send'
import { createServiceRoleClient } from '../../../../utils/supabase/service-role'

// Called by Supabase Cron every 5 minutes (job 'session-reminders', same
// Vault secret as the news scheduler). Sends one push per scheduled session
// whose "Notify me" lead time has come, then marks it reminded.
export const maxDuration = 30

const HOUR = 60 * 60 * 1000
const MAX_LEAD_HOURS = 24

type DueRow = {
  id: string
  user_id: string
  unit_id: string
  focus: string | null
  scheduled_start_at: string
  reminder_hours_before: number | null
}

function leadLabel(msUntilStart: number) {
  const minutes = Math.max(1, Math.round(msUntilStart / 60000))
  if (minutes < 60) return `in ${minutes} minutes`
  const hours = Math.round(minutes / 60)
  return hours === 1 ? 'in an hour' : `in ${hours} hours`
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
    .select('id, user_id, unit_id, focus, scheduled_start_at, reminder_hours_before')
    .eq('notify', true)
    .eq('status', 'scheduled')
    .is('reminder_sent_at', null)
    .gt('scheduled_start_at', new Date(now).toISOString())
    .lte('scheduled_start_at', new Date(now + MAX_LEAD_HOURS * HOUR).toISOString())
    .limit(500)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })

  const due = ((data ?? []) as DueRow[]).filter((row) => {
    const lead = Math.min(MAX_LEAD_HOURS, Math.max(1, row.reminder_hours_before ?? 1))
    return new Date(row.scheduled_start_at).getTime() - lead * HOUR <= now
  })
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
