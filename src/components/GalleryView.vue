<script setup>
import { ref, shallowRef, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import CardPopup from './CardPopup.vue'
import MainImage from './MainImage.vue'
import { pointerDrag } from '../drag.js'

// The Gallery tab: one card per row the filters pass, in the order shown, with
// the title column on top and the chosen fields under it, each as the grid
// shows it (CsvTable's gallery API draws them). Each field has as many lines as
// its column needs (fieldLines), whatever one card's value holds, so every card
// is as tall as the next and the grid is a regular one: only the rows of cards
// in view are drawn. A card
// is dragged to move its row in the file (off while sorted; on touch after a
// long press), clicked to open it in CardPopup, right-clicked for a menu.
const props = defineProps({
  // CsvTable's gallery API.
  api: { type: Object, required: true },
  // Bumped whenever the rows or how they show changed: the cards are read again.
  tick: { type: Number, default: 0 },
  // { title, fields, main, image, cover } as App works them out: column fields, title the card's title, main a
  // Markdown column or null, image the main image's column or null, cover whether cards show it on top.
  settings: { type: Object, required: true },
  // Text size, shared with the table (1 is 100%): card text, height and width follow it.
  scale: { type: Number, default: 1 },
  // The narrowest a card gets at 100%, in px (Card size).
  width: { type: Number, default: 240 },
})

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
// A press this long on touch picks a card up.
const LONG_PRESS = 300

const scroller = ref(null)
// The row open in the popup, or null. Rows are Tabulator's own: shallow, never wrapped in proxies.
const open = shallowRef(null)
// Rows in the order a drag shows them, before it drops; null otherwise.
const dragOrder = shallowRef(null)
const dragging = shallowRef(null)
// The scroller's scroll position and size, read on scroll and resize.
const viewport = ref({ top: 0, height: 0, width: 0 })
// "Card deleted · Undo" for a moment after a delete.
const note = ref('')

const rows = computed(() => (props.tick, props.api.rows()))
const sorted = computed(() => (props.tick, props.api.sorted()))
const titles = computed(() => (props.tick, new Map(props.api.columns().map((c) => [c.field, c.title]))))
// The main image's column kind ('url' or 'serverpath') when cards show it on top, else null.
const coverKind = computed(() => {
  props.tick
  const { image, cover } = props.settings
  return image && cover ? props.api.columns().find((c) => c.field === image)?.kind ?? null : null
})

// Text columns whose values often run past a line get 3; average characters a line of card text holds.
const SAMPLE = 200
const CHAR = 6.5

/**
 * Lines each field on the cards has room for, by what its column holds: one for a single chip, a typed
 * value, a URL, a formula's result or short text; two for chips that take several values; three for text
 * whose values often (one in five of a sample) run past a line, and Long text; four for Markdown.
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
  return new Map(
    props.settings.fields.map((field) => {
      const c = kinds.get(field)
      const lines = c?.kind === 'markdown' ? 4 : c?.kind === 'longtext' ? 3 : c?.kind === 'chips' ? (c.multi ? 2 : 1) : c?.kind === 'text' && long(field) ? 3 : 1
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
  card = {
    row,
    title: title && props.api.text(row, title) ? props.api.value(row, title, TITLE_LINES) : null,
    fields: fields.map((field) => {
      const lines = fieldLines.value.get(field) ?? 1
      return {
        field,
        lines,
        name: titles.value.get(field) || 'Untitled',
        node: props.api.text(row, field) ? props.api.value(row, field, lines) : null,
      }
    }),
  }
  cache.set(row, card)
  return card
}
const cards = computed(() => {
  props.tick
  props.settings
  const { start, end } = layout.value
  return list.value.slice(start, Math.min(end, list.value.length)).map(cardOf)
})
const showNew = computed(() => layout.value.end > list.value.length)

// A node from the API in its place: <div v-node="node" />.
const vNode = {
  mounted: (el, { value }) => el.replaceChildren(value),
  updated: (el, { value, oldValue }) => value !== oldValue && el.replaceChildren(value),
}

let frame = 0
function measure() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const el = scroller.value
    if (el) viewport.value = { top: el.scrollTop, height: el.clientHeight, width: el.clientWidth }
  })
}

/** Scroll so the slot at index i is in view. */
function reveal(i) {
  const el = scroller.value
  if (!el || i < 0) return
  const y = PAD + Math.floor(i / layout.value.cols) * layout.value.step
  if (y < el.scrollTop + PAD) el.scrollTop = y - PAD
  else if (y + cardHeight.value > el.scrollTop + el.clientHeight - PAD) el.scrollTop = y + cardHeight.value - el.clientHeight + PAD
}

// ⌘Z and ⌘Y (or ⇧⌘Z) undo and redo here as in the table, outside text boxes.
function onUndoKey(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.defaultPrevented) return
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
  open.value = row
}

/** "+ New card" (the tile, or the toolbar's): an empty row at the end, or the beginning, opened in the popup. */
async function addCard(top = false) {
  const row = await props.api.add(top)
  if (!row) return
  open.value = row
  await nextTick()
  reveal(top ? 0 : list.value.length)
}
defineExpose({ addCard })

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
  if (copy) open.value = copy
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
  item('Open', () => (open.value = row))
  item('Duplicate card', () => duplicateCard(row))
  root.append(Object.assign(document.createElement('div'), { className: 'tabulator-menu-separator' }))
  item('Delete card', () => deleteCard(row), 'danger')
  document.body.append(root)
  root.style.left = `${Math.min(e.clientX, innerWidth - root.offsetWidth - 8)}px`
  root.style.top = `${Math.min(e.clientY, innerHeight - root.offsetHeight - 8)}px`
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
  // Next to a neighbour in the new order, so rows the filters hide keep their places.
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
    <div v-if="rows.length || dragOrder" class="space" :style="{ height: `${layout.height}px` }">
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
          @keydown.enter.self="open = card.row"
        >
          <MainImage
            v-if="coverKind"
            class="card-cover"
            :kind="coverKind"
            :value="api.text(card.row, settings.image)"
            mode="cover"
            lazy
          />
          <div v-if="card.title" v-node="card.title" class="card-title" />
          <div v-else class="card-title untitled">Untitled</div>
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
      <div class="grid" :style="{ gap: `${gap}px`, gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`, gridAutoRows: `${cardHeight}px` }">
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
    @go="(row) => (open = row)"
    @delete="deleteCard"
    @close="open = null"
  />
  <Teleport to="body">
    <div v-if="note" class="card-note" role="status">
      {{ note }} · <button @click="undoDelete">Undo</button>
    </div>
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
