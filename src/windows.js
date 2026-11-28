// A base's Desktop mode (BaseApp, README's Bases): the windows on its desktop, each a box { x, y, w, h, z } in the
// desktop's pixels by key ('t<id>' a table, 'r<key>' a row, 'sql' the base's SQL report, 'q:<path>' a table's own
// report). BaseApp makes one desk and provides it ('desk'); the windows (BaseApp's table windows, CardPopup and
// SqlDialog with a windowKey) take it. Nothing is kept: the desktop starts empty each time the base opens.
import { reactive, ref } from 'vue'

const MIN = { w: 320, h: 200 }
// Where windows start: right of the first column of icons, each one a step down and right of the one before.
const START = { x: 132, y: 20 }
const STEP = 30

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))

export function createDesk() {
  const el = ref(null)
  const wins = reactive({})
  // The highest z-index given: the window on top has it (a ref, so every window's look follows it).
  const top = ref(0)
  let opened = 0
  const bounds = () => ({ w: el.value?.clientWidth || innerWidth, h: el.value?.clientHeight || innerHeight })

  /** A box kept inside the desktop: no bigger than it, no part of it outside. */
  function fit(b) {
    const { w: W, h: H } = bounds()
    b.w = Math.round(clamp(b.w, Math.min(MIN.w, W), W))
    b.h = Math.round(clamp(b.h, Math.min(MIN.h, H), H))
    b.x = Math.round(clamp(b.x, 0, W - b.w))
    b.y = Math.round(clamp(b.y, 0, H - b.h))
  }

  const desk = {
    el,
    wins,
    has: (key) => key in wins,
    count: () => Object.keys(wins).length,
    /** The window key's box (made, at its size w × h, when it isn't open yet), on top. */
    open(key, { w, h }) {
      if (!wins[key]) {
        const { w: W, h: H } = bounds()
        const n = opened++ % 8
        // As big as asked, within the desktop past the icons; a later one kept inside by moving it back up and left.
        const b = { x: START.x + n * STEP, y: START.y + n * STEP, w: Math.min(w, W - START.x - 16), h: Math.min(h, H - START.y - 16), z: 0 }
        fit(b)
        wins[key] = b
      }
      desk.raise(key)
      return wins[key]
    },
    close(key) {
      delete wins[key]
      if (!Object.keys(wins).length) opened = 0
    },
    clear() {
      for (const k of Object.keys(wins)) delete wins[k]
      opened = 0
    },
    raise(key) {
      const b = wins[key]
      if (b && !(top.value && b.z === top.value)) b.z = ++top.value
    },
    /** Whether key is the window on top. */
    front: (key) => !!wins[key] && wins[key].z === top.value,
    /** The style that places key's window. */
    style(key) {
      const b = wins[key]
      return b ? { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, zIndex: b.z } : null
    },
    /** Every window kept inside the desktop (it was resized). */
    fitAll: () => Object.values(wins).forEach(fit),
    /**
     * A press on a window's title bar (edge 'move') or on one of its edges ('n', 'se'…): the window follows the
     * pointer until it is let go, inside the desktop, never smaller than MIN.
     */
    grab(e, key, edge = 'move') {
      const b = wins[key]
      if (!b || e.button !== 0) return
      e.preventDefault()
      desk.raise(key)
      const target = e.currentTarget
      target.setPointerCapture?.(e.pointerId)
      const from = { px: e.clientX, py: e.clientY, x: b.x, y: b.y, w: b.w, h: b.h }
      const move = (ev) => {
        const dx = ev.clientX - from.px
        const dy = ev.clientY - from.py
        const { w: W, h: H } = bounds()
        if (edge === 'move') {
          b.x = Math.round(clamp(from.x + dx, 0, W - b.w))
          b.y = Math.round(clamp(from.y + dy, 0, H - b.h))
          return
        }
        if (edge.includes('e')) b.w = Math.round(clamp(from.w + dx, MIN.w, W - from.x))
        if (edge.includes('s')) b.h = Math.round(clamp(from.h + dy, MIN.h, H - from.y))
        if (edge.includes('w')) {
          const x = clamp(from.x + dx, 0, from.x + from.w - MIN.w)
          b.w = Math.round(from.w + from.x - x)
          b.x = Math.round(x)
        }
        if (edge.includes('n')) {
          const y = clamp(from.y + dy, 0, from.y + from.h - MIN.h)
          b.h = Math.round(from.h + from.y - y)
          b.y = Math.round(y)
        }
      }
      const done = () => {
        target.removeEventListener('pointermove', move)
        target.removeEventListener('pointerup', done)
        target.removeEventListener('pointercancel', done)
        document.documentElement.classList.remove('desk-dragging')
      }
      document.documentElement.classList.add('desk-dragging')
      target.addEventListener('pointermove', move)
      target.addEventListener('pointerup', done)
      target.addEventListener('pointercancel', done)
    },
  }
  return desk
}

/** Whether Esc pressed in a window should close it: nothing else took it (a menu, an editor, a dialog over it). */
export function escCloses(e) {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return false
  const t = e.target
  if (!t?.isConnected || t.closest?.('input, textarea, select, [contenteditable], [role="menu"], dialog:not([data-window])')) return false
  return !document.querySelector('dialog:modal')
}

/**
 * Where the report at index is after one moved from → to (to null: deleted) in its list, which a report window
 * open beside the list's menu follows; null when it was the one deleted.
 */
export function followIndex(index, from, to = null) {
  if (index === null || index === undefined) return index
  if (index === from) return to
  const after = index > from ? index - 1 : index
  return to !== null && after >= to ? after + 1 : after
}
