<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { NO_FILL } from '../pickers.js'
import { ROW_TITLE, canBeMain, canBeImage } from './CardPopup.vue'

// Customize cards, a panel under its toolbar button (App.vue), which toggles it: the column every card has as its title,
// which fields a card shows and in what order (drag the grips), a Markdown or Long text column (or a Server path
// one to Markdown files) to show as the main content of an opened card, a URL or Server path column of images as
// its main image, whether cards show that image on top, or only that image (image-only cards: the title, the fields
// and the cover don't show on them, so they are grayed). Changes go up by column name, as App keeps them
// ('update' with { fields, cover, only }); the title, main content and main image are the card popup's setting too,
// one ⌘Z each ('card' with fields, as Customize popup's 'customize': see App's setCard).
const props = defineProps({
  // Every column in table order: { field, title, kind, visible } (CsvTable's gallery API).
  columns: { type: Array, default: () => [] },
  // { title, fields, main, image, cover, only } as fields (title may be ROW_TITLE), as the gallery shows them now.
  settings: { type: Object, required: true },
})
const emit = defineEmits(['update', 'card', 'close'])

const root = ref(null)
// Fields in the order a drag shows them, before it drops; null otherwise.
const dragOrder = ref(null)
const dragField = ref(null)

const byField = computed(() => new Map(props.columns.map((c) => [c.field, c])))
const label = (c) => c.title || `Column ${props.columns.indexOf(c) + 1}`
const markdownColumns = computed(() => props.columns.filter(canBeMain))
const imageColumns = computed(() => props.columns.filter(canBeImage))
// Image-only cards: what doesn't show on them is grayed. The title still works (the card's hover tip and the
// popup's title), so it stays at full strength, marked "shown on hover".
const only = computed(() => props.settings.only && !!props.settings.image)

// Shown fields first, in their order, then the others in table order; the title column isn't listed.
const items = computed(() => {
  const on = new Set(props.settings.fields)
  const shown = props.settings.fields.map((f) => byField.value.get(f)).filter(Boolean)
  const rest = props.columns.filter((c) => c.field !== props.settings.title && !on.has(c.field))
  const list = [...shown, ...rest].map((c) => ({ c, on: on.has(c.field) }))
  if (!dragOrder.value) return list
  const map = new Map(list.map((i) => [i.c.field, i]))
  return dragOrder.value.map((f) => map.get(f)).filter(Boolean)
})

const names = (fields) => fields.map((f) => byField.value.get(f)?.title).filter((n) => n !== undefined)
const setFields = (fields) => emit('update', { fields: names(fields) })

function toggle(item) {
  const f = props.settings.fields
  setFields(item.on ? f.filter((x) => x !== item.c.field) : [...f, item.c.field])
}
const showAll = () => setFields(items.value.map((i) => i.c.field))
const hideAll = () => setFields([])

function onKeydown(e) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('close')
    root.value?.parentElement?.querySelector('.customize-trigger')?.focus()
  }
}
// The toolbar button is beside the panel: a click on it toggles the panel instead.
const outside = (e) => {
  if (!root.value?.parentElement?.contains(e.target)) emit('close')
}
onMounted(() => {
  document.addEventListener('pointerdown', outside)
  root.value?.querySelector('select')?.focus()
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', outside)
  endDrag()
})

// --- Dragging fields -----------------------------------------------------

function startDrag(e, field) {
  if (e.button !== 0) return
  e.preventDefault()
  dragField.value = field
  dragOrder.value = items.value.map((i) => i.c.field)
  document.addEventListener('pointermove', onDragMove)
  document.addEventListener('pointerup', onDragEnd)
  document.body.classList.add('card-dragging')
}
function onDragMove(e) {
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-field]')
  const field = over?.dataset.field
  if (!field || field === dragField.value || !root.value?.contains(over)) return
  const rect = over.getBoundingClientRect()
  const order = dragOrder.value.filter((f) => f !== dragField.value)
  order.splice(order.indexOf(field) + (e.clientY > rect.top + rect.height / 2 ? 1 : 0), 0, dragField.value)
  dragOrder.value = order
}
function onDragEnd() {
  const order = dragOrder.value
  const on = new Set(props.settings.fields)
  endDrag()
  if (!order) return
  const next = order.filter((f) => on.has(f))
  if (next.some((f, i) => f !== props.settings.fields[i])) setFields(next)
}
function endDrag() {
  dragField.value = null
  dragOrder.value = null
  document.body.classList.remove('card-dragging')
  document.removeEventListener('pointermove', onDragMove)
  document.removeEventListener('pointerup', onDragEnd)
}
</script>

