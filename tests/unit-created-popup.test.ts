import assert from 'node:assert/strict'
import test from 'node:test'
import { pickInAppCandidate, renderMessage, type DeviceInfo } from '../lib/engage/candidates'
import { pendingUnitCreated, UNIT_CREATED_KEY, type UnitCreatedFacts } from '../lib/engage/unit-created-rules'
import type { EngagementMessage, UserLifecycle } from '../lib/engage/types'

const HOUR = 60 * 60 * 1000
const now = Date.parse('2026-12-21T12:00:00Z')
const facts = (extra: Partial<UnitCreatedFacts> = {}): UnitCreatedFacts => ({
  unit: { id: 'u1', createdAt: now - HOUR },
  unitCount: 1,
  hasPainted: false,
  unitHasSession: false,
  alreadyShown: false,
  ...extra,
})

test('first unit, next unit for a painter, next unit for someone who never painted', () => {
  assert.equal(pendingUnitCreated(facts(), now)?.key, UNIT_CREATED_KEY.first)
  assert.equal(pendingUnitCreated(facts({ unitCount: 3, hasPainted: true }), now)?.key, UNIT_CREATED_KEY.next)
  assert.equal(pendingUnitCreated(facts({ unitCount: 3 }), now)?.key, UNIT_CREATED_KEY.unpainted)
})

test('old units, units already painted, and units already celebrated stay quiet', () => {
  assert.equal(pendingUnitCreated(facts({ unit: { id: 'u1', createdAt: now - 49 * HOUR } }), now), null)
  assert.equal(pendingUnitCreated(facts({ unitHasSession: true }), now), null)
  assert.equal(pendingUnitCreated(facts({ alreadyShown: true }), now), null)
  assert.equal(pendingUnitCreated(facts({ unit: null }), now), null)
})

const popup = (key: string, family: string, v1: number, status = 'live') =>
  ({
    key,
    v1_number: v1,
    message_family: family,
    surface: 'popup',
    lifecycle_states: ['active', 'passive', 'unactivated'],
    priority: 1,
    title: 'Brilliant! {unit_count} units ready and waiting',
    body: '{unit}',
    cta_label: 'Go',
    cta_path: '/units/{unit_id}?tab=paint&autostart=1',
    status,
  }) as unknown as EngagementMessage
const messages = [
  popup('guide_saved_popup', 'guide_reward', 0),
  popup('push_opt_in_return_popup', 'notification_opt_in', 8),
  popup(UNIT_CREATED_KEY.first, 'unit_created', 0),
  popup(UNIT_CREATED_KEY.next, 'unit_created', 1),
  popup(UNIT_CREATED_KEY.unpainted, 'unit_created', 2),
]
const user = (extra: Partial<UserLifecycle> = {}) =>
  ({
    lifecycle_state: 'passive',
    push_subscription_active: false,
    push_platform_permission: 'default',
    message_family_last_at: {},
    message_family_suppressed_until: {},
    guide_rewards: { save: 'r1', like: null },
    unit_created: { unitId: 'u1', key: UNIT_CREATED_KEY.unpainted },
    ...extra,
  }) as unknown as UserLifecycle
const device: DeviceInfo = { push: 'off', popupShownThisSession: false, pathname: '/dashboard' }
const pick = (lifecycle: UserLifecycle, on = device, list = messages) =>
  pickInAppCandidate(list, lifecycle, on, now)

test('a new unit goes ahead of other waiting popups, with the matching version', () => {
  const candidate = pick(user())
  assert.equal(candidate?.message.key, UNIT_CREATED_KEY.unpainted)
  assert.equal(candidate?.targetId, 'u1')
  assert.equal(pick(user({ unit_created: null }))?.message.key, 'guide_saved_popup')
})

test('right after creating, it shows even after an earlier popup, and nothing else does', () => {
  const justCreated = { ...device, pathname: '/units/u1', createdUnitId: 'u1', popupShownThisSession: true }
  assert.equal(pick(user(), justCreated)?.message.key, UNIT_CREATED_KEY.unpainted)
  assert.equal(pick(user({ unit_created: null }), justCreated), null)
  const muted = { message_family_suppressed_until: { unit_created: '2026-12-30T00:00:00Z' } }
  assert.equal(pick(user(muted), justCreated)?.message.key, UNIT_CREATED_KEY.unpainted)
})

test('in review it never shows for real', () => {
  const review = messages.map((m) => (m.message_family === 'unit_created' ? { ...m, status: 'review' as const } : m))
  assert.equal(pick(user(), device, review)?.message.key, 'guide_saved_popup')
})

test('{unit_count} fills in, with a fallback', () => {
  const message = popup(UNIT_CREATED_KEY.unpainted, 'unit_created', 2)
  assert.equal(renderMessage(message, 'u1', { unitCount: 4 }, false).title, 'Brilliant! 4 units ready and waiting')
  assert.equal(renderMessage(message, 'u1', {}, false).title, 'Brilliant! More units ready and waiting')
})

test('unit-created popups offer "Schedule instead" on that unit; others keep "Not now"', () => {
  const message = (key: string) =>
    ({ key, surface: 'popup', message_family: 'x', title: 't', body: 'b', cta_label: 'Go', cta_path: '/units/{unit_id}?tab=paint&autostart=1', image_path: null }) as unknown as EngagementMessage
  for (const key of Object.values(UNIT_CREATED_KEY)) {
    assert.deepEqual(renderMessage(message(key), 'u1', { unitId: 'u1' }, false).secondary, {
      label: 'Schedule instead',
      path: '/units/u1?tab=workflow&schedule=1',
    })
  }
  assert.equal(renderMessage(message('saved_guide_assign_popup'), 'u1', { unitId: 'u1' }, false).secondary, null)
  assert.equal(renderMessage(message(UNIT_CREATED_KEY.first), null, {}, false).secondary, null)
})
