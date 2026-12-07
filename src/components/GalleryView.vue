<script setup>
import { ref, shallowRef, computed, watch, onMounted, onUnmounted, nextTick, inject } from 'vue'
import CardPopup, { ROW_TITLE } from './CardPopup.vue'
import MainImage from './MainImage.vue'
import { pointerDrag } from '../drag.js'
import { imageRatios } from '../server.js'

// The Gallery tab: one card per row the filters pass, in the order shown, with
// the title column on top and the chosen fields under it, each as the grid
// shows it (CsvTable's gallery API draws them). Each field has as many lines as
// its column needs (fieldLines), whatever one card's value holds, so every card
// is as tall as the next and the grid is a regular one: only the rows of cards
// in view are drawn. A card
// is dragged to move its row in the file (off while sorted; on touch after a
// long press), clicked to open it in CardPopup, right-clicked for a menu.
// With Show only main image, each card is its main image alone, whole, in justified rows: a card is as wide as its
// image's proportions make it at its row's height, and each row is scaled to fill the width (the last one no
// taller than the target height, Card size's). An image not loaded yet, missing or broken is a square; one that
// loads reshapes its card and the rows after it, and its proportions are kept while the file is open
// (server.js imageRatios), so scrolling back shows it as it was. The rows' places are worked out for every card
// (cheap: a number each), and only the rows in view are drawn.
const props = defineProps({
  // CsvTable's gallery API.
  api: { type: Object, required: true },
  // Bumped whenever the rows or how they show changed: the cards are read again.
  tick: { type: Number, default: 0 },
  // { title, fields, main, image, cover, only } as App works them out: column fields, title the card's title (or
  // ROW_TITLE: "Row #N"), main a Markdown column or null, image the main image's column or null, cover whether
  // cards show it on top, only whether cards are that image alone.
  settings: { type: Object, required: true },
  // Text size, shared with the table (1 is 100%): card text, height and width follow it.
  scale: { type: Number, default: 1 },
  // The narrowest a card gets at 100%, in px (Card size); image-only rows aim at PHOTO_HEIGHT of it.
  width: { type: Number, default: 240 },
  // Card size S or M: Server path images load as Highland's thumbnails where it has them (MainImage small). L loads
  // the images themselves, as 320 px looks soft at its size.
  thumbs: Boolean,
  // The card popup's size and zoom (see CardPopup), not the cards'.
  display: { type: Object, required: true },
  // In a base: the table's name for the popup's title, and how many popups the base stacks on it (CardPopup).
  context: { type: String, default: '' },
  depth: { type: Number, default: 0 },
  // A base shown as a desktop: a card opens in a window of its own (open-row), not in the popup.
  windows: Boolean,
})
// Customize popup in the card popup changed the title, main content or main image (App's setCard), or its size
// or zoom (App's setPopupDisplay); open-row (row): a card opened, with windows.
const emit = defineEmits(['customize', 'display', 'open-row'])
// The page's keys that are this table's (App's keyScope): on a desktop, pressed in its window.
const keyScope = inject('keyScope', null)

// Lines the title has room for; longer values are cut off (fields: see fieldLines).
const TITLE_LINES = 2
// A card's parts at 100%, in px: line heights, the gaps between parts and under a label, padding. The CSS below uses the same.
const TITLE_LINE = 21
const LABEL_LINE = 16
const LABEL_GAP = 2
const LINE = 19
const PART_GAP = 10
const PAD_TOP = 12
const PAD_BOTTOM = 14
const GRID_GAP = 14
// The main image on top of a card (Show main image on cards), as tall at 100%.
const COVER = 120
const PAD = 20
// Rows of cards drawn above and below the ones in view.
const OVERSCAN = 2
// Image-only cards: the rows' target height, as a share of Card size's width.
const PHOTO_HEIGHT = 0.8
// A card's title shows on hover after this long (image-only cards).
const TIP_DELAY = 400
// A press this long on touch picks a card up.
const LONG_PRESS = 300

