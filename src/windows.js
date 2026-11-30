// A base's Desktop mode (BaseApp, README's Bases): the windows on its desktop, each a box { x, y, w, h, z } in the
// desktop's pixels, with min (minimized: a bar on the desktop's dock, minAt its place in line there), max (maximized:
// it fills the desktop above the dock, its box kept for Restore) and its bar's title and icon, by key ('t<id>' a table, 'r<key>' a row, 'sql' the base's SQL report, 'q:<path>' a table's own
// report, 'b<n>' an app a Button field opened, 'files' Server files, 'n:<path>' a notepad, 'f<id>' a file Server files opened that
// isn't one of the base's tables). BaseApp makes one desk and provides it ('desk'); the windows (BaseApp's table windows, CardPopup and
// SqlDialog with a windowKey, NotepadWindow) take it. Nothing is kept: the desktop starts empty each time the base opens.
// The Server files page has a desk of its own for its notepads (FileManager, Notepads).
import { nextTick, reactive, ref } from 'vue'

const MIN = { w: 320, h: 200 }
// Where windows start: right of the first column of icons, each one a step down and right of the one before.
const START = { x: 132, y: 20 }
const STEP = 30
// Each window is left room for this many steps of the cascade, so the next ones still show their title bars.
const STEPS = 2

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))

export function createDesk() {
  const el = ref(null)
  const wins = reactive({})
  // The highest z-index given: the window on top has it (a ref, so every window's look follows it).
  const top = ref(0)
  let opened = 0
  let minimized = 0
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
    /**
     * The window key's box (made when it isn't open yet), on top; a minimized one stays so. It is w × h, or with fill
     * that share of the desktop past the icons when bigger (w × h its floor), within the desktop past the icons and
     * leaving room for the next ones' steps down and right; those go back to the first place once the next step
     * would leave the desktop. start: where the cascade starts instead (a popup layer's, without icons).
     */
    open(key, { w, h, fill = 0, start = START }) {
      if (!wins[key]) {
        const { w: W, h: H } = bounds()
        const room = { w: W - start.x - 16, h: H - start.y - 16 }
        const bw = Math.min(Math.max(w, (W - START.x) * fill), room.w - STEPS * STEP)
        const bh = Math.min(Math.max(h, H * fill), room.h - STEPS * STEP)
        const places = clamp(Math.floor(Math.min(room.w - bw, room.h - bh) / STEP) + 1, 1, 8)
        const n = opened++ % places
        const b = { x: start.x + n * STEP, y: start.y + n * STEP, w: bw, h: bh, z: 0, min: false, max: false, minAt: 0, title: '', icon: '' }
        // Never smaller than MIN (a small desktop): kept inside by moving it back up and left.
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
    /** The window's element (each window has data-win set to its key). */
    elOf: (key) => el.value?.querySelector(`[data-win="${CSS.escape(key)}"]`) ?? null,
    /** Its bar's title and icon (a BaseIcon name), for when it is minimized. */
    label(key, title, icon) {
      const b = wins[key]
      if (b) Object.assign(b, { title, icon })
    },
    /** Whether key's window shows: open and not minimized. */
    visible: (key) => !!wins[key] && !wins[key].min,
    /** The minimized windows' keys, in the order they were minimized (the first one at the dock's right end). */
    docked: () => Object.keys(wins).filter((k) => wins[k].min).sort((a, b) => wins[a].minAt - wins[b].minAt),
    /** Minimize key's window: what is being edited in it settles, and the focus goes to the window under it, or the desktop. */
    minimize(key) {
      const b = wins[key]
      if (!b || b.min) return
      if (desk.elOf(key)?.contains(document.activeElement)) document.activeElement.blur()
      b.min = true
      b.minAt = ++minimized
      const next = Object.keys(wins).filter((k) => !wins[k].min).sort((a, c) => wins[c].z - wins[a].z)[0]
      if (next) desk.raise(next)
      nextTick(() => (next ? desk.elOf(next) : el.value)?.focus({ preventScroll: true }))
    },
    /** Shown again (its bar, its table's icon, its row or report opened again): as it was, maximized too, on top and focused. */
    restore(key) {
      const b = wins[key]
      if (!b) return
      const was = b.min
      b.min = false
      desk.raise(key)
      if (was) nextTick(() => desk.elOf(key)?.focus({ preventScroll: true }))
    },
    /** Maximize key's window, or put it back in its box. */
    toggleMax(key) {
      const b = wins[key]
      if (!b) return
      b.max = !b.max
      desk.raise(key)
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
      if (!b) return null
      if (b.min) return { display: 'none' }
      // Maximized: the whole desktop but the dock's rows of bars (--dock-h, set by BaseApp), as the desktop resizes too.
      if (b.max) return { left: 0, top: 0, width: '100%', height: 'calc(100% - var(--dock-h, 0px))', zIndex: b.z }
      return { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, zIndex: b.z }
    },
    /** Every window kept inside the desktop (it was resized). */
    fitAll: () => Object.values(wins).forEach(fit),
    /**
     * A press on a window's title bar (edge 'move') or on one of its edges ('n', 'se'…): the window follows the
     * pointer until it is let go, inside the desktop, never smaller than MIN. A maximized one stays put.
     */
    grab(e, key, edge = 'move') {
      const b = wins[key]
      if (!b || e.button !== 0 || b.max) return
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
