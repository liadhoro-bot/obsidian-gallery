import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { isFirstSignIn } from '../utils/analytics/first-sign-in'
import { hasEventLabel, labelEvent } from '../utils/analytics/labels'

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(full)
    return /\.tsx?$/.test(entry.name) ? [full] : []
  })
}

// Any quoted key in a capture call, including both sides of a ternary.
function trackedKeys(source: string) {
  const keys = new Set<string>()
  for (const call of source.matchAll(/capture(?:PostHog|ServerEvent)?\(/g)) {
    const rest = source.slice(call.index + call[0].length, call.index + 500)
    const isServer = call[0].startsWith('captureServer')
    const name = isServer
      ? rest.match(/event:([\s\S]*?)(?:,\s*\n|,\s*properties|\n\s*\})/)?.[1]
      : rest.match(/^([\s\S]*?)(?:,|\))/)?.[1]
    for (const key of (name ?? '').matchAll(/'([a-z]+(?:_[a-z]+)+)'/g)) keys.add(key[1])
  }
  return keys
}

test('every tracked event has a plain-English label', () => {
  const keys = new Set<string>()
  for (const dir of ['app', 'components', 'lib', 'utils']) {
    for (const file of sourceFiles(dir)) {
      for (const key of trackedKeys(readFileSync(file, 'utf8'))) keys.add(key)
    }
  }
  keys.delete('bitz_box') // compared against, not an event
  assert.ok(keys.size > 110, `only found ${keys.size} events`)
  assert.deepEqual([...keys].filter((key) => !hasEventLabel(key) && key !== 'screen_viewed'), [])
})

test('labels say what happened and keep the key', () => {
  const { event, properties } = labelEvent('session_stopped', { unit_name: 'Intercessors', duration_seconds: 2700 })
  assert.equal(event, 'Finished a painting session')
  assert.equal(properties.event_key, 'session_stopped')
  assert.equal(properties.detail, 'Intercessors · 45 min')
  assert.equal(properties.journey, true)
})

test('app openings name the way in, without record ids', () => {
  const { event, properties } = labelEvent('app_opened', {
    entry_point: 'push',
    push_tag: 'session-reminder-3f2a1b4c-1111-2222-3333-444455556666',
  })
  assert.equal(event, 'Opened app from a notification')
  assert.equal(properties.detail, 'session reminder')
})

test('screen views name the screen, unknown paths share one name', () => {
  assert.equal(labelEvent('screen_viewed', { screen: 'Dashboard', area: 'Home' }).event, 'Viewed Dashboard')
  assert.equal(labelEvent('screen_viewed', { screen: 'Other: /wp-admin', area: 'Other' }).event, 'Viewed another page')
})

test("PostHog's own events are untouched and noise is left out of the journey", () => {
  assert.deepEqual(labelEvent('$pageview', { a: 1 }), { event: '$pageview', properties: { a: 1 } })
  assert.equal(labelEvent('ra_impression').properties.journey, false)
  assert.equal(labelEvent('brand_new_thing').event, 'Brand new thing')
})

test('a sign-up is a sign-in on a just-confirmed account', () => {
  const now = new Date().toISOString()
  assert.equal(isFirstSignIn({ email_confirmed_at: now, created_at: now }), true)
  assert.equal(isFirstSignIn({ email_confirmed_at: '2026-01-01T00:00:00Z', created_at: now }), false)
})
