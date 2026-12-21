import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { targetKind } from './candidates'
import {
  MESSAGE_COLUMNS,
  type EngagementMessage,
  type MessageContext,
} from './types'

export async function loadMessages(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from('engagement_messages')
    .select(MESSAGE_COLUMNS)
    .order('v1_number', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []) as EngagementMessage[]
}

/** Resolves the unit / guide a message talks about to its name. */
export async function resolveContext(
  supabase: SupabaseClient,
  message: EngagementMessage,
  targetId: string | null
): Promise<MessageContext> {
  if (!targetId) return {}

  if (targetKind(message) === 'recipe') {
    const { data } = await supabase.from('recipes').select('id, name').eq('id', targetId).maybeSingle()
    return { recipeId: targetId, guideName: (data as { name?: string } | null)?.name ?? null }
  }

  const { data } = await supabase.from('units').select('id, name, user_id').eq('id', targetId).maybeSingle()
  const unit = data as { name?: string; user_id?: string } | null
  const context: MessageContext = { unitId: targetId, unitName: unit?.name ?? null }
  if (unit?.user_id && `${message.title} ${message.body} ${message.cta_label}`.includes('{unit_count}')) {
    const { count } = await supabase
      .from('units')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', unit.user_id)
    context.unitCount = count ?? null
  }
  return context
}
