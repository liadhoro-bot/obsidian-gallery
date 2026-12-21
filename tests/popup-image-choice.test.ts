import assert from 'node:assert/strict'
import test from 'node:test'
import { renderMessage } from '../lib/engage/candidates'
import {
  encodeImageChoice,
  isValidImageChoice,
  parseImageChoice,
  popupImageOf,
  usesUnitPhoto,
} from '../lib/engage/popup-images'
import type { EngagementMessage } from '../lib/engage/types'

const popup = (image_path: string | null) =>
  ({
    key: 'unit_created_first_popup',
    surface: 'popup',
    message_family: 'unit_created',
    title: 't',
    body: 'b',
    cta_label: 'Go',
    cta_path: '/units/{unit_id}',
    image_path,
  }) as unknown as EngagementMessage
const PHOTO = 'https://example.supabase.co/storage/v1/render/image/public/unit.jpg'
const LIB = '/onboarding/first-project-bg.jpeg'

test('the stored choice round-trips', () => {
  for (const choice of [
    { useUnitPhoto: false, fallback: null },
    { useUnitPhoto: false, fallback: LIB },
    { useUnitPhoto: true, fallback: null },
    { useUnitPhoto: true, fallback: LIB },
  ]) {
    assert.deepEqual(parseImageChoice(encodeImageChoice(choice)), choice)
  }
  assert.equal(encodeImageChoice({ useUnitPhoto: false, fallback: LIB }), LIB)
})

test('the unit photo shows when the unit has one, else the fallback', () => {
  assert.equal(popupImageOf(popup(`unit:${LIB}`), PHOTO), PHOTO)
  assert.equal(popupImageOf(popup(`unit:${LIB}`), null), LIB)
  assert.equal(popupImageOf(popup('unit:'), null), null)
  assert.equal(popupImageOf(popup(LIB), PHOTO), LIB)
  assert.equal(renderMessage(popup(`unit:${LIB}`), 'u1', { unitId: 'u1', unitPhoto: PHOTO }, false).image, PHOTO)
  assert.equal(usesUnitPhoto(popup(`unit:${LIB}`)), true)
  assert.equal(usesUnitPhoto(popup(LIB)), false)
})

test('only library photos are accepted as the fallback', () => {
  assert.equal(isValidImageChoice(`unit:${LIB}`), true)
  assert.equal(isValidImageChoice('unit:'), true)
  assert.equal(isValidImageChoice('unit:https://evil.example/x.jpg'), false)
  assert.equal(isValidImageChoice('https://evil.example/x.jpg'), false)
})
