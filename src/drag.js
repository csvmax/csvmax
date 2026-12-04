// Pointer drags that work the same with a mouse, a pen or a finger.
//
// Call pointerDrag(e, options) from a pointerdown. Nothing happens until the
// drag starts: after the pointer has gone `threshold` pixels, or, with
// `hold`, once it has been held still that many milliseconds (a long press,
// for touch on things that also scroll). Then start() runs, move(x, y) on
// every move, and end(x, y) on release; cancel() runs instead when the drag
// never started, is canceled by the browser, or Escape is pressed.
//
// For touch, the element that starts the drag needs `touch-action: none` when
// it should drag at once (a grip); otherwise the browser scrolls and cancels
// the drag. With `hold`, scrolling still works: moving before the hold ends
// lets the browser scroll, and once the hold has started a drag, scrolling is
// blocked until release.
//
// `scroller` (an element, or a function returning one) scrolls up or down
// while the pointer is held near its top or bottom edge; move() runs again
// after each step so the drop target can follow.

/** Whether the main pointer can't hover (a touch screen): show handles that otherwise appear on hover. */
export const coarsePointer = () => matchMedia('(hover: none)').matches

export function pointerDrag(e, { threshold = 4, hold = 0, scroller = null, start, move, end, cancel } = {}) {
  const id = e.pointerId
  const x0 = e.clientX
  const y0 = e.clientY
  let x = x0
  let y = y0
  let started = false
  let done = false
  let timer = 0
  let raf = 0

  const begin = () => {
    if (started || done) return
    started = true
    clearTimeout(timer)
    start?.(x, y)
    move?.(x, y)
    const el = typeof scroller === 'function' ? scroller() : scroller
    if (el) {
      const tick = () => {
        if (done) return
        const r = el.getBoundingClientRect()
        const edge = 40
        const dy = y < r.top + edge ? y - r.top - edge : y > r.bottom - edge ? y - r.bottom + edge : 0
        if (dy) {
          const before = el.scrollTop
          el.scrollTop += Math.max(-24, Math.min(24, Math.round(dy / 3)))
          if (el.scrollTop !== before) move?.(x, y)
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
  }

  const onMove = (ev) => {
    if (ev.pointerId !== id) return
    x = ev.clientX
    y = ev.clientY
    if (started) return move?.(x, y)
    const far = Math.hypot(x - x0, y - y0) >= threshold
    // With a hold, moving first means the user meant to scroll or select instead.
    if (far) hold ? finish(false) : begin()
  }
  const onUp = (ev) => {
    if (ev.pointerId === id) finish(started)
  }
  const onCancel = (ev) => {
    if (ev.pointerId === id) finish(false)
  }
  const onKey = (ev) => {
    if (ev.key !== 'Escape') return
    // Esc during a drag only cancels it: it doesn't also close the window or menu the drag is in.
    if (started) {
      ev.preventDefault()
      ev.stopImmediatePropagation()
    }
    finish(false)
  }
  // Once a touch drag has started, the page mustn't scroll under it.
  const onTouchMove = (ev) => {
    if (started) ev.preventDefault()
  }

  function finish(drop) {
    if (done) return
    done = true
    clearTimeout(timer)
    cancelAnimationFrame(raf)
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', onUp)
    document.removeEventListener('pointercancel', onCancel)
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('touchmove', onTouchMove)
    if (drop) end?.(x, y)
    else cancel?.(started)
  }

  document.addEventListener('pointermove', onMove)
  document.addEventListener('pointerup', onUp)
  document.addEventListener('pointercancel', onCancel)
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('touchmove', onTouchMove, { passive: false })
  if (hold) timer = setTimeout(begin, hold)

  return { cancel: () => finish(false) }
}

/**
 * Drag item to another place among items() (itself included), in their order: a row of tabs (vertical false) or a
 * list of icons laid out in columns (vertical true). The item is dimmed and a copy follows the pointer; a bar shows
 * where it would land: before or after the item nearest the pointer, so it never leaves its list. drop(from, to)
 * runs on release when the place changed, with indexes in items(). A press that never moves past the threshold
 * stays a click; the click a drag's release would make is swallowed. Esc cancels (pointerDrag).
 */
export function listDrag(e, { item, items, vertical = false, drop }) {
  if (e.button !== 0) return null
  let ghost = null
  let bar = null
  let dx = 0
  let dy = 0
  let gap = -1
  const tidy = () => {
    ghost?.remove()
    bar?.remove()
    item.classList.remove('list-dragged')
    document.body.classList.remove('list-dragging')
  }
  const swallowClick = () => {
    const stop = (ev) => {
      ev.stopPropagation()
      ev.preventDefault()
    }
    window.addEventListener('click', stop, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }))
  }
  return pointerDrag(e, {
    threshold: e.pointerType === 'touch' ? 8 : 5,
    start(x, y) {
      const r = item.getBoundingClientRect()
      dx = x - r.left
      dy = y - r.top
      ghost = item.cloneNode(true)
      ghost.classList.remove('on', 'open')
      ghost.classList.add('list-ghost')
      ghost.removeAttribute('id')
      ghost.style.width = `${r.width}px`
      ghost.style.height = `${r.height}px`
      bar = document.createElement('div')
      bar.className = `drop-bar ${vertical ? 'across' : 'upright'}`
      document.body.append(ghost, bar)
      item.classList.add('list-dragged')
      document.body.classList.add('list-dragging')
    },
    move(x, y) {
      ghost.style.left = `${x - dx}px`
      ghost.style.top = `${y - dy}px`
      // The item nearest the pointer, and which half of it the pointer is over.
      const els = items()
      let best = 0
      let far = Infinity
      els.forEach((el, i) => {
        const r = el.getBoundingClientRect()
        const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))
        if (d < far) [best, far] = [i, d]
      })
      const r = els[best].getBoundingClientRect()
      const after = vertical ? y > r.top + r.height / 2 : x > r.left + r.width / 2
      gap = best + (after ? 1 : 0)
      // In the 4 px between two items.
      if (vertical) Object.assign(bar.style, { left: `${r.left}px`, top: `${(after ? r.bottom + 2 : r.top - 2) - 2}px`, width: `${r.width}px` })
      else Object.assign(bar.style, { left: `${(after ? r.right + 2 : r.left - 2) - 2}px`, top: `${r.top}px`, height: `${r.height}px` })
    },
    end() {
      tidy()
      swallowClick()
      const from = items().indexOf(item)
      const to = gap > from ? gap - 1 : gap
      if (from >= 0 && to >= 0 && to !== from) drop(from, to)
    },
    cancel(started) {
      tidy()
      if (started) swallowClick()
    },
  })
}
