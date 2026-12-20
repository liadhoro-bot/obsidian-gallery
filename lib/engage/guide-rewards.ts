import 'server-only'

import { createServiceRoleClient } from '../../utils/supabase/service-role'
import { isPushConfigured, sendPushToUser } from '../push/send'
import { renderMessage } from './candidates'
import {
  pendingRewards,
  pushCovers,
  REWARD_POPUP_KEYS,
  REWARD_PUSH_GAP_MS,
  REWARD_PUSH_KEY,
  REWARD_PUSH_KEYS,
  REWARD_WINDOW_MS,
  type GuideRewards,
  type RewardDelivery,
  type RewardEvent,
  type RewardKind,
} from './guide-reward-rules'
import { MESSAGE_COLUMNS, type EngagementMessage, type UserLifecycle } from './types'

const TABLE = { save: 'saved_recipes', like: 'recipe_likes' } as const
/** People who save usually like first; the save push then speaks for both. */
const LIKE_HOLD_MS = 10_000

type EventRow = { recipe_id: string; user_id: string; created_at: string; recipes: { user_id: string | null } | null }

/**
 * Pending likes / saves per guide owner (all owners, or just one). Needs the
 * service role: RLS hides other people's saves from the owner.
 */
export async function loadGuideRewards(ownerId?: string): Promise<Map<string, GuideRewards>> {
  const service = createServiceRoleClient()
  const now = Date.now()
  const since = new Date(now - REWARD_WINDOW_MS).toISOString()

  const eventsOf = async (kind: RewardKind) => {
    let query = service
      .from(TABLE[kind])
      .select('recipe_id, user_id, created_at, recipes!inner(user_id)')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(1000)
    if (ownerId) query = query.eq('recipes.user_id', ownerId).neq('user_id', ownerId)
    const { data, error } = await query
    if (error) throw new Error(error.message)
    return (data ?? []) as unknown as EventRow[]
  }
  let told = service
    .from('engagement_deliveries')
    .select('user_id, message_key, status, target_id, created_at')
    .in('message_key', [...REWARD_PUSH_KEYS, ...REWARD_POPUP_KEYS])
    .in('status', ['sent', 'shown'])
    .eq('is_preview', false)
    .gte('created_at', new Date(now - REWARD_WINDOW_MS - REWARD_PUSH_GAP_MS).toISOString())
    .order('created_at', { ascending: false })
    .limit(1000)
  if (ownerId) told = told.eq('user_id', ownerId)

  const [saves, likes, { data: deliveries, error }] = await Promise.all([eventsOf('save'), eventsOf('like'), told])
  if (error) throw new Error(error.message)

  const events = new Map<string, RewardEvent[]>()
  for (const [kind, rows] of [['save', saves], ['like', likes]] as const) {
    for (const row of rows) {
      const owner = row.recipes?.user_id
      if (!owner || owner === row.user_id) continue
      events.set(owner, [
        ...(events.get(owner) ?? []),
        { kind, recipeId: row.recipe_id, at: Date.parse(row.created_at) },
      ])
    }
  }

  return new Map(
    [...events].map(([owner, list]) => [
      owner,
      pendingRewards(
        list,
        (deliveries ?? []).filter((row) => row.user_id === owner).map(toDelivery),
        now
      ),
    ])
  )
}

function toDelivery(row: {
  message_key: string | null
  status: string
  target_id: string | null
  created_at: string
}): RewardDelivery {
  return { key: row.message_key ?? '', status: row.status, recipeId: row.target_id, at: Date.parse(row.created_at) }
}

async function rowExists(kind: RewardKind, recipeId: string, actorId: string) {
  const { data } = await createServiceRoleClient()
    .from(TABLE[kind])
    .select('recipe_id')
    .eq('recipe_id', recipeId)
    .eq('user_id', actorId)
    .limit(1)
  return Boolean(data?.length)
}

/**
 * Tells a guide's owner, right away, that someone liked or saved it. Run it
 * in after(): a like waits a moment to see whether a save follows. Once per
 * person, guide and action, and outside the weekly nudge limit.
 */
export async function notifyGuideReward(kind: RewardKind, recipeId: string, actorId: string) {
  try {
    if (!isPushConfigured()) return
    const service = createServiceRoleClient()
    const [{ data: recipe }, { data: rows }] = await Promise.all([
      service.from('recipes').select('id, name, user_id').eq('id', recipeId).maybeSingle(),
      service.from('engagement_messages').select(MESSAGE_COLUMNS).in('key', REWARD_PUSH_KEYS),
    ])
    const ownerId = recipe?.user_id as string | null | undefined
    if (!ownerId || ownerId === actorId) return
    const messages = (rows ?? []) as unknown as EngagementMessage[]
    const live = (wanted: RewardKind) =>
      messages.find((message) => message.key === REWARD_PUSH_KEY[wanted] && message.status === 'live')
    const message = live(kind)
    if (!message) return

    // No device with push on: the popup covers it on their next visit.
    const { count } = await service
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', ownerId)
    if (!count) return

    if (kind === 'like') {
      await new Promise((resolve) => setTimeout(resolve, LIKE_HOLD_MS))
      if (!(await rowExists('like', recipeId, actorId))) return
      if (live('save') && (await rowExists('save', recipeId, actorId))) return
    }

    const [{ data: lifecycle }, { data: recent }] = await Promise.all([
      service.from('user_lifecycle').select('lifecycle_state').eq('user_id', ownerId).maybeSingle(),
      service
        .from('engagement_deliveries')
        .select('message_key, status, target_id, created_at')
        .eq('user_id', ownerId)
        .eq('target_id', recipeId)
        .eq('is_preview', false)
        .in('message_key', REWARD_PUSH_KEYS)
        .gte('created_at', new Date(Date.now() - REWARD_PUSH_GAP_MS).toISOString()),
    ])
    const state = lifecycle?.lifecycle_state as UserLifecycle['lifecycle_state'] | undefined
    if (state && !message.lifecycle_states.includes(state)) return
    if ((recent ?? []).some((row) => pushCovers(toDelivery(row), kind, recipeId))) return

    // Claim first (unique per owner + key), so taking a like back and giving
    // it again never sends twice. It only becomes 'sent' once it was.
    const dedupKey = `${message.key}:${recipeId}:${actorId}`
    const { error: claimError } = await service.from('engagement_deliveries').insert({
      user_id: ownerId,
      message_key: message.key,
      channel: 'push',
      status: 'failed',
      lifecycle_state: state ?? null,
      target_id: recipeId,
      is_preview: false,
      dedup_key: dedupKey,
    })
    if (claimError) {
      if (claimError.code !== '23505') console.error('[engage] guide reward claim failed', claimError.message)
      return
    }

    const rendered = renderMessage(message, recipeId, { recipeId, guideName: recipe?.name as string | null }, false)
    const result = await sendPushToUser(ownerId, {
      title: rendered.title,
      body: rendered.body,
      url: rendered.ctaPath,
      // Shared by like and save, so a save replaces the like on the phone.
      tag: `guide-reward-${recipeId}`,
    })
    if (result.sent === 0) return

    const at = new Date().toISOString()
    await Promise.all([
      service
        .from('engagement_deliveries')
        .update({ status: 'sent' })
        .eq('user_id', ownerId)
        .eq('dedup_key', dedupKey),
      service.from('user_lifecycle').update({ last_push_at: at }).eq('user_id', ownerId),
    ])
  } catch (error) {
    // Never let a notification break liking or saving.
    console.error('[engage] guide reward push failed', error instanceof Error ? error.message : error)
  }
}