const scroller = ref(null)
// The row open in the popup, or null. Rows are Tabulator's own: shallow, never wrapped in proxies.
const open = shallowRef(null)
/** Open a card: in the popup, or in a window. */
function show(row) {
  if (props.windows) emit('open-row', row)
  else open.value = row
}
watch(
  () => props.windows,
  (on) => {
    if (on && open.value) emit('open-row', open.value)
    if (on) open.value = null
  }
)// Rows in the order a drag shows them, before it drops; null otherwise.
const dragOrder = shallowRef(null)
const dragging = shallowRef(null)
// The scroller's scroll position and size, read on scroll and resize.
const viewport = ref({ top: 0, height: 0, width: 0 })
// "Card deleted · Undo" for a moment after a delete.
const note = ref('')

const rows = computed(() => (props.tick, props.api.rows()))
const sorted = computed(() => (props.tick, props.api.sorted()))
const titles = computed(() => (props.tick, new Map(props.api.columns().map((c) => [c.field, c.title]))))
// The main image's column ({ field, kind, … }), or null.
const imageCol = computed(() => {
  props.tick
  const { image } = props.settings
  return image ? props.api.columns().find((c) => c.field === image) ?? null : null
})
// Cards are their main image alone.
const imageOnly = computed(() => !!(props.settings.only && imageCol.value))
// The main image's column kind ('url' or 'serverpath') when cards show it on top, else null.
const coverKind = computed(() => (props.settings.cover && !imageOnly.value ? imageCol.value?.kind ?? null : null))

/** "Row #N", N as in the table's row-number column: the title with Row number, or with an empty title. */
function rowLabel(row) {
  const n = props.api.position(row)
  return n ? `Row #${n}` : 'Row'
}
/** A row's title as one line of text: the title column's, or rowLabel. */
function titleText(row) {
  const t = props.settings.title
  return (t && t !== ROW_TITLE && props.api.text(row, t).split('\n')[0].trim()) || rowLabel(row)
}

// Text columns whose values often run past a line get 3; average characters a line of card text holds.
const SAMPLE = 200
const CHAR = 6.5

/**
 * Lines each field on the cards has room for, by what its column holds: one for a single chip, a typed
 * value, a URL, a formula's result or short text; two for chips that take several values (a formula's shown as
 * chips when some results are lists); three for text whose values often (one in five of a sample) run past a
 * line, and Long text; four for Markdown.
 */
const fieldLines = computed(() => {
  props.tick
  const kinds = new Map(props.api.columns().map((c) => [c.field, c]))
  const perLine = Math.max(10, Math.floor((props.width - 28) / CHAR))
  const sample = rows.value.slice(0, SAMPLE)
  const long = (field) => {
    const texts = sample.map((row) => props.api.text(row, field)).filter(Boolean)
    const longer = texts.filter((t) => t.includes('\n') || t.length > perLine).length
    return texts.length > 0 && longer * 5 >= texts.length
  }
  // A formula shown as chips takes two lines only when some of its results are lists ("a, b").
  const lists = (field) => sample.some((row) => props.api.text(row, field).includes(','))
  return new Map(
    props.settings.fields.map((field) => {
      const c = kinds.get(field)
      const lines = c?.kind === 'markdown' ? 4 : c?.kind === 'longtext' ? 3 : c?.kind === 'chips' || (c?.kind === 'formula' && c.multi) ? (c.multi && (c.kind === 'chips' || lists(field)) ? 2 : 1) : c?.kind === 'text' && long(field) ? 3 : 1
      return [field, lines]
    })
  )
})

// The grid's geometry: every card's height, columns that fit, and which slots (cards, then + New card) are drawn.
const cardHeight = computed(() => {
  const s = props.scale
  let fields = 0
  for (const lines of fieldLines.value.values()) fields += PART_GAP + LABEL_LINE + LABEL_GAP + lines * LINE
  const cover = coverKind.value ? COVER - PAD_TOP + PART_GAP : 0
  return Math.ceil(2 + s * (PAD_TOP + PAD_BOTTOM + TITLE_LINES * TITLE_LINE + fields + cover))
})
const gap = computed(() => Math.round(GRID_GAP * props.scale))
const columns = computed(() => {
  const inner = viewport.value.width - 2 * PAD
  return Math.max(1, Math.floor((inner + gap.value) / (props.width * props.scale + gap.value)))
})
const list = computed(() => dragOrder.value ?? rows.value)
const layout = computed(() => {
  const cols = columns.value
  const step = cardHeight.value + gap.value
  const slots = list.value.length + 1
  const lines = Math.ceil(slots / cols)
  const { top, height } = viewport.value
  const first = Math.max(0, Math.floor((top - PAD) / step) - OVERSCAN)
  const last = Math.min(lines, Math.ceil((top + height - PAD) / step) + OVERSCAN)
  return { cols, step, height: lines * step - gap.value, offset: first * step, start: first * cols, end: Math.min(slots, last * cols) }
})

