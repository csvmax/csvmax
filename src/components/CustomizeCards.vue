<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue'

// The Gallery tab's "Customize cards": the column every card has as its title,
// which fields a card shows and in what order (drag the grips), and a Markdown
// column to show as the main content of an opened card. Changes go up by
// column name, as App keeps them: { title, fields, main }.
const props = defineProps({
  // Every column in table order: { field, title, kind, visible } (CsvTable's gallery API).
  columns: { type: Array, default: () => [] },
  // { title, fields, main } as fields, as the gallery shows them now.
  settings: { type: Object, required: true },
})
const emit = defineEmits(['update'])

const open = ref(false)
const root = ref(null)
// Fields in the order a drag shows them, before it drops; null otherwise.
const dragOrder = ref(null)
const dragField = ref(null)

const byField = computed(() => new Map(props.columns.map((c) => [c.field, c])))
const label = (c) => c.title || `Column ${props.columns.indexOf(c) + 1}`
const markdownColumns = computed(() => props.columns.filter((c) => c.kind === 'markdown'))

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
function setTitle(field) {
  emit('update', { title: byField.value.get(field)?.title ?? null, fields: names(props.settings.fields.filter((f) => f !== field)) })
}
const showAll = () => setFields(items.value.map((i) => i.c.field))
const hideAll = () => setFields([])

async function toggleOpen() {
  open.value = !open.value
  if (open.value) {
    await nextTick()
    root.value?.querySelector('.panel select')?.focus()
  }
}
function onKeydown(e) {
  if (e.key === 'Escape' && open.value) {
    e.preventDefault()
    e.stopPropagation()
    open.value = false
    root.value?.querySelector('.trigger')?.focus()
  }
}
const outside = (e) => {
  if (open.value && !root.value?.contains(e.target)) open.value = false
}
onMounted(() => document.addEventListener('pointerdown', outside))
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
    <button
      class="trigger"
      :class="{ on: open }"
      aria-haspopup="true"
      :aria-expanded="open"
      title="Choose each card's title, its fields and the main content"
      @click="toggleOpen"
    >
      Customize cards<span class="caret" />
    </button>
    <div v-if="open" class="panel" role="group" aria-label="Customize cards">
      <label class="pick">
        <span>Title</span>
        <select :value="settings.title ?? ''" @change="setTitle($event.target.value)">
          <option v-for="c in columns" :key="c.field" :value="c.field">{{ label(c) }}</option>
        </select>
      </label>
      <label class="pick" :title="markdownColumns.length ? 'An opened card shows this Markdown column as a document, with the other fields beside it' : 'Render a column as Markdown to use it here'">
        <span>Show as main content</span>
        <select :value="settings.main ?? ''" :disabled="!markdownColumns.length" @change="emit('update', { main: byField.get($event.target.value)?.title ?? null })">
          <option value="">None</option>
          <option v-for="c in markdownColumns" :key="c.field" :value="c.field">{{ label(c) }}</option>
        </select>
      </label>
      <div class="sep" />
      <div class="caption">Fields on cards</div>
      <ul class="list">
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
          </button>
          <span class="grip" title="Drag to reorder" aria-hidden="true" @pointerdown="startDrag($event, i.c.field)" />
        </li>
      </ul>
      <div class="sep" />
      <div class="all">
        <button @click="showAll">Show all</button>
        <button @click="hideAll">Hide all</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.customize { position: relative; }
.trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border: none;
  background: transparent;
  white-space: nowrap;
}
.trigger:hover, .trigger.on { background: var(--hover); }
.caret { width: 9px; height: 7px; background: currentColor; clip-path: polygon(0 0, 100% 0, 50% 100%); }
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
.all { display: flex; gap: 6px; padding: 2px 14px; }
.all button { flex: 1; padding: 4px 8px; border: 1px solid var(--edge); background: transparent; }
.all button:hover { background: var(--hover); }
</style>
