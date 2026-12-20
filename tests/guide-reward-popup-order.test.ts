import assert from 'node:assert/strict'
import test from 'node:test'
import { pickInAppCandidate, type DeviceInfo } from '../lib/engage/candidates'
import type { EngagementMessage, UserLifecycle } from '../lib/engage/types'

const now = Date.parse('2026-12-20T12:00:00Z')
const popup = (key: string, family: string, v1: number, status = 'live') =>
  ({
    key,
    v1_number: v1,
    message_family: family,
    surface: 'popup',
    lifecycle_states: ['active', 'passive'],
    priority: 1,
    cta_path: '/recipes/{recipe_id}',
    status,
  }) as unknown as EngagementMessage
const messages = [
  popup('push_opt_in_return_popup', 'notification_opt_in', 8),
  popup('guide_liked_popup', 'guide_reward', 1),
  popup('guide_saved_popup', 'guide_reward', 0),
]
const owner = (rewards: UserLifecycle['guide_rewards'], extra: Partial<UserLifecycle> = {}) =>
  ({
    lifecycle_state: 'active',
    push_subscription_active: false,
    push_platform_permission: 'default',
    message_family_last_at: {},
    message_family_suppressed_until: {},
    guide_rewards: rewards,
    ...extra,
  }) as unknown as UserLifecycle
const device: DeviceInfo = { push: 'off', popupShownThisSession: false, pathname: '/dashboard' }
const pick = (lifecycle: UserLifecycle, list = messages, on = device) =>
  pickInAppCandidate(list, lifecycle, on, now)?.message.key ?? null

test('a waiting save, then a waiting like, goes ahead of the push ask', () => {
  assert.equal(pick(owner({ save: 'a', like: 'b' })), 'guide_saved_popup')
  assert.equal(pick(owner({ save: null, like: 'b' })), 'guide_liked_popup')
})

test('nothing waiting (the push was received) lets another popup show', () => {
  assert.equal(pick(owner({ save: null, like: null })), 'push_opt_in_return_popup')
  assert.equal(pick(owner(undefined)), 'push_opt_in_return_popup')
})

test('an earlier reward popup does not mute the next like or save', () => {
  const muted = { message_family_suppressed_until: { guide_reward: '2026-12-25T00:00:00Z' } }
  assert.equal(pick(owner({ save: 'a', like: null }, muted)), 'guide_saved_popup')
})

test('in review, or after a popup this session, it stays hidden', () => {
  const review = messages.map((m) => (m.message_family === 'guide_reward' ? { ...m, status: 'review' as const } : m))
  assert.equal(pick(owner({ save: 'a', like: 'a' }), review), 'push_opt_in_return_popup')
  assert.equal(pick(owner({ save: 'a', like: 'a' }), messages, { ...device, popupShownThisSession: true }), null)
})