// A card's nodes are drawn once and reused while it scrolls, until the rows or the settings change.
let cache = new Map()
watch(() => [props.tick, props.settings, fieldLines.value], () => (cache = new Map()))
function cardOf(row) {
  let card = cache.get(row)
  if (card) return card
  const { title, fields } = props.settings
  const own = title && title !== ROW_TITLE && props.api.text(row, title).trim()
  card = {
    row,
    // The title column's value; without one, label ("Row #N"), shown as a stand-in unless Row number is the title.
    title: own ? props.api.value(row, title, TITLE_LINES) : null,
    label: rowLabel(row),
    named: title === ROW_TITLE,
    fields: fields.map((field) => {
      const lines = fieldLines.value.get(field) ?? 1
      return {
        field,
        lines,
        name: titles.value.get(field) || 'Untitled',
        node: props.api.shows(row, field) ? props.api.value(row, field, lines) : null,
      }
    }),
  }
  cache.set(row, card)
  return card
}
const cards = computed(() => {
  props.tick
  props.settings
  if (imageOnly.value) return []
  const { start, end } = layout.value
  return list.value.slice(start, Math.min(end, list.value.length)).map(cardOf)
})
const showNew = computed(() => layout.value.end > list.value.length)

// --- Image-only cards ------------------------------------------------------

const target = computed(() => Math.round(props.width * PHOTO_HEIGHT * props.scale))
// Its own computed, so scrolling (which replaces viewport) doesn't lay the rows out again.
const innerWidth = computed(() => Math.max(0, viewport.value.width - 2 * PAD))
// Bumped when an image's proportions became known.
const ratioTick = ref(0)
const ratioKey = (text) => `${imageCol.value.kind}\n${text.trim()}`
const imageText = (row) => props.api.text(row, props.settings.image)
let ratioFrame = 0
/** An image loaded: its card takes its proportions, and the rows reflow (once a frame for a burst of loads). */
function setRatio(text, ratio) {
  const key = ratioKey(text)
  if ((imageRatios.get(key) ?? 1) === ratio) return
  imageRatios.set(key, ratio)
  cancelAnimationFrame(ratioFrame)
  ratioFrame = requestAnimationFrame(() => ratioTick.value++)
}

/**
 * The justified rows: { lines: [{ start, end, top, height }] for the slots (cards, then + New card, a square) from
 * start to before end, ratios: each slot's width / height, height: all of them }. A row takes cards while they fit
 * at the target height, then the next one too if that brings its height nearer the target, and is scaled to fill
 * the width; the last row isn't made taller than the target.
 */
const justified = computed(() => {
  if (!imageOnly.value) return null
  ratioTick.value
  const W = innerWidth.value
  const H = target.value
  const g = gap.value
  const slots = list.value
  const n = slots.length
  const ratios = new Float64Array(n + 1).fill(1)
  for (let i = 0; i < n; i++) {
    const text = imageText(slots[i])
    if (text.trim()) ratios[i] = imageRatios.get(ratioKey(text)) ?? 1
  }
  const lines = []
  if (W <= 0) return { lines, ratios, height: 0 }
  let top = 0
  for (let i = 0; i <= n; ) {
    let sum = 0
    let j = i
    let full = false
    for (; j <= n; j++) {
      const r = ratios[j]
      if (j > i && (sum + r) * H + (j - i) * g > W) {
        const withIt = (W - (j - i) * g) / (sum + r)
        const without = (W - (j - i - 1) * g) / sum
        if (Math.abs(withIt - H) < Math.abs(without - H)) sum += ratios[j++]
        full = true
        break
      }
      sum += r
    }
    const fill = (W - (j - i - 1) * g) / sum
    const height = full ? fill : Math.min(H, fill)
    lines.push({ start: i, end: j, top, height })
    top += height + g
    i = j
  }
  return { lines, ratios, height: Math.max(0, top - g) }
})