<template>
  <div ref="root" class="customize" @keydown="onKeydown">
    <div class="panel" role="dialog" aria-label="Customize cards">
      <div class="head">Customize cards</div>
      <label class="pick" :title="only ? 'Cards show it on hover only; the card popup has it as its title' : ''">
        <span>Title<small v-if="only" class="hover-hint">shown on hover</small></span>
        <select :value="settings.title ?? ROW_TITLE" v-bind="NO_FILL" @change="emit('card', { title: $event.target.value })">
          <option :value="ROW_TITLE">Row number</option>
          <option v-for="c in columns" :key="c.field" :value="c.field">{{ label(c) }}</option>
        </select>
      </label>
      <label class="pick" :title="markdownColumns.length ? 'An opened card shows this Markdown or Long text column (or the Markdown file a Server path names) as a document, with the other fields beside it' : 'Make a column Markdown, Long text, or Server path to Markdown files (Edit field…) to use it here'">
        <span>Show as main content</span>
        <select :value="settings.main ?? ''" v-bind="NO_FILL" :disabled="!markdownColumns.length" @change="emit('card', { main: $event.target.value || null })">
          <option value="">None</option>
          <option v-for="c in markdownColumns" :key="c.field" :value="c.field">{{ label(c) }}</option>
        </select>
      </label>
      <label class="pick" :title="imageColumns.length ? 'An opened card shows this image above its fields' : 'Make a column URL, or Server path to images (Edit field…), to use it here'">
        <span>Main image</span>
        <select :value="settings.image ?? ''" v-bind="NO_FILL" :disabled="!imageColumns.length" @change="emit('card', { image: $event.target.value || null })">
          <option value="">None</option>
          <option v-for="c in imageColumns" :key="c.field" :value="c.field">{{ label(c) }}</option>
        </select>
      </label>
      <button
        class="toggle cover"
        role="menuitemcheckbox"
        :aria-checked="settings.cover"
        :disabled="!settings.image || only"
        title="Each card shows its main image on top. Only cards on screen load theirs."
        @click="emit('update', { cover: !settings.cover })"
      >
        <span class="check" :class="{ on: settings.cover && !!settings.image }" />Show main image on cards
      </button>
      <button
        class="toggle cover"
        role="menuitemcheckbox"
        :aria-checked="only"
        :disabled="!settings.image"
        title="Each card is its main image alone, whole, in rows that fill the width. Only cards on screen load theirs."
        @click="emit('update', { only: !settings.only })"
      >
        <span class="check" :class="{ on: only }" />Show only main image
      </button>
      <p v-if="only" class="only-note">Cards show only their image: fields and image on top don’t show on cards, and the title shows on hover. The popup still shows them.</p>
      <div class="sep" />
      <div class="caption" :class="{ dim: only }">Fields on cards</div>
      <ul class="list" :class="{ dim: only }" :inert="only">
        <li
          v-for="i in items"
          :key="i.c.field"
          :data-field="i.c.field"
          class="item"
          :class="{ dragging: dragField === i.c.field }"
        >
          <button role="menuitemcheckbox" :aria-checked="i.on" class="toggle" @click="toggle(i)">
            <span class="check" :class="{ on: i.on }" /><span class="name" :class="{ untitled: !i.c.title }">{{ label(i.c) }}</span>
            <span v-if="i.c.field === settings.main" class="note">main</span>
            <span v-else-if="i.c.field === settings.image" class="note">image</span>
          </button>
          <span class="grip" title="Drag to reorder" aria-hidden="true" @pointerdown="startDrag($event, i.c.field)" />
        </li>
      </ul>
      <div class="sep" />
      <div class="all" :class="{ dim: only }" :inert="only">
        <button @click="showAll">Show all</button>
        <button @click="hideAll">Hide all</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.panel {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  width: 300px;
  padding: 8px 0 6px;
  border: 2px solid var(--edge);
  background: var(--surface);
  font-size: 13px;
}
.head { padding: 2px 14px 8px; font-weight: 600; }
.pick { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 4px 14px; }
.pick > span { font-weight: 600; white-space: nowrap; }
.pick select {
  min-width: 0;
  max-width: 150px;
  padding: 4px 6px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
}
.pick select:disabled { opacity: 0.5; }
.hover-hint { display: block; color: var(--muted-2); font-size: 11px; font-weight: 400; }
.sep { height: 1px; margin: 6px 0; background: var(--line); }
.caption { padding: 2px 14px 4px; color: var(--muted-2); font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
.list { margin: 0; padding: 0; list-style: none; max-height: min(360px, 50vh); overflow: auto; }
.item { display: flex; align-items: center; }
.item:hover { background: var(--hover); }
.item.dragging { background: var(--hover); opacity: 0.6; }
.toggle {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 6px 4px 6px 14px;
  border: none;
  background: transparent;
  text-align: left;
}
.toggle.cover { flex: none; padding: 6px 14px; }
.toggle.cover:hover:not(:disabled) { background: var(--hover); }
.toggle.cover:disabled { opacity: 0.5; cursor: default; }
.check { flex: none; width: 12px; height: 12px; border: 1px solid var(--edge); }
.check.on { background: var(--blue); border-color: var(--blue); }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name.untitled { color: var(--muted-2); font-style: italic; }
.note { margin-left: auto; padding: 0 5px; border: 1px solid var(--line); color: var(--muted-2); font-size: 11px; }
.grip {
  flex: none;
  width: 22px;
  height: 22px;
  margin-right: 8px;
  cursor: grab;
  color: var(--muted);
  background: radial-gradient(circle, currentColor 1.2px, transparent 1.6px) 0 0 / 6px 6px content-box;
  padding: 5px 6px;
  touch-action: none;
}
.grip:hover { color: var(--ink); }
.dim { opacity: 0.45; }
.only-note { margin: 2px 14px 4px; color: var(--muted-2); font-size: 12px; line-height: 1.4; }
.all { display: flex; gap: 6px; padding: 2px 14px; }
.all button { flex: 1; padding: 4px 8px; border: 1px solid var(--edge); background: transparent; }
.all button:hover { background: var(--hover); }
</style>
