import test from 'node:test'
import assert from 'node:assert/strict'
import { articleFields, clearBackup, mergeFields, readBackup, sameFields, writeBackup } from '../app/community/newsroom/editor-backup'

const store = new Map<string, string>()
Object.assign(globalThis, {
  window: {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  },
})

const saved = articleFields(null, '')

test('unsaved text comes back for the same article only', () => {
  const fields = mergeFields(saved, [['summary', 'My words'], ['unknown', 'x']])
  assert.ok(writeBackup('a', { fields, baseUpdatedAt: 't1', hadNewImage: false }))
  const backup = readBackup('a', saved)
  assert.equal(backup?.fields.summary, 'My words')
  assert.equal(backup?.baseUpdatedAt, 't1')
  assert.ok(!('unknown' in fields))
  assert.equal(readBackup('b', saved), null)
  clearBackup('a')
  assert.equal(readBackup('a', saved), null)
})

test('a copy identical to the saved article, or a broken one, is ignored', () => {
  const article = mergeFields(saved, [['summary', 'One\nTwo']])
  const copy = mergeFields(saved, [['summary', 'One\r\nTwo']])
  assert.ok(sameFields(article, copy))
  writeBackup('a', { fields: copy, baseUpdatedAt: null, hadNewImage: false })
  assert.equal(readBackup('a', article), null)
  store.set('og-newsroom-unsaved:a', '{broken')
  assert.equal(readBackup('a', saved), null)
})
