'use server'

import { createClient } from '../../utils/supabase/server'
import { captureServerEvent } from '../../utils/analytics/server'
import {
  CUSTOM_NEXT_ACTION_NOTE_MAX,
  CUSTOM_NEXT_ACTION_TITLE_MAX,
  type CustomNextAction,
} from '../../lib/next-action/types'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Sets (or replaces) the painter's own next action. Only one is active at a
// time, so this updates the active row when there is one.
export async function saveCustomNextAction(input: {
  title: string
  note?: string | null
  unitId?: string | null
}): Promise<Result<CustomNextAction>> {
  const title = String(input.title ?? '').trim()
  const note = String(input.note ?? '').trim() || null
  const unitId = input.unitId && UUID_PATTERN.test(input.unitId) ? input.unitId : null

  if (!title) return { ok: false, error: 'Write what you want to do next.' }
  if (title.length > CUSTOM_NEXT_ACTION_TITLE_MAX) {
    return { ok: false, error: `Keep it under ${CUSTOM_NEXT_ACTION_TITLE_MAX} characters.` }
  }
  if (note && note.length > CUSTOM_NEXT_ACTION_NOTE_MAX) {
    return { ok: false, error: `Notes can be up to ${CUSTOM_NEXT_ACTION_NOTE_MAX} characters.` }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'You must be logged in.' }

  let unitName: string | null = null
  if (unitId) {
    const { data: unit } = await supabase
      .from('units')
      .select('id, name')
      .eq('id', unitId)
      .eq('user_id', user.id)
      .maybeSingle<{ id: string; name: string | null }>()
    if (!unit) return { ok: false, error: 'That unit is no longer available.' }
    unitName = unit.name
  }

  const now = new Date().toISOString()
  const { data: existing, error: existingError } = await supabase
    .from('user_next_actions')
    .select('id')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle<{ id: string }>()
  if (existingError) return { ok: false, error: 'Could not save your next action. Try again.' }

  const fields = { title, note, unit_id: unitId, updated_at: now }
  const write = existing
    ? supabase.from('user_next_actions').update(fields).eq('id', existing.id).eq('user_id', user.id)
    : supabase.from('user_next_actions').insert({ ...fields, user_id: user.id, status: 'active' })

  const { data, error } = await write
    .select('id, title, note, unit_id, created_at')
    .single<{ id: string; title: string; note: string | null; unit_id: string | null; created_at: string }>()

  if (error || !data) {
    console.error('[next-action] save failed', error?.message)
    return { ok: false, error: 'Could not save your next action. Try again.' }
  }

  void captureServerEvent({
    distinctId: user.id,
    event: existing ? 'custom_next_action_edited' : 'custom_next_action_set',
    properties: { has_unit: Boolean(unitId), has_note: Boolean(note) },
  })

  return {
    ok: true,
    value: {
      id: data.id,
      title: data.title,
      note: data.note,
      unitId: data.unit_id,
      unitName,
      createdAt: data.created_at,
    },
  }
}

// Ends the active next action: 'done' when the painter did it, 'cleared' when
// they'd rather see the recommendation again.
export async function finishCustomNextAction(
  id: string,
  outcome: 'done' | 'cleared'
): Promise<Result<null>> {
  if (!UUID_PATTERN.test(id) || (outcome !== 'done' && outcome !== 'cleared')) {
    return { ok: false, error: 'Unknown next action.' }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'You must be logged in.' }

  const now = new Date().toISOString()
  const { error } = await supabase
    .from('user_next_actions')
    .update({
      status: outcome,
      updated_at: now,
      ...(outcome === 'done' ? { completed_at: now } : {}),
    })
    .eq('id', id)
    .eq('user_id', user.id)
    .eq('status', 'active')

  if (error) {
    console.error('[next-action] finish failed', error.message)
    return { ok: false, error: 'Could not update your next action. Try again.' }
  }

  void captureServerEvent({
    distinctId: user.id,
    event: outcome === 'done' ? 'custom_next_action_done' : 'custom_next_action_cleared',
    properties: {},
  })

  return { ok: true, value: null }
}
