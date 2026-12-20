// "Someone liked / saved your guide": which events the owner still has to
// hear about. Pure, so the app, the admin page and the tests share it.
//
// Push goes out the moment it happens (guide-rewards.ts). The popup is the
// fallback on the next visit, for events no push has covered.

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/** Older events are never brought up. */
export const REWARD_WINDOW_MS = 14 * DAY
/** At most one push per guide per this long (a save may still follow a like). */
export const REWARD_PUSH_GAP_MS = DAY

export type RewardKind = 'save' | 'like'

export const REWARD_PUSH_KEY = { save: 'guide_saved_push', like: 'guide_liked_push' } as const
export const REWARD_POPUP_KEY = { save: 'guide_saved_popup', like: 'guide_liked_popup' } as const
export const REWARD_PUSH_KEYS: string[] = Object.values(REWARD_PUSH_KEY)
export const REWARD_POPUP_KEYS: string[] = Object.values(REWARD_POPUP_KEY)

export type RewardEvent = { kind: RewardKind; recipeId: string; at: number }
export type RewardDelivery = { key: string; status: string; recipeId: string | null; at: number }
/** Newest guide with a save / like the owner hasn't been told about. */
export type GuideRewards = { save: string | null; like: string | null }

/**
 * A push already sent for this guide that makes another one for `kind`
 * unnecessary: a save push covers saves and likes, a like push only likes.
 */
export function pushCovers(delivery: RewardDelivery, kind: RewardKind, recipeId: string) {
  if (delivery.status !== 'sent' || delivery.recipeId !== recipeId) return false
  return delivery.key === REWARD_PUSH_KEY.save || (kind === 'like' && delivery.key === REWARD_PUSH_KEY.like)
}

function alreadyTold(event: RewardEvent, deliveries: RewardDelivery[]) {
  return deliveries.some(
    (delivery) =>
      // Any reward popup since then: it spoke for everything up to that visit.
      (REWARD_POPUP_KEYS.includes(delivery.key) && delivery.status === 'shown' && delivery.at >= event.at) ||
      // A push for it, or one just before it that kept this event quiet.
      (pushCovers(delivery, event.kind, event.recipeId) && delivery.at >= event.at - REWARD_PUSH_GAP_MS)
  )
}

export function pendingRewards(events: RewardEvent[], deliveries: RewardDelivery[], now: number): GuideRewards {
  const pending = events
    .filter((event) => now - event.at < REWARD_WINDOW_MS && !alreadyTold(event, deliveries))
    .sort((a, b) => b.at - a.at)
  return {
    save: pending.find((event) => event.kind === 'save')?.recipeId ?? null,
    like: pending.find((event) => event.kind === 'like')?.recipeId ?? null,
  }
}
