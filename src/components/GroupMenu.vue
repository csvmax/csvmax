<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { Icon } from '../icons.js'

const props = defineProps({
  // [{ field, title, visible }], in table order.
  columns: { type: Array, default: () => [] },
  // The levels the rows are grouped by now, [{ field, title, dir }], outermost first (CsvTable's group event).
  groups: { type: Array, default: () => [] },
  // Most levels, one inside another.
  max: { type: Number, default: 3 },
})
// set: the levels as they should be, [{ field, dir }]; all: Collapse all (false) or Expand all (true).
const emit = defineEmits(['set', 'all'])

const open = ref(false)
const root = ref(null)
const panel = ref(null)
// Nudges the panel left when it would run off the right edge of the window.
const shift = ref(0)
// The level being dragged to another place, by index, and the place it would go.
const dragging = ref(null)
const over = ref(null)

const named = computed(() =>
  props.columns.map((c, i) => ({ ...c, name: (c.title || `Column ${i + 1}`) + (c.visible ? '' : ' (hidden)') }))
)
const levels = computed(() => props.groups.map(({ field, dir }) => ({ field, dir })))
// A column is grouped by once: each level's list offers the columns no other level has.
const choices = (i) => named.value.filter((c) => !levels.value.some((g, j) => j !== i && g.field === c.field))
const canAdd = computed(() => levels.value.length < props.max && choices(-1).length > 0)

const set = (list) => emit('set', list)
const patch = (i, change) => set(levels.value.map((g, j) => (j === i ? { ...g, ...change } : g)))
const remove = (i) => set(levels.value.filter((_, j) => j !== i))
function move(from, to) {
  if (to < 0 || to >= levels.value.length || from === to) return
  const list = levels.value.slice()
  const [g] = list.splice(from, 1)
  list.splice(to, 0, g)
  set(list)
}

async function add(field) {
  if (!field) return
  set([...levels.value, { field, dir: 'asc' }])
  await nextTick()
  root.value?.querySelector('.add-level select')?.blur()
}

async function toggleOpen() {
  open.value = !open.value
  if (!open.value) return
  shift.value = 0
  await nextTick()
  const over = panel.value.getBoundingClientRect().right - (innerWidth - 12)
  if (over > 0) shift.value = -over
  panel.value.querySelector('select')?.focus()
}

function close(refocus = false) {
  open.value = false
  if (refocus) root.value?.querySelector('.trigger')?.focus()
}

function onKeydown(e) {
  // Handled: a desktop window it is in (BaseApp) stays open.
  if (e.key === 'Escape') {
    if (open.value) e.preventDefault()
    close(true)
  }
}

// Reordering by dragging a level's grip (the arrows do it by keyboard).
function onDragStart(e, i) {
  dragging.value = i
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', String(i))
}
function onDragOver(e, i) {
  if (dragging.value === null) return
  e.preventDefault()
  over.value = i
}
function onDrop(i) {
  if (dragging.value !== null) move(dragging.value, i)
  dragging.value = over.value = null
}
const onDragEnd = () => (dragging.value = over.value = null)

