'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

// Press-and-hold drag for the Bitz Box cards, like sticky notes: a mouse drags
// once it moves a few pixels, a finger after holding still for a moment (so
// a normal swipe still scrolls). While a card is dragged the others make room
// for it; the new order is handed to onDrop when it is let go.

const HOLD_MS = 380
const MOUSE_SLOP = 6
const TOUCH_SLOP = 10
const EDGE = 72

type Pending = { key: string; pointerId: number; type: string; x: number; y: number; timer: number | null }
type Active = { key: string; pointerId: number; grabX: number; grabY: number; x: number; y: number; lastTarget: string | null }

// Starts a card where it was and lets it glide to its new slot.
function slide(node: HTMLElement, dx: number, dy: number) {
  node.style.transition = 'none'
  node.style.transform = `translate(${dx}px, ${dy}px)`
  void node.offsetWidth
  node.style.transition = 'transform 180ms ease'
  node.style.transform = ''
}

function scrollParent(node: HTMLElement | null): HTMLElement {
  let current = node?.parentElement ?? null
  while (current && current !== document.body) {
    const style = getComputedStyle(current)
    if (/(auto|scroll)/.test(style.overflowY) && current.scrollHeight > current.clientHeight) return current
    current = current.parentElement
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement
}

export function useCardDrag({
  keys,
  onReorder,
  onDrop,
  onStart,
}: {
  // The visible cards, top first.
  keys: string[]
  onReorder: (keys: string[]) => void
  onDrop: (keys: string[]) => void
  onStart?: () => void
}) {
  const nodes = useRef(new Map<string, HTMLElement>())
  const pending = useRef<Pending | null>(null)
  const active = useRef<Active | null>(null)
  const keysRef = useRef(keys)
  const before = useRef<Map<string, DOMRect> | null>(null)
  const scroller = useRef<HTMLElement | null>(null)
  const frame = useRef<number | null>(null)
  const callbacks = useRef({ onReorder, onDrop, onStart })
  const [dragKey, setDragKey] = useState<string | null>(null)

  useEffect(() => {
    keysRef.current = keys
    callbacks.current = { onReorder, onDrop, onStart }
  })

  // Puts the dragged card under the finger, wherever its slot is now.
  const place = useCallback(() => {
    const drag = active.current
    if (!drag) return
    const node = nodes.current.get(drag.key)
    if (!node) return
    node.style.transition = 'none'
    node.style.transform = ''
    const slot = node.getBoundingClientRect()
    node.style.transform = `translate(${drag.x - drag.grabX - slot.left}px, ${drag.y - drag.grabY - slot.top}px) scale(1.04)`
  }, [])

  // After the others move, slide them from where they were (FLIP).
  useLayoutEffect(() => {
    const old = before.current
    before.current = null
    if (active.current) place()
    if (!old) return
    for (const [key, node] of nodes.current) {
      if (key === active.current?.key) continue
      const was = old.get(key)
      if (!was) continue
      const now = node.getBoundingClientRect()
      const dx = was.left - now.left
      const dy = was.top - now.top
      if (!dx && !dy) continue
      slide(node, dx, dy)
    }
  }, [keys, place])

  const hitTest = useCallback(() => {
    const drag = active.current
    if (!drag) return
    let over: string | null = null
    for (const [key, node] of nodes.current) {
      if (key === drag.key || !keysRef.current.includes(key)) continue
      const rect = node.getBoundingClientRect()
      if (drag.x >= rect.left && drag.x <= rect.right && drag.y >= rect.top && drag.y <= rect.bottom) {
        over = key
        break
      }
    }
    // Swapping can leave the finger over the card that just moved aside;
    // wait until it leaves that card before swapping again.
    if (!over || over === drag.lastTarget) {
      if (over !== drag.lastTarget) drag.lastTarget = null
      return
    }
    drag.lastTarget = over
    const list = keysRef.current.filter((key) => key !== drag.key)
    const at = keysRef.current.indexOf(over)
    const from = keysRef.current.indexOf(drag.key)
    const index = list.indexOf(over) + (from < at ? 1 : 0)
    list.splice(index, 0, drag.key)
    const snapshot = new Map<string, DOMRect>()
    for (const [key, node] of nodes.current) if (key !== drag.key) snapshot.set(key, node.getBoundingClientRect())
    before.current = snapshot
    callbacks.current.onReorder(list)
  }, [])

  // Scrolls while the card is held near the top or bottom edge.
  const autoScrollRef = useRef<() => void>(() => {})
  const autoScroll = useCallback(() => {
    frame.current = null
    const drag = active.current
    if (!drag) return
    const box = scroller.current
    if (!box) return
    const top = box === document.scrollingElement ? 0 : box.getBoundingClientRect().top
    const bottom = box === document.scrollingElement ? window.innerHeight : box.getBoundingClientRect().bottom
    const speed = drag.y < top + EDGE ? -Math.ceil((top + EDGE - drag.y) / 6) : drag.y > bottom - EDGE ? Math.ceil((drag.y - bottom + EDGE) / 6) : 0
    if (!speed) return
    box.scrollTop += speed
    place()
    hitTest()
    frame.current = requestAnimationFrame(() => autoScrollRef.current())
  }, [hitTest, place])
  useEffect(() => {
    autoScrollRef.current = autoScroll
  }, [autoScroll])

  const begin = useCallback(() => {
    const start = pending.current
    if (!start) return
    if (start.timer) window.clearTimeout(start.timer)
    pending.current = null
    const node = nodes.current.get(start.key)
    if (!node) return
    const rect = node.getBoundingClientRect()
    active.current = { key: start.key, pointerId: start.pointerId, grabX: start.x - rect.left, grabY: start.y - rect.top, x: start.x, y: start.y, lastTarget: null }
    scroller.current = scrollParent(node)
    document.body.style.userSelect = 'none'
    navigator.vibrate?.(15)
    setDragKey(start.key)
    callbacks.current.onStart?.()
    place()
  }, [place])

  const finish = useCallback(
    (dropped: boolean) => {
      if (pending.current?.timer) window.clearTimeout(pending.current.timer)
      pending.current = null
      const drag = active.current
      if (!drag) return
      active.current = null
      if (frame.current) cancelAnimationFrame(frame.current)
      frame.current = null
      document.body.style.userSelect = ''
      const node = nodes.current.get(drag.key)
      if (node) {
        node.style.transition = 'transform 160ms ease'
        node.style.transform = ''
      }
      setDragKey(null)
      // The click that ends a drag must not open the card.
      const swallow = (event: MouseEvent) => {
        event.preventDefault()
        event.stopPropagation()
      }
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50)
      if (dropped) callbacks.current.onDrop(keysRef.current)
    },
    []
  )

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const start = pending.current
      if (start && event.pointerId === start.pointerId) {
        const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y)
        if (start.type === 'mouse') {
          if (moved > MOUSE_SLOP) begin()
        } else if (moved > TOUCH_SLOP) {
          // A swipe, not a hold: let the page scroll.
          if (start.timer) window.clearTimeout(start.timer)
          pending.current = null
        }
      }
      const drag = active.current
      if (!drag || event.pointerId !== drag.pointerId) return
      drag.x = event.clientX
      drag.y = event.clientY
      place()
      hitTest()
      if (!frame.current) frame.current = requestAnimationFrame(autoScroll)
    }
    const up = (event: PointerEvent) => {
      if (pending.current && event.pointerId === pending.current.pointerId) {
        if (pending.current.timer) window.clearTimeout(pending.current.timer)
        pending.current = null
      }
      if (active.current && event.pointerId === active.current.pointerId) finish(event.type === 'pointerup')
    }
    // Once a card is held, the finger moves the card instead of the page.
    const touchMove = (event: TouchEvent) => {
      if (active.current) event.preventDefault()
    }
    const menu = (event: Event) => {
      if (active.current || pending.current) event.preventDefault()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    document.addEventListener('touchmove', touchMove, { passive: false })
    window.addEventListener('contextmenu', menu)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      document.removeEventListener('touchmove', touchMove)
      window.removeEventListener('contextmenu', menu)
    }
  }, [autoScroll, begin, finish, hitTest, place])

  // Spread onto each card.
  const cardProps = useCallback(
    (key: string) => ({
      ref: (node: HTMLElement | null) => {
        if (node) nodes.current.set(key, node)
        else nodes.current.delete(key)
      },
      onPointerDown: (event: React.PointerEvent) => {
        if (event.button !== 0 || active.current) return
        if ((event.target as Element).closest('[data-card-menu], [data-no-drag]')) return
        const start: Pending = { key, pointerId: event.pointerId, type: event.pointerType, x: event.clientX, y: event.clientY, timer: null }
        if (event.pointerType !== 'mouse') start.timer = window.setTimeout(begin, HOLD_MS)
        pending.current = start
      },
      onDragStart: (event: React.DragEvent) => event.preventDefault(),
    }),
    [begin]
  )

  return { dragKey, cardProps }
}
