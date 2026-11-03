<script setup>
import { ref, shallowRef, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import CardPopup from './CardPopup.vue'

// The Gallery tab: one card per row the filters pass, in the order shown, with
// the title column on top and the chosen fields under it, each as the grid
// shows it (CsvTable's gallery API draws them). A card is dragged to move its
// row in the file (off while sorted), and clicked to open it in CardPopup.
const props = defineProps({
  // CsvTable's gallery API.
  api: { type: Object, required: true },
  // Bumped whenever the rows or how they show changed: the cards are read again.
  tick: { type: Number, default: 0 },
  // { title, fields, main } as App works them out: column fields, title the card's title, main a Markdown column or null.
  settings: { type: Object, required: true },
})

// Cards drawn at once; more come as the end scrolls into view.
const STEP = 200
// Lines a card's field shows before it is cut off.
const CARD_LINES = 4

const scroller = ref(null)
const more = ref(null)
const limit = ref(STEP)
// The row open in the popup, or null. Rows are Tabulator's own: shallow, never wrapped in proxies.
const open = shallowRef(null)
// Rows in the order a drag shows them, before it drops; null otherwise.
const dragOrder = shallowRef(null)
const dragging = shallowRef(null)

const rows = computed(() => (props.tick, props.api.rows()))
const sorted = computed(() => (props.tick, props.api.sorted()))
const titles = computed(() => (props.tick, new Map(props.api.columns().map((c) => [c.field, c.title]))))

// Values are drawn once per tick: a card's nodes are reused until something changes.
const cards = computed(() => {
  const { title, fields } = props.settings
  const list = dragOrder.value ?? rows.value
  return list.slice(0, limit.value).map((row) => ({
    row,
    title: title && props.api.text(row, title) ? props.api.value(row, title, 2) : null,
    fields: fields.map((field) => ({
      field,
      name: titles.value.get(field) || 'Untitled',
      node: props.api.text(row, field) ? props.api.value(row, field, CARD_LINES) : null,
    })),
  }))
})

// A node from the API in its place: <div v-node="node" />.
const vNode = {
  mounted: (el, { value }) => el.replaceChildren(value),
  updated: (el, { value, oldValue }) => value !== oldValue && el.replaceChildren(value),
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
}

let observer
onMounted(() => {
  document.addEventListener('keydown', onUndoKey)
  observer = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) limit.value += STEP
  }, { root: scroller.value, rootMargin: '400px' })
  watch(more, (el, old) => {
    if (old) observer.unobserve(old)
    if (el) observer.observe(el)
  }, { immediate: true })
})
onUnmounted(() => {
  document.removeEventListener('keydown', onUndoKey)
  observer?.disconnect()
  endDrag()
})

// The open row is gone (an undo took the added one away): close it.
watch(rows, () => {
  if (open.value && !props.api.has(open.value)) open.value = null
})

let suppressClick = false
function onClick(e, row) {
  if (suppressClick) return
  // A link opens itself.
  if (e.target.closest('a[href]')) return
  open.value = row
}

async function addCard() {
  const row = await props.api.add()
  if (!row) return
  open.value = row
  await nextTick()
  const tile = scroller.value?.querySelector('.new-card')
  tile?.scrollIntoView({ block: 'nearest' })
}

// --- Dragging cards ------------------------------------------------------

let drag = null
function onPointerDown(e, row) {
  if (sorted.value || e.button !== 0 || e.target.closest('a[href]') || drag) return
  drag = { row, x: e.clientX, y: e.clientY, started: false, ghost: null, raf: 0, py: e.clientY }
  document.addEventListener('pointermove', onPointerMove)
  document.addEventListener('pointerup', onPointerUp)
  document.addEventListener('pointercancel', cancelDrag)
  document.addEventListener('keydown', onDragKey, true)
}

function onPointerMove(e) {
  const d = drag
  if (!d) return
  if (!d.started) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return
    d.started = true
    dragging.value = d.row
    dragOrder.value = rows.value.slice()
    const el = [...scroller.value.querySelectorAll('.card')].find((c) => c.__row === d.row)
    const rect = el.getBoundingClientRect()
    d.dx = d.x - rect.left
    d.dy = d.y - rect.top
    d.ghost = el.cloneNode(true)
    d.ghost.classList.add('card-ghost')
    d.ghost.style.width = `${rect.width}px`
    document.body.append(d.ghost)
    document.body.classList.add('card-dragging')
    // Holding the pointer near the top or bottom edge scrolls.
    const tick = () => {
      if (drag !== d) return
      const r = scroller.value.getBoundingClientRect()
      if (d.py < r.top + 40) scroller.value.scrollTop -= 14
      else if (d.py > r.bottom - 40) scroller.value.scrollTop += 14
      d.raf = requestAnimationFrame(tick)
    }
    d.raf = requestAnimationFrame(tick)
  }
  d.py = e.clientY
  d.ghost.style.left = `${e.clientX - d.dx}px`
  d.ghost.style.top = `${e.clientY - d.dy}px`
  // The card under the pointer makes room: the dragged one goes before it from its left half, after it from its right half.
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.card')
  if (!over || !scroller.value.contains(over) || over.__row === d.row) return
  const rect = over.getBoundingClientRect()
  const order = dragOrder.value.filter((r) => r !== d.row)
  order.splice(order.indexOf(over.__row) + (e.clientX > rect.left + rect.width / 2 ? 1 : 0), 0, d.row)
  dragOrder.value = order
}