/** The line holding slot i (binary search over the lines' starts). */
function lineOf(i) {
  const { lines } = justified.value
  let lo = 0
  let hi = lines.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (lines[mid].start <= i) lo = mid
    else hi = mid - 1
  }
  return lines[lo]
}

// The cards (and + New card) in the rows in view, with a screen's height more above and below: { row (null for
// + New card), text (the image's cell), tip (the title), style }. Their images load once on screen only.
const tiles = computed(() => {
  const j = justified.value
  if (!j || !j.lines.length) return []
  const { top, height } = viewport.value
  const from = top - PAD - height
  const to = top - PAD + 2 * height
  const { lines, ratios } = j
  let k = 0
  let hi = lines.length - 1
  while (k < hi) {
    const mid = (k + hi) >> 1
    if (lines[mid].top + lines[mid].height < from) k = mid + 1
    else hi = mid
  }
  const out = []
  for (; k < lines.length && lines[k].top <= to; k++) {
    const line = lines[k]
    const y = Math.round(line.top)
    const h = Math.round(line.top + line.height) - y
    let x = 0
    for (let i = line.start; i < line.end; i++) {
      const w = ratios[i] * line.height
      const left = Math.round(x)
      const style = { left: `${left}px`, top: `${y}px`, width: `${Math.round(x + w) - left}px`, height: `${h}px` }
      const row = list.value[i] ?? null
      out.push(row ? { row, text: imageText(row), tip: titleText(row), style } : { row: null, style })
      x += w + gap.value
    }
  }
  return out
})

// The title on hover, after a moment, by the pointer: { text, x, y } or null.
const tip = ref(null)
const tipEl = ref(null)
let tipTimer
let tipAt = null
function showTip(e, text) {
  clearTimeout(tipTimer)
  tip.value = null
  if (e.pointerType !== 'mouse' || drag) return
  tipAt = { x: e.clientX, y: e.clientY }
  tipTimer = setTimeout(async () => {
    tip.value = { text, ...tipAt }
    await nextTick()
    // Kept in the window.
    const el = tipEl.value
    if (!el) return
    const r = el.getBoundingClientRect()
    if (r.right > window.innerWidth - 8) el.style.left = `${Math.max(8, tipAt.x - r.width - 8)}px`
    if (r.bottom > window.innerHeight - 8) el.style.top = `${Math.max(8, tipAt.y - r.height - 8)}px`
  }, TIP_DELAY)
}
function moveTip(e) {
  if (!tip.value) tipAt = { x: e.clientX, y: e.clientY }
}
function hideTip() {
  clearTimeout(tipTimer)
  tip.value = null
}

// A node from the API in its place: <div v-node="node" />.
const vNode = {
  mounted: (el, { value }) => el.replaceChildren(value),
  updated: (el, { value, oldValue }) => value !== oldValue && el.replaceChildren(value),
}

let frame = 0
function measure() {
  cancelAnimationFrame(frame)
  hideTip()
  frame = requestAnimationFrame(() => {
    const el = scroller.value
    if (el) viewport.value = { top: el.scrollTop, height: el.clientHeight, width: el.clientWidth }
  })
}

/** Scroll so the slot at index i is in view. */
function reveal(i) {
  const el = scroller.value
  if (!el || i < 0) return
  let y = PAD + Math.floor(i / layout.value.cols) * layout.value.step
  let h = cardHeight.value
  if (justified.value) {
    if (!justified.value.lines.length) return
    const line = lineOf(i)
    y = PAD + line.top
    h = line.height
  }
  if (y < el.scrollTop + PAD) el.scrollTop = y - PAD
  else if (y + h > el.scrollTop + el.clientHeight - PAD) el.scrollTop = y + h - el.clientHeight + PAD
}

// ⌘Z and ⌘Y (or ⇧⌘Z) undo and redo here as in the table, outside text boxes.
function onUndoKey(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.defaultPrevented || (keyScope && !keyScope(e))) return
  if (e.target.closest?.('input, textarea, select, [contenteditable], .tabulator')) return
  const k = e.key.toLowerCase()
  if (k === 'z') e.shiftKey ? props.api.redo() : props.api.undo()
  else if (k === 'y') props.api.redo()
  else return
  e.preventDefault()
  note.value = ''
}

