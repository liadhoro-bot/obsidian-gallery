import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatReminderLead,
  isReminderDue,
  parseReminderMinutes,
  splitReminderMinutes,
  storedReminderMinutes,
  toReminderMinutes,
} from '../lib/sessions/reminder-lead'
import { listDevices, pushDeviceName } from '../lib/push/push-reach'

const at = (time: string) => Date.parse(`2026-12-16T${time}Z`)

test('lead times are kept between a minute and a day', () => {
  assert.equal(parseReminderMinutes('13'), 13)
  assert.equal(parseReminderMinutes(73), 73)
  assert.equal(parseReminderMinutes(99999), 1440)
  for (const bad of [null, undefined, '', 'soon', 0, -5]) assert.equal(parseReminderMinutes(bad), null)
})

test('every wheel position survives saving and reopening', () => {
  for (let total = 1; total <= 1440; total += 1) {
    const { hours, minutes } = splitReminderMinutes(parseReminderMinutes(total)!)
    assert.equal(toReminderMinutes(hours, minutes), total)
  }
  assert.equal(toReminderMinutes(0, 0), 5)
  assert.equal(toReminderMinutes(24, 30), 1440)
})

test('older sessions fall back to their saved hours', () => {
  assert.equal(storedReminderMinutes({ reminder_hours_before: 6 }), 360)
  assert.equal(storedReminderMinutes({ reminder_hours_before: 6, reminder_minutes_before: 10 }), 10)
  assert.equal(storedReminderMinutes({}), 60)
})

test('a reminder goes out on the run closest to its time', () => {
  const start = at('19:30:00')
  assert.equal(isReminderDue(start, 13, at('19:16:02')), false)
  assert.equal(isReminderDue(start, 13, at('19:17:02')), true)
  assert.equal(isReminderDue(start, 1, at('19:29:02')), true)
  assert.equal(isReminderDue(start, 1, at('19:30:02')), false)
})

test('labels', () => {
  assert.equal(formatReminderLead(60), '1 hour')
  assert.equal(formatReminderLead(13), '13 minutes')
  assert.equal(formatReminderLead(1), '1 minute')
  assert.equal(formatReminderLead(73), '1 hour 13 minutes')
  assert.equal(pushDeviceName('Mozilla/5.0 (Linux; Android 14; K) Chrome/140 Mobile Safari/537.36'), 'Android phone')
  assert.equal(pushDeviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows computer')
  assert.equal(listDevices(['iPhone', 'iPhone', 'Mac']), 'your iPhone and Mac')
})