function onPointerUp() {
  const d = drag
  const order = dragOrder.value
  endDrag()
  if (!d?.started) return
  suppressClick = true
  setTimeout(() => (suppressClick = false))
  const at = order.indexOf(d.row)
  if (rows.value.indexOf(d.row) === at || order.length < 2) return
  // Next to a neighbour in the new order, so rows the filters hide keep their places.
  props.api.move(d.row, at > 0 ? { row: order[at - 1], after: true } : { row: order[1], after: false })
}

function onDragKey(e) {
  if (e.key !== 'Escape') return
  e.stopPropagation()
  cancelDrag()
}
const cancelDrag = () => endDrag()

function endDrag() {
  if (drag) {
    cancelAnimationFrame(drag.raf)
    drag.ghost?.remove()
  }
  drag = null
  dragOrder.value = null
  dragging.value = null
  document.body.classList.remove('card-dragging')
  document.removeEventListener('pointermove', onPointerMove)
  document.removeEventListener('pointerup', onPointerUp)
  document.removeEventListener('pointercancel', cancelDrag)
  document.removeEventListener('keydown', onDragKey, true)
}

// Rows as keys for the cards.
const ids = new WeakMap()
let nextId = 0
const idOf = (row) => ids.get(row) ?? (ids.set(row, ++nextId), nextId)

// The card element knows its row, for the drop target.
const bindRow = (row) => (el) => el && (el.__row = row)
</script>

<template>
  <div ref="scroller" class="gallery" :class="{ movable: !sorted }">
    <div class="grid">
      <div
        v-for="card in cards"
        :key="idOf(card.row)"
        :ref="bindRow(card.row)"
        class="card"
        :class="{ dragging: dragging === card.row }"
        tabindex="0"
        @pointerdown="onPointerDown($event, card.row)"
        @click="onClick($event, card.row)"
        @keydown.enter.self="open = card.row"
      >
        <div v-if="card.title" v-node="card.title" class="card-title" />
        <div v-else class="card-title untitled">Untitled</div>
        <div v-for="f in card.fields" :key="f.field" class="card-field">
          <div class="card-label">{{ f.name }}</div>
          <div v-if="f.node" v-node="f.node" class="card-slot" />
          <div v-else class="card-empty">—</div>
        </div>
      </div>
      <button v-if="limit >= rows.length" class="new-card" title="Add a row at the end of the file and open it" @click="addCard">
        + New card
      </button>
    </div>
    <div v-if="limit < rows.length" ref="more" class="more">Showing {{ limit.toLocaleString() }} of {{ rows.length.toLocaleString() }} cards…</div>
    <p v-if="!rows.length" class="none">No rows match the filters.</p>
  </div>
  <CardPopup
    v-if="open"
    :api="api"
    :row="open"
    :rows="rows"
    :tick="tick"
    :settings="settings"
    @go="(row) => (open = row)"
    @close="open = null"
  />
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
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 14px;
  align-items: start;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px 14px 14px;
  border: 1px solid var(--line);
  background: var(--surface);
  cursor: pointer;
  user-select: none;
}
.movable .card { cursor: grab; }
.card:hover { border-color: var(--edge); }
.card:focus-visible { outline: 2px solid var(--blue); outline-offset: -2px; }
.card.dragging { opacity: 0.35; }
.card-title {
  font-weight: 600;
  font-size: 15px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
.card-title.untitled { color: var(--muted); font-weight: 400; font-style: italic; }
.card-field { min-width: 0; }
.card-label {
  margin-bottom: 1px;
  color: var(--muted-2);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.card-empty { color: var(--muted); font-size: 13px; }
.card-slot { font-size: 13px; }
.new-card {
  min-height: 96px;
  border: 1px dashed var(--line);
  background: transparent;
  color: var(--muted-2);
  font-weight: 600;
}
.new-card:hover { border-color: var(--edge); background: var(--hover); color: var(--ink); }
.more, .none { padding: 18px 0; color: var(--muted-2); font-size: 13px; text-align: center; }
</style>

<style>
/* A card's values (CsvTable's gallery API draws them; not scoped): a few lines, then cut off. */
.card .card-value,
.card-ghost .card-value {
  max-height: calc(4 * 1.45em);
  overflow: hidden;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.card-title .card-value { max-height: none; white-space: normal; line-height: 1.35; }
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
body.card-dragging, body.card-dragging * { cursor: grabbing !important; user-select: none; }
</style>
