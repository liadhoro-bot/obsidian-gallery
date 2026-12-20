import assert from 'node:assert/strict'
import test from 'node:test'
import { pendingRewards, type RewardDelivery, type RewardEvent } from '../lib/engage/guide-reward-rules'

const HOUR = 60 * 60 * 1000
const now = Date.parse('2026-12-20T12:00:00Z')
const ago = (hours: number) => now - hours * HOUR
const save = (recipeId: string, hours: number): RewardEvent => ({ kind: 'save', recipeId, at: ago(hours) })
const like = (recipeId: string, hours: number): RewardEvent => ({ kind: 'like', recipeId, at: ago(hours) })
const told = (key: string, recipeId: string, hours: number, status = 'sent'): RewardDelivery => ({
  key,
  status,
  recipeId,
  at: ago(hours),
})

test('a like and a save with no push are both waiting', () => {
  assert.deepEqual(pendingRewards([like('a', 5), save('a', 5)], [], now), { save: 'a', like: 'a' })
})

test('a received push leaves no popup', () => {
  assert.deepEqual(pendingRewards([save('a', 5)], [told('guide_saved_push', 'a', 5)], now), { save: null, like: null })
  assert.deepEqual(pendingRewards([like('a', 5)], [told('guide_liked_push', 'a', 5)], now), { save: null, like: null })
})

test('a save push speaks for the like, a like push does not speak for a save', () => {
  assert.deepEqual(pendingRewards([like('a', 5), save('a', 5)], [told('guide_saved_push', 'a', 5)], now), {
    save: null,
    like: null,
  })
  assert.deepEqual(pendingRewards([like('a', 5), save('a', 4)], [told('guide_liked_push', 'a', 5)], now), {
    save: 'a',
    like: null,
  })
})

test('a push that failed, or was about another guide, still leaves the popup', () => {
  assert.equal(pendingRewards([save('a', 5)], [told('guide_saved_push', 'a', 5, 'failed')], now).save, 'a')
  assert.equal(pendingRewards([save('a', 5)], [told('guide_saved_push', 'b', 5)], now).save, 'a')
})

test('a shown popup covers everything before it, nothing after', () => {
  const shown = told('guide_saved_popup', 'a', 3, 'shown')
  assert.deepEqual(pendingRewards([save('a', 5), like('b', 5)], [shown], now), { save: null, like: null })
  assert.equal(pendingRewards([save('a', 5), save('b', 1)], [shown], now).save, 'b')
})

test('a second save held back by the daily push limit is not brought up, a later one is', () => {
  const push = told('guide_saved_push', 'a', 50)
  assert.equal(pendingRewards([save('a', 40)], [push], now).save, null)
  assert.equal(pendingRewards([save('a', 10)], [push], now).save, 'a')
})

test('old events are dropped and the newest guide wins', () => {
  assert.equal(pendingRewards([save('a', 15 * 24)], [], now).save, null)
  assert.equal(pendingRewards([save('a', 9), save('b', 2)], [], now).save, 'b')
})
