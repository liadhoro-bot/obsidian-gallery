'use client'

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import styles from './session-reminder-field.module.css'

// Must match .wheelRow's height.
const ROW = 44

const pad = (value: number) => String(value).padStart(2, '0')

/** One scrolling column of a phone-style timer: 00 up to max. */
export default function TimerWheel({ label, value, max, onChange, disabled }: {
  label: string
  value: number
  max: number
  onChange: (value: number) => void
  disabled?: boolean
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const settleTimer = useRef(0)
  const drag = useRef<{ y: number; top: number; moved: boolean } | null>(null)
  const [shown, setShown] = useState(value)

  const clamp = (next: number) => Math.min(max, Math.max(0, next))

  // Opens on the saved number, and follows when the other wheel changes it.
  useLayoutEffect(() => {
    const list = listRef.current
    if (list && Math.round(list.scrollTop / ROW) !== value) list.scrollTop = value * ROW
  }, [value])
  useEffect(() => () => window.clearTimeout(settleTimer.current), [])

  function settle() {
    const list = listRef.current
    if (!list || drag.current) return
    const next = clamp(Math.round(list.scrollTop / ROW))
    if (next !== value) onChange(next)
  }

  function onScroll() {
    const list = listRef.current
    if (!list) return
    setShown(clamp(Math.round(list.scrollTop / ROW)))
    window.clearTimeout(settleTimer.current)
    settleTimer.current = window.setTimeout(settle, 100)
  }

  function goTo(next: number) {
    listRef.current?.scrollTo({ top: clamp(next) * ROW, behavior: 'smooth' })
  }

  function onKeyDown(event: KeyboardEvent) {
    const next = {
      ArrowUp: value + 1,
      ArrowDown: value - 1,
      PageUp: value + 10,
      PageDown: value - 10,
      Home: 0,
      End: max,
    }[event.key]
    if (next === undefined || disabled) return
    event.preventDefault()
    if (clamp(next) !== value) onChange(clamp(next))
  }

  // Touch scrolls by itself; a mouse needs help to drag the wheel.
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || disabled) return
    drag.current = { y: event.clientY, top: event.currentTarget.scrollTop, moved: false }
    // Keep following a quick drag that leaves the wheel.
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start) return
    const distance = event.clientY - start.y
    if (!start.moved && Math.abs(distance) < 4) return
    if (!start.moved) {
      start.moved = true
      event.currentTarget.dataset.dragging = 'true'
    }
    event.currentTarget.scrollTop = start.top - distance
  }
  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start) return
    drag.current = null
    const list = event.currentTarget
    delete list.dataset.dragging
    if (start.moved) {
      goTo(Math.round(list.scrollTop / ROW))
      settle()
    } else if (event.type === 'pointerup') {
      // A plain click picks the number under the pointer.
      const row = Math.floor((event.clientY - list.getBoundingClientRect().top) / ROW) - 1
      if (row) goTo(Math.round(list.scrollTop / ROW) + row)
    }
  }

  return (
    <div className={styles.wheelColumn}>
      <span className={styles.wheelLabel} aria-hidden="true">{label}</span>
      <div
        ref={listRef}
        className={styles.wheel}
        role="spinbutton"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} before the session`}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-disabled={disabled}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {Array.from({ length: max + 1 }, (_, number) => (
          <span key={number} className={styles.wheelRow} data-active={number === shown} aria-hidden="true">
            {pad(number)}
          </span>
        ))}
      </div>
    </div>
  )
}
