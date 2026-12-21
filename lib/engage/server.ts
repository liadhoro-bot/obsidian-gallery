import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseImageUrl } from '../../utils/images/supabase-image'
import { targetKind } from './candidates'
import { usesUnitPhoto } from './popup-images'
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
  if (usesUnitPhoto(message)) {
    // Same pick as the unit page: the featured photo, else the first in gallery order.
    const { data: photo } = await supabase
      .from('image_assets')
      .select('image_url')
      .eq('entity_type', 'unit')
      .eq('entity_id', targetId)
      .not('image_url', 'is', null)
      .order('is_featured', { ascending: false })
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()
    const url = (photo as { image_url?: string | null } | null)?.image_url
    context.unitPhoto = getSupabaseImageUrl(url, { width: 920, height: 520, resize: 'cover', quality: 76 }) ?? null
  }
  return context
}