let resizer
onMounted(() => {
  document.addEventListener('keydown', onUndoKey)
  resizer = new ResizeObserver(measure)
  resizer.observe(scroller.value)
  measure()
})
onUnmounted(() => {
  document.removeEventListener('keydown', onUndoKey)
  resizer?.disconnect()
  cancelAnimationFrame(frame)
  cancelAnimationFrame(ratioFrame)
  clearTimeout(tipTimer)
  clearTimeout(noteTimer)
  endDrag()
  closeMenu()
})

// The open row is gone (an undo took the added one away): close it.
watch(rows, () => {
  if (open.value && !props.api.has(open.value)) open.value = null
})
// The popup went to another card: keep it in view behind it.
watch(open, (row) => row && reveal(rows.value.indexOf(row)))

let suppressClick = false
function onClick(e, row) {
  if (suppressClick) return
  // A link opens itself.
  if (e.target.closest('a[href]')) return
  show(row)
}

/** "+ New card" (the tile, or the toolbar's): an empty row at the end, or the beginning, opened in the popup. */
async function addCard(top = false) {
  const row = await props.api.add(top)
  if (!row) return
  show(row)
  await nextTick()
  reveal(top ? 0 : list.value.length)
}
defineExpose({ addCard, openRow: () => open.value })

// --- Deleting and duplicating ----------------------------------------------

let noteTimer
/** Delete a card's row (one ⌘Z). The popup goes on to the next card, or the previous one after the last. */
function deleteCard(row) {
  const i = rows.value.indexOf(row)
  const next = rows.value[i + 1] ?? rows.value[i - 1] ?? null
  if (open.value === row) open.value = next
  props.api.delete(row)
  note.value = 'Card deleted'
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => (note.value = ''), 6000)
}
function undoDelete() {
  props.api.undo()
  note.value = ''
}
async function duplicateCard(row) {
  const copy = await props.api.duplicate(row)
  if (copy) show(copy)
}

// The right-click menu: a Tabulator-styled popup, like the table's row menu.
let menu = null
function onContextMenu(e, row) {
  e.preventDefault()
  // A long press on touch picks the card up instead.
  if (drag || Date.now() - lastTouch < 1000) return
  closeMenu()
  const root = document.createElement('div')
  root.className = 'tabulator-popup-container tabulator-menu card-menu'
  root.setAttribute('role', 'menu')
  const item = (label, action, className = '') => {
    const el = document.createElement('div')
    el.className = `tabulator-menu-item ${className}`
    el.setAttribute('role', 'menuitem')
    el.textContent = label
    el.addEventListener('click', () => {
      closeMenu()
      action()
    })
    root.append(el)
  }
  item('Open', () => show(row))
  item('Duplicate card', () => duplicateCard(row))
  root.append(Object.assign(document.createElement('div'), { className: 'tabulator-menu-separator' }))
  item('Delete card', () => deleteCard(row), 'danger')
  document.body.append(root)
  // window's: the component has its own innerWidth (the grid's), which made this NaN and left the menu at 0.
  root.style.left = `${Math.min(e.clientX, window.innerWidth - root.offsetWidth - 8)}px`
  root.style.top = `${Math.min(e.clientY, window.innerHeight - root.offsetHeight - 8)}px`
  menu = root
  document.addEventListener('pointerdown', menuOutside, true)
  document.addEventListener('keydown', menuKey, true)
  scroller.value?.addEventListener('scroll', closeMenu)
}
const menuOutside = (e) => menu && !menu.contains(e.target) && closeMenu()
function menuKey(e) {
  if (e.key !== 'Escape') return
  e.stopPropagation()
  closeMenu()
}
function closeMenu() {
  menu?.remove()
  menu = null
  document.removeEventListener('pointerdown', menuOutside, true)
  document.removeEventListener('keydown', menuKey, true)
  scroller.value?.removeEventListener('scroll', closeMenu)
}

// --- Dragging cards ------------------------------------------------------
// With a mouse or pen a card follows the pointer once it moved a few pixels; on touch, once held still for
// LONG_PRESS (a swipe before that scrolls, a tap opens). The cards make room where it would land; near the
// top or bottom edge the gallery scrolls (drag.js). A drop is one move in the history.