const outside = (e) => {
  if (open.value && !root.value?.contains(e.target)) close()
}
onMounted(() => document.addEventListener('pointerdown', outside))
onUnmounted(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <div ref="root" class="group-menu" @keydown="onKeydown">
    <button
      class="trigger"
      :class="{ on: open }"
      :disabled="!columns.length"
      aria-haspopup="dialog"
      :aria-expanded="open"
      title="Group rows by the values of up to three columns"
      @click="toggleOpen"
    >
      Group<span v-if="groups.length" class="count">{{ groups.length === 1 ? groups[0].title || 'by 1 field' : `by ${groups.length} fields` }}</span
      ><span class="caret" />
    </button>
    <div v-if="open" ref="panel" class="panel" role="dialog" aria-label="Group rows" :style="{ left: `${shift}px` }">
      <div class="levels">
        <div
          v-for="(g, i) in levels"
          :key="g.field"
          class="level"
          :class="{ over: over === i && dragging !== i, lifted: dragging === i }"
          @dragover="onDragOver($event, i)"
          @drop.prevent="onDrop(i)"
        >
          <span
            class="grip"
            draggable="true"
            title="Drag to reorder"
            @dragstart="onDragStart($event, i)"
            @dragend="onDragEnd"
          ><Icon name="grip" /></span>
          <span class="label">{{ i ? 'then by' : 'Group by' }}</span>
          <span class="pick">
            <select :value="g.field" aria-label="Column" @change="patch(i, { field: $event.target.value })">
              <option v-for="c in choices(i)" :key="c.field" :value="c.field">{{ c.name }}</option>
            </select>
            <Icon name="chevron-down" class="arrow" />
          </span>
          <div class="dir" role="radiogroup" aria-label="Order of the groups">
            <button role="radio" :aria-checked="g.dir !== 'desc'" :class="{ on: g.dir !== 'desc' }" @click="patch(i, { dir: 'asc' })">A → Z</button>
            <button role="radio" :aria-checked="g.dir === 'desc'" :class="{ on: g.dir === 'desc' }" @click="patch(i, { dir: 'desc' })">Z → A</button>
          </div>
          <button class="icon-button" :disabled="i === 0" title="Move up a level" aria-label="Move up a level" @click="move(i, i - 1)">
            <Icon name="chevron-up" />
          </button>
          <button
            class="icon-button"
            :disabled="i === levels.length - 1"
            title="Move down a level"
            aria-label="Move down a level"
            @click="move(i, i + 1)"
          >
            <Icon name="chevron-down" />
          </button>
          <button class="icon-button" title="Remove this level" aria-label="Remove this level" @click="remove(i)"><Icon name="x" /></button>
        </div>
        <div v-if="canAdd" :key="levels.length" class="add-level">
          <span class="label">{{ levels.length ? 'then by' : 'Group by' }}</span>
          <span class="pick">
            <select value="" :aria-label="levels.length ? 'Add a subgroup' : 'Pick a field to group by'" @change="add($event.target.value)">
              <option value="" disabled>{{ levels.length ? 'Add a subgroup…' : 'Pick a field…' }}</option>
              <option v-for="c in choices(-1)" :key="c.field" :value="c.field">{{ c.name }}</option>
            </select>
            <Icon name="chevron-down" class="arrow" />
          </span>
        </div>
        <p v-else-if="levels.length >= max" class="none">Up to {{ max }} levels.</p>
      </div>
      <div class="foot">
        <button :disabled="!levels.length" @click="emit('all', false)">Collapse all</button>
        <button :disabled="!levels.length" @click="emit('all', true)">Expand all</button>
        <div class="spacer" />
        <button :disabled="!levels.length" @click="set([])">Clear</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.group-menu { position: relative; }
.trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border: none;
  background: transparent;
  white-space: nowrap;
}
.trigger:hover:not(:disabled), .trigger.on { background: var(--hover); }
.trigger:disabled { color: var(--muted); cursor: default; }
.count {
  max-width: 14em;
  overflow: hidden;
  padding: 0 6px;
  background: var(--yellow);
  color: #141414;
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
}
.caret {
  width: 9px;
  height: 7px;
  background: currentColor;
  clip-path: polygon(0 0, 100% 0, 50% 100%);
}
.panel {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  width: 540px;
  max-width: calc(100vw - 24px);
  border: 2px solid var(--edge);
  background: var(--surface);
  font-size: 13px;
}
.levels {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 12px 8px;
}
.level, .add-level {
  display: grid;
  grid-template-columns: 18px 64px minmax(0, 1fr) 112px 28px 28px 28px;
  align-items: center;
  gap: 6px;
}
.add-level .label { grid-column: 2; }
.add-level .pick { grid-column: 3; }
.level.over { box-shadow: 0 -2px 0 var(--blue); }
.level.lifted { opacity: 0.45; }
.grip { display: grid; place-items: center; height: 28px; color: var(--muted); cursor: grab; }
.label { font-weight: 600; letter-spacing: 0.02em; white-space: nowrap; }
.pick { position: relative; display: flex; min-width: 0; }
select {
  width: 100%;
  min-width: 0;
  height: 28px;
  padding: 0 24px 0 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  appearance: none;
}
select:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.add-level select:invalid, .add-level select { color: var(--muted-2); }
.arrow {
  position: absolute;
  top: 50%;
  right: 5px;
  font-size: 14px;
  translate: 0 -50%;
  pointer-events: none;
}
.dir { display: flex; height: 28px; border: 1px solid var(--edge); }
.dir button {
  flex: 1;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.dir button + button { border-left: 1px solid var(--edge); }
.dir button:hover:not(.on) { background: var(--hover); }
.dir button.on { background: var(--fill); color: var(--fill-ink); }
.icon-button {
  display: grid;
  place-items: center;
  height: 28px;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 14px;
}
.icon-button:hover:not(:disabled) { background: var(--hover); }
.icon-button:disabled { color: var(--line); cursor: default; }
.none { margin: 0; padding: 2px; color: var(--muted); }
.foot {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  border-top: 1px solid var(--line);
}
.spacer { flex: 1; }
.foot button {
  padding: 5px 10px;
  border: none;
  background: transparent;
}
.foot button:hover:not(:disabled) { background: var(--hover); }
.foot button:disabled { color: var(--muted); cursor: default; }

@media (max-width: 640px) {
  .level, .add-level { grid-template-columns: 18px minmax(0, 1fr) 96px 28px 28px 28px; }
  .label { display: none; }
  .add-level .pick { grid-column: 2 / 4; }
}
</style>
