<script setup>
import { ref, nextTick } from 'vue'
import AiPrompt from './AiPrompt.vue'
import { useDropdown } from './dropdown.js'
import { sqlPrompt } from '../prompts.js'
import { tableFiles } from '../server.js'

const props = defineProps({
  // [{ title, query }], in the order the user put them.
  reports: { type: Array, default: () => [] },
  disabled: Boolean,
  // () → the columns for the prompt, as a query sees them.
  columns: { type: Function, required: true },
  // (columns, samples, files) → the prompt's text: a base's lists its tables instead (BaseHeader).
  prompt: { type: Function, default: sqlPrompt },
  hint: { type: String, default: 'Saved SQL queries over the file' },
})
const emit = defineEmits(['open', 'new', 'delete', 'move'])

const root = ref(null)
const list = ref(null)
const { open, alignEnd, toggle, close, onKeydown, onFocusout } = useDropdown(root)
// The report whose delete is being confirmed, by index, or null.
const confirming = ref(null)
const promptColumns = ref(null)
// While a report is dragged by its handle: { from, to }, to being where it would land.
const drag = ref(null)

const titleOf = (r) => r.title.trim() || 'Untitled report'

function onTrigger(e) {
  confirming.value = null
  promptColumns.value = null
  toggle(e.detail === 0)
}

function pick(event, ...args) {
  close()
  emit(event, ...args)
}

function remove(i) {
  confirming.value = null
  emit('delete', i)
  nextTick(() => root.value?.querySelector('.item')?.focus())
}

/** Move a report by one with the arrow buttons; the focus stays on the same button of the moved row. */
async function step(i, by, e) {
  const to = i + by
  if (to < 0 || to >= props.reports.length) return
  const which = e.currentTarget.dataset.dir
  emit('move', i, to)
  await nextTick()
  const button = list.value?.children[to]?.querySelector(`[data-dir="${which}"]`)
  ;(button && !button.disabled ? button : list.value?.children[to]?.querySelector('.item'))?.focus()
}

// Dragging by the handle: with a pointer, so it works with a mouse, a pen or a finger.
function onHandleDown(i, e) {
  if (e.button !== 0) return
  e.preventDefault()
  e.currentTarget.setPointerCapture(e.pointerId)
  drag.value = { from: i, to: i }
}
function onHandleMove(e) {
  if (!drag.value) return
  const rows = [...list.value.children]
  // The row whose middle the pointer is above, or past the last.
  let to = rows.findIndex((row) => e.clientY < row.getBoundingClientRect().top + row.offsetHeight / 2)
  if (to < 0) to = rows.length
  // As an index after the dragged row is taken out.
  drag.value = { ...drag.value, to: to > drag.value.from ? to - 1 : to }
}
function onHandleUp() {
  if (!drag.value) return
  const { from, to } = drag.value
  drag.value = null
  if (from !== to) emit('move', from, to)
}

/** Where the drop line shows while dragging: above row i, or under the last one (i = length). */
function lineAt(i) {
  if (!drag.value || drag.value.from === drag.value.to) return false
  const { from, to } = drag.value
  return to < from ? i === to : i === to + 1
}

// While connected, the prompt lists the server's CSV and CSVY files a query can use.
const promptFiles = ref(null)
async function togglePrompt() {
  if (promptColumns.value) return void (promptColumns.value = null)
  const files = await tableFiles()
  promptFiles.value = files && files.map((f) => f.key)
  promptColumns.value = props.columns()
}
</script>

