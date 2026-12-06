import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { CustomNextAction } from './types'

type Row = {
  id: string
  title: string
  note: string | null
  unit_id: string | null
  created_at: string
  units: { name: string | null } | { name: string | null }[] | null
}

// PostgREST / Postgres codes for "table does not exist" (migration not applied).
function isMissingTable(error: { code?: string } | null) {
  return error?.code === '42P01' || error?.code === 'PGRST205'
}

// The painter's active self-set next action, or null. Never throws: a failed
// read just falls back to the recommendation.
export async function loadCustomNextAction(
  supabase: SupabaseClient,
  userId: string
): Promise<CustomNextAction | null> {
  const { data, error } = await supabase
    .from('user_next_actions')
    .select('id, title, note, unit_id, created_at, units(name)')
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle<Row>()

  if (error) {
    if (!isMissingTable(error)) {
      console.error('[next-action] failed to load custom next action', error.message)
    }
    return null
  }
  if (!data) return null

  const unit = Array.isArray(data.units) ? data.units[0] : data.units

  return {
    id: data.id,
    title: data.title,
    note: data.note,
    unitId: data.unit_id,
    unitName: unit?.name ?? null,
    createdAt: data.created_at,
  }
}