let drag = null
let lastTouch = 0
function onPointerDown(e, row) {
  hideTip()
  const touch = e.pointerType === 'touch'
  if (touch) lastTouch = Date.now()
  if (sorted.value || e.button !== 0 || e.target.closest('a[href]') || drag) return
  const d = (drag = { row, x: e.clientX, y: e.clientY, touch, ghost: null })
  d.handle = pointerDrag(e, {
    threshold: touch ? 8 : 5,
    hold: touch ? LONG_PRESS : 0,
    scroller: () => scroller.value,
    start: () => pickUp(d),
    move: (x, y) => drag === d && d.ghost && place(d, x, y),
    end: () => drop(d),
    cancel: () => drag === d && endDrag(),
  })
}

function pickUp(d) {
  const el = [...scroller.value.querySelectorAll('.card')].find((c) => c.__row === d.row)
  if (!el) return endDrag()
  closeMenu()
  hideTip()
  dragging.value = d.row
  dragOrder.value = rows.value.slice()
  const rect = el.getBoundingClientRect()
  d.dx = d.x - rect.left
  d.dy = d.y - rect.top
  d.ghost = el.cloneNode(true)
  d.ghost.classList.add('card-ghost')
  if (d.touch) d.ghost.classList.add('lifted')
  d.ghost.style.width = `${rect.width}px`
  d.ghost.style.height = `${rect.height}px`
  d.ghost.style.setProperty('--s', String(props.scale))
  document.body.append(d.ghost)
  document.body.classList.add('card-dragging')
  if (d.touch) navigator.vibrate?.(12)
}

function place(d, x, y) {
  d.ghost.style.left = `${x - d.dx}px`
  d.ghost.style.top = `${y - d.dy}px`
  // The card under the pointer makes room: the dragged one goes before it from its left half, after it from its right half.
  const over = document.elementFromPoint(x, y)?.closest('.card')
  if (!over || !scroller.value.contains(over) || over.__row === d.row) return
  const rect = over.getBoundingClientRect()
  const order = dragOrder.value.filter((r) => r !== d.row)
  order.splice(order.indexOf(over.__row) + (x > rect.left + rect.width / 2 ? 1 : 0), 0, d.row)
  dragOrder.value = order
}

function drop(d) {
  const order = dragOrder.value
  endDrag()
  if (!order) return
  suppressClick = true
  setTimeout(() => (suppressClick = false))
  const at = order.indexOf(d.row)
  if (rows.value.indexOf(d.row) === at || order.length < 2) return
  // Next to a neighbor in the new order, so rows the filters hide keep their places.
  props.api.move(d.row, at > 0 ? { row: order[at - 1], after: true } : { row: order[1], after: false })
}

function endDrag() {
  const d = drag
  drag = null
  d?.ghost?.remove()
  d?.handle?.cancel()
  dragOrder.value = null
  dragging.value = null
  document.body.classList.remove('card-dragging')
}

// Rows as keys for the cards.
const ids = new WeakMap()
let nextId = 0
const idOf = (row) => ids.get(row) ?? (ids.set(row, ++nextId), nextId)

// The card element knows its row, for the drop target.
const bindRow = (row) => (el) => el && (el.__row = row)
</script>