<template>
  <div ref="root" class="dropdown" @keydown="onKeydown" @focusout="onFocusout">
    <button
      class="trigger"
      :class="{ on: open }"
      :disabled="disabled"
      aria-haspopup="true"
      :aria-expanded="open"
      :title="hint"
      @click="onTrigger"
    >
      SQL reports<span class="caret" />
    </button>
    <div v-if="open" class="panel" :class="{ end: alignEnd }" role="group" aria-label="SQL reports">
      <ul v-if="reports.length" ref="list" class="list" :class="{ dragging: drag }">
        <li
          v-for="(r, i) in reports"
          :key="i"
          class="row"
          :class="{ moving: drag?.from === i, 'line-above': lineAt(i), 'line-below': i === reports.length - 1 && lineAt(reports.length) }"
        >
          <template v-if="confirming === i">
            <span class="confirm">Delete “{{ titleOf(r) }}”?</span>
            <button class="small danger" @click="remove(i)">Delete</button>
            <button class="small" @click="confirming = null">Cancel</button>
          </template>
          <template v-else>
            <span
              class="handle"
              title="Drag to reorder"
              aria-hidden="true"
              @pointerdown="onHandleDown(i, $event)"
              @pointermove="onHandleMove"
              @pointerup="onHandleUp"
              @pointercancel="drag = null"
            />
            <button class="item" :title="`Open and run ${titleOf(r)}`" @click="pick('open', i)">
              <span class="title" :class="{ untitled: !r.title.trim() }">{{ titleOf(r) }}</span>
              <span class="query mono">{{ r.query.replace(/\s+/g, ' ').trim() || 'No query yet' }}</span>
            </button>
            <button class="icon" data-dir="up" :disabled="i === 0" :aria-label="`Move ${titleOf(r)} up`" title="Move up" @click="step(i, -1, $event)">
              <span class="arrow up" />
            </button>
            <button
              class="icon"
              data-dir="down"
              :disabled="i === reports.length - 1"
              :aria-label="`Move ${titleOf(r)} down`"
              title="Move down"
              @click="step(i, 1, $event)"
            >
              <span class="arrow down" />
            </button>
            <button class="icon delete" :aria-label="`Delete ${titleOf(r)}`" title="Delete report" @click="confirming = i">
              <span class="x" />
            </button>
          </template>
        </li>
      </ul>
      <p v-else class="empty">No reports yet. A report is a saved query, run with a click.</p>
      <div class="sep" />
      <button class="item" @click="pick('new')"><span class="title">New report</span></button>
      <button class="item" :aria-expanded="!!promptColumns" @click="togglePrompt">
        <span class="title">Copy prompt for AI</span>
      </button>
      <AiPrompt v-if="promptColumns" :build="(samples) => prompt(promptColumns, samples, promptFiles)" @close="promptColumns = null" />
    </div>
  </div>
</template>

<style scoped src="./dropdown.css"></style>
<style scoped>
.row { position: relative; }
.handle {
  flex: none;
  width: 18px;
  margin-left: 4px;
  cursor: grab;
  touch-action: none;
  background: radial-gradient(circle, var(--muted) 1.2px, transparent 1.6px) center / 6px 6px;
  background-clip: content-box;
  padding: 10px 3px;
  box-sizing: border-box;
  opacity: 0.7;
}
.handle:hover { opacity: 1; }
.dragging, .dragging * { cursor: grabbing; user-select: none; }
.dragging .row:hover, .dragging .row:focus-within { background: transparent; }
.dragging .row.moving { background: var(--sel); }
.row.line-above::before, .row.line-below::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  background: var(--blue);
}
.row.line-above::before { top: 0; }
.row.line-below::after { bottom: 0; }
.item { padding-left: 6px; }
.panel > .item { padding-left: 14px; }
.untitled { color: var(--muted-2); font-style: italic; }
.query { max-width: 100%; overflow: hidden; color: var(--muted-2); font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.arrow { width: 9px; height: 7px; background: currentColor; }
.arrow.up { clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.arrow.down { clip-path: polygon(0 0, 100% 0, 50% 100%); }
.confirm { flex: 1; min-width: 0; padding: 9px 14px; overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.small { align-self: center; margin-right: 6px; padding: 3px 10px; border: 1px solid var(--edge); background: transparent; font-size: 12.5px; }
.small:hover { background: var(--hover); }
.small.danger { border-color: var(--red); background: var(--red); color: #fff; }
</style>
