// Pointer drags that work the same with a mouse, a pen or a finger.
//
// Call pointerDrag(e, options) from a pointerdown. Nothing happens until the
// drag starts: after the pointer has gone `threshold` pixels, or, with
// `hold`, once it has been held still that many milliseconds (a long press,
// for touch on things that also scroll). Then start() runs, move(x, y) on
// every move, and end(x, y) on release; cancel() runs instead when the drag
// never started, is cancelled by the browser, or Escape is pressed.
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
    if (ev.key === 'Escape') finish(false)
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