<template>
  <div ref="scroller" class="gallery" :style="{ '--s': scale }" @scroll.passive="measure">
    <div v-if="imageOnly && (rows.length || dragOrder)" class="space" :style="{ height: `${justified.height}px` }">
      <template v-for="t in tiles" :key="t.row ? idOf(t.row) : 'new'">
        <div
          v-if="t.row"
          :ref="bindRow(t.row)"
          class="card photo"
          :class="{ dragging: dragging === t.row }"
          :style="t.style"
          tabindex="0"
          :aria-label="t.tip"
          @pointerdown="onPointerDown($event, t.row)"
          @click="onClick($event, t.row)"
          @contextmenu="onContextMenu($event, t.row)"
          @keydown.enter.self="show(t.row)"
          @pointerenter="showTip($event, t.tip)"
          @pointermove="moveTip"
          @pointerleave="hideTip"
        >
          <MainImage v-if="t.text.trim()" :kind="imageCol.kind" :value="t.text" mode="fit" lazy :small="thumbs" @ratio="(r) => setRatio(t.text, r)" />
          <div v-else class="photo-empty">{{ t.tip }}</div>
        </div>
        <button v-else class="new-card photo" :style="t.style" title="Add a row at the end of the file and open it" @click="addCard()">
          + New card
        </button>
      </template>
    </div>
    <div v-else-if="!imageOnly && (rows.length || dragOrder)" class="space" :style="{ height: `${layout.height}px` }">
      <div
        class="grid"
        :style="{
          top: `${layout.offset}px`,
          gap: `${gap}px`,
          gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
          gridAutoRows: `${cardHeight}px`,
        }"
      >
        <div
          v-for="card in cards"
          :key="idOf(card.row)"
          :ref="bindRow(card.row)"
          class="card"
          :class="{ dragging: dragging === card.row }"
          tabindex="0"
          @pointerdown="onPointerDown($event, card.row)"
          @click="onClick($event, card.row)"
          @contextmenu="onContextMenu($event, card.row)"
          @keydown.enter.self="show(card.row)"
        >
          <MainImage
            v-if="coverKind"
            class="card-cover"
            :kind="coverKind"
            :value="api.text(card.row, settings.image)"
            mode="cover"
            lazy
            :small="thumbs"
          />
          <div v-if="card.title" v-node="card.title" class="card-title" />
          <div v-else class="card-title" :class="{ untitled: !card.named }">{{ card.label }}</div>
          <div v-for="f in card.fields" :key="f.field" class="card-field">
            <div class="card-label">{{ f.name }}</div>
            <div v-if="f.node" v-node="f.node" class="card-slot" :class="{ 'one-line': f.lines === 1 }" :style="{ '--lines': f.lines }" />
            <div v-else class="card-slot card-empty" :style="{ '--lines': f.lines }">—</div>
          </div>
        </div>
        <button v-if="showNew" class="new-card" title="Add a row at the end of the file and open it" @click="addCard()">
          + New card
        </button>
      </div>
    </div>
    <template v-else>
      <p class="none">No rows match the filters.</p>
      <div
        class="grid"
        :style="
          imageOnly
            ? { gridTemplateColumns: `${target}px`, gridAutoRows: `${target}px` }
            : { gap: `${gap}px`, gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`, gridAutoRows: `${cardHeight}px` }
        "
      >
        <button class="new-card" title="Add a row at the end of the file and open it" @click="addCard()">+ New card</button>
      </div>
    </template>
  </div>
  <CardPopup
    v-if="open"
    :api="api"
    :row="open"
    :rows="rows"
    :tick="tick"
    :settings="settings"
    :display="display"
    :context="context"
    :depth="depth"
    @customize="(patch) => emit('customize', patch)"
    @display="(patch) => emit('display', patch)"
    @go="(row) => (open = row)"
    @delete="deleteCard"
    @close="open = null"
  />
  <Teleport to="body">
    <div v-if="note" class="card-note" role="status">
      {{ note }} · <button @click="undoDelete">Undo</button>
    </div>
    <div v-if="tip" ref="tipEl" class="tabulator-popup-container tabulator-tooltip card-tip" role="tooltip" :style="{ left: `${tip.x + 12}px`, top: `${tip.y + 18}px` }">{{ tip.text }}</div>
  </Teleport>
</template>

<style scoped>
.gallery {
  position: absolute;
  inset: 0;
  /* Over the table, which stays built under it. */
  z-index: 20;
  overflow: auto;
  padding: 20px;
  background: var(--bg);
}
.space { position: relative; }
.space > .grid { position: absolute; left: 0; right: 0; }
.grid { display: grid; }
.card {
  display: flex;
  flex-direction: column;
  gap: calc(10px * var(--s));
  min-width: 0;
  overflow: hidden;
  padding: calc(12px * var(--s)) calc(14px * var(--s)) calc(14px * var(--s));
  border: 1px solid var(--line);
  background: var(--surface);
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.card:hover { border-color: var(--edge); }
.card:focus-visible { outline: 2px solid var(--blue); outline-offset: -2px; }
.card.dragging { opacity: 0.35; }
.new-card {
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed var(--line);
  background: transparent;
  color: var(--muted-2);
  font-size: calc(14px * var(--s));
  font-weight: 600;
  cursor: pointer;
}
.new-card:hover { border-color: var(--edge); background: var(--hover); color: var(--ink); }
/* Image-only cards: placed in their justified rows, the image filling each. */
.card.photo {
  position: absolute;
  padding: 0;
  border: none;
  background: color-mix(in srgb, var(--muted) 22%, var(--bg));
}
.card.photo:hover { box-shadow: 0 0 0 2px var(--edge); }
.new-card.photo { position: absolute; }
.photo-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: calc(8px * var(--s));
  overflow: hidden;
  color: var(--muted-2);
  font-size: calc(13px * var(--s));
  font-weight: 600;
  text-align: center;
  overflow-wrap: anywhere;
}
.none { margin: 0 0 16px; color: var(--muted-2); font-size: 13px; text-align: center; }
</style>

<style>
/* A card's parts (also on the drag ghost, in <body>): fixed heights at the text size, so every card is as tall
   (GalleryView's cardHeight adds the same numbers). Values come from CsvTable's gallery API: not scoped. */
.card-title {
  flex: none;
  height: calc(2 * 21px * var(--s));
  overflow: hidden;
  font-size: calc(15px * var(--s));
  font-weight: 600;
  line-height: calc(21px * var(--s));
  overflow-wrap: anywhere;
}
.card-title.untitled { color: var(--muted); font-weight: 400; font-style: italic; }
.card-field { flex: none; min-width: 0; }
/* The main image on top (GalleryView's COVER), from edge to edge. */
.card-cover {
  flex: none;
  height: calc(120px * var(--s));
  margin: calc(-12px * var(--s)) calc(-14px * var(--s)) 0;
  overflow: hidden;
}
.card-label {
  height: calc(16px * var(--s));
  margin-bottom: calc(2px * var(--s));
  color: var(--muted-2);
  font-size: calc(11px * var(--s));
  font-weight: 600;
  line-height: calc(16px * var(--s));
  letter-spacing: 0.04em;
  text-transform: uppercase;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* --lines: the field's lines, set per column (GalleryView's fieldLines). */
.card-slot {
  height: calc(var(--lines, 1) * 19px * var(--s));
  overflow: hidden;
  font-size: calc(13px * var(--s));
  line-height: calc(19px * var(--s));
}
.card-empty { color: var(--muted); }
.card-slot .card-value,
.card-title .card-value {
  max-height: none;
  line-height: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.card-title .card-value { white-space: normal; }
/* One line: text that runs longer ends in an ellipsis. */
.card-slot.one-line .card-value { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.card-value.cell-invalid,
.card-popup .card-value.cell-invalid {
  padding: 0 4px;
  margin: 0 -4px;
  background: var(--invalid);
  box-shadow: inset 2px 0 0 var(--red);
}
.card-value .chip-list.wrap { max-height: none; }
.card-value .cell-md :is(p, ul, ol, h1, h2, h3, h4, h5, h6, blockquote, pre) + * { margin-top: 0.3em; }
.card-value .cell-link { max-width: 100%; }
.card-ghost {
  position: fixed;
  z-index: 10002;
  pointer-events: none;
  opacity: 0.92;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);
  border-color: var(--edge) !important;
  cursor: grabbing;
}
/* Picked up by a long press: lifted a little off the page. */
.card-ghost.lifted { transform: scale(1.03); box-shadow: 0 14px 32px rgb(0 0 0 / 0.26); }
body.card-dragging, body.card-dragging * { cursor: grabbing !important; user-select: none; }
.card-menu { position: fixed; }
/* An image-only card's title on hover. */
.tabulator-tooltip.card-tip { position: fixed; z-index: 10001; pointer-events: none; font-family: inherit; font-size: 13px; white-space: normal; }
.card-menu .tabulator-menu-item { cursor: pointer; }
.card-menu .danger { color: var(--red); }
.card-note {
  position: fixed;
  left: 50%;
  bottom: 64px;
  z-index: 9500;
  transform: translateX(-50%);
  padding: 8px 14px;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-size: 13px;
}
.card-note button { padding: 0; border: none; background: none; color: var(--link); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
</style>
