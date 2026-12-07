<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { OPS, opOf, isActive, needsAll, mixed as mixesJoins } from '../filter.js'
import ComboBox from './ComboBox.vue'
import { Icon } from '../icons.js'

const props = defineProps({
  // [{ field, title, visible }], in table order.
  columns: { type: Array, default: () => [] },
  // (field, chips) → the column's distinct values, for suggestions in the value box; with chips, its chips.
  values: { type: Function, default: () => [] },
  // field → whether it is a multi-select Chips column, which gets the has / doesn't have conditions.
  chips: { type: Function, default: () => false },
  // field → whether it is a Checkbox column, which gets is checked / is not checked (first, and picked for a new rule).
  checks: { type: Function, default: () => false },
})
// [{ id, field, op, value, join }]; see filter.js. A join of 'all' shows as an "All of the above, and…" divider.
const rules = defineModel('rules', { type: Array, required: true })

// Suggestions offered at once; the rest are reached by typing.
const SUGGEST_LIMIT = 200

let nextId = 0
const open = ref(false)
const root = ref(null)
const panel = ref(null)
// Nudges the panel left when it would run off the right edge of the window.
const shift = ref(0)

const activeCount = computed(() => rules.value.filter(isActive).length)
const named = computed(() =>
  props.columns.map((c, i) => ({ ...c, name: (c.title || `Column ${i + 1}`) + (c.visible ? '' : ' (hidden)') }))
)
// Only worth explaining once both kinds of join are in play.
const mixed = computed(() => mixesJoins(rules.value))
// A divider only changes anything when there is an OR above it since the last one.
const canDivide = computed(() => needsAll(rules.value))

// The conditions for a rule: has / doesn't have only on multi-select Chips columns (or when already picked).
const opsFor = (r) => OPS.filter((o) => (!o.chips || o.value === r.op || props.chips(r.field)) && (!o.check || o.value === r.op || props.checks(r.field)))
// Moved to a column without chips, has and doesn't have become contains and does not contain.
const CHIPLESS = { has: 'contains', 'has-not': 'not-contains' }
// Moved to a column that isn't a Checkbox, is checked and is not checked become is not empty and is empty.
const CHECKLESS = { checked: 'not-empty', unchecked: 'empty' }

// The column values of the value box whose list is open; the list narrows them to what is typed.
const pool = ref([])
const suggest = (i) => (pool.value = props.values(rules.value[i].field, opOf(rules.value[i].op).chips === true))

function set(i, patch) {
  rules.value = rules.value.map((r, j) => (j === i ? { ...r, ...patch } : r))
}

function setField(i, field) {
  const r = rules.value[i]
  const op = CHIPLESS[r.op]
  if (op && !props.chips(field)) return set(i, { field, op })
  if (CHECKLESS[r.op] && !props.checks(field)) return set(i, { field, op: CHECKLESS[r.op] })
  // A Checkbox column starts on is checked, unless the rule already tests something.
  if (props.checks(field) && !opOf(r.op).check && !opOf(r.op).unary && r.value === '') return set(i, { field, op: 'checked' })
  set(i, { field })
}

/** A new empty rule at the end: with the last one's join, or after a divider with all. */
async function add(all = false) {
  const last = rules.value.at(-1)
  const first = props.columns.find((c) => c.visible) ?? props.columns[0]
  const join = all ? 'all' : last?.join === 'or' ? 'or' : 'and'
  const field = last?.field ?? first?.field
  rules.value = [...rules.value, { id: nextId++, field, op: field !== undefined && props.checks(field) ? 'checked' : 'contains', value: '', join }]
  await nextTick()
  root.value?.querySelector('.rule:last-child select')?.focus()
}

/** A rule's divider stays with the rule below it, unless that one starts its own. */
function remove(i) {
  const next = rules.value[i + 1]
  const keep = rules.value[i].join === 'all' && next && next.join !== 'all'
  rules.value = rules.value.filter((_, j) => j !== i).map((r) => (keep && r === next ? { ...r, join: 'all' } : r))
}

const clear = () => (rules.value = [])

async function toggleOpen() {
  open.value = !open.value
  if (!open.value) return
  shift.value = 0
  if (!rules.value.length) add()
  await nextTick()
  const over = panel.value.getBoundingClientRect().right - (innerWidth - 12)
  if (over > 0) shift.value = -over
}

function close(refocus = false) {
  open.value = false
  if (refocus) root.value?.querySelector('.trigger')?.focus()
}

function onKeydown(e) {
  // Handled: a desktop window it is in (BaseApp) stays open.
  if (e.key === 'Escape') {
    if (open.value) e.preventDefault()
    return close(true)
  }
}

const outside = (e) => {
  if (open.value && !root.value?.contains(e.target)) close()
}
onMounted(() => document.addEventListener('pointerdown', outside))
onUnmounted(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <div ref="root" class="filter-menu" @keydown="onKeydown">
    <button
      class="trigger"
      :class="{ on: open }"
      :disabled="!columns.length"
      aria-haspopup="dialog"
      :aria-expanded="open"
      title="Show only rows whose columns match some conditions"
      @click="toggleOpen"
    >
      Filter<span v-if="activeCount" class="count">{{ activeCount }} active</span><span class="caret" />
    </button>
    <div v-if="open" ref="panel" class="panel" role="dialog" aria-label="Filter rows" :style="{ left: `${shift}px` }">
      <div class="rules">
        <template v-for="(r, i) in rules" :key="r.id">
          <div v-if="i > 0 && r.join === 'all'" class="divider">
            <span>All of the above, and…</span>
            <button
              class="remove"
              title="Remove this divider: the filter below joins the one above with AND"
              aria-label="Remove this divider"
              @click="set(i, { join: 'and' })"
            >
              <span class="x" />
            </button>
          </div>
          <div class="rule" :class="{ idle: !isActive(r) }">
            <span v-if="i === 0 || r.join === 'all'" class="where">Where</span>
            <div v-else class="join" role="radiogroup" aria-label="Combine with the filter above">
              <button role="radio" :aria-checked="r.join !== 'or'" :class="{ on: r.join !== 'or' }" @click="set(i, { join: 'and' })">
                AND
              </button>
              <button role="radio" :aria-checked="r.join === 'or'" :class="{ on: r.join === 'or' }" @click="set(i, { join: 'or' })">
                OR
              </button>
            </div>
            <span class="pick">
              <select :value="r.field" aria-label="Column" @change="setField(i, $event.target.value)">
                <option v-for="c in named" :key="c.field" :value="c.field">{{ c.name }}</option>
              </select>
              <Icon name="chevron-down" class="arrow" />
            </span>
            <span class="pick">
              <select :value="r.op" aria-label="Condition" @change="set(i, { op: $event.target.value })">
                <option v-for="o in opsFor(r)" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
              <Icon name="chevron-down" class="arrow" />
            </span>
            <ComboBox
              v-if="!opOf(r.op).unary"
              :model-value="r.value"
              :options="pool"
              :limit="SUGGEST_LIMIT"
              name="filter-value"
              placeholder="Value"
              aria-label="Value"
              @open="suggest(i)"
              @update:model-value="set(i, { value: $event })"
              @pick="set(i, { value: $event })"
            >
              <template #arrow><Icon name="chevron-down" /></template>
            </ComboBox>
            <span v-else class="no-value" />
            <button class="remove" title="Remove this filter" aria-label="Remove this filter" @click="remove(i)">
              <span class="x" />
            </button>
          </div>
        </template>
        <p v-if="!rules.length" class="none">No filters. Add one to show only the rows that match.</p>
      </div>
      <p v-if="mixed" class="hint">AND is applied before OR: a AND b OR c means (a AND b) OR c.</p>
      <div class="foot">
        <button class="add" @click="add()"><span class="plus" />Add filter</button>
        <button
          v-if="canDivide"
          class="add"
          title="Add a filter that every row shown has to pass, whatever the filters above it combine with OR"
          @click="add(true)"
        >
          <span class="plus" />All of the above, and…
        </button>
        <div class="spacer" />
        <button :disabled="!rules.length" @click="clear">Clear all</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.filter-menu { position: relative; }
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
  padding: 0 6px;
  background: var(--yellow);
  color: #141414;
  font-size: 12px;
  font-weight: 600;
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
  width: 620px;
  max-width: calc(100vw - 24px);
  max-height: min(70vh, 560px);
  border: 2px solid var(--edge);
  background: var(--surface);
  font-size: 13px;
}
.rules {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
  padding: 12px 12px 6px;
  overflow-y: auto;
}
.rule {
  display: grid;
  grid-template-columns: 76px minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.2fr) 28px;
  align-items: center;
  gap: 6px;
}
.where { font-weight: 600; letter-spacing: 0.02em; padding-left: 2px; }
.join { display: flex; height: 28px; border: 1px solid var(--edge); }
.join button {
  flex: 1;
  padding: 0;
  border: none;
  background: transparent;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
.join button + button { border-left: 1px solid var(--edge); }
.join button:hover:not(.on) { background: var(--hover); }
.join button.on { background: var(--fill); color: var(--fill-ink); }
/* Every box in a row (column, condition, value) alike: the app's select/input look (1px edge, 1px blue focus
   ring over it) at one height, with the same chevron at the right. */
.pick { position: relative; display: flex; min-width: 0; }
select, .rule :deep(.combo input) {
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
.rule :deep(.combo input::placeholder) { color: var(--muted); opacity: 1; }
select:focus, .rule :deep(.combo input:focus) { outline: 1px solid var(--blue); outline-offset: -1px; }
/* The selects' arrow is centered where the value box's list button centers its own (see ComboBox): 12px from the right. */
.arrow {
  position: absolute;
  top: 50%;
  right: 5px;
  font-size: 14px;
  translate: 0 -50%;
  pointer-events: none;
}
.rule :deep(.combo-toggle) { right: 1px; width: 22px; color: var(--ink); font-size: 14px; }
/* The value's suggestions are only fetched when its list opens, so its button starts disabled: it looks like the
   others and lets a click through to the box, which opens the list. */
.rule :deep(.combo-toggle:disabled) { opacity: 1; pointer-events: none; }
/* A rule still waiting for its value filters nothing: its value box has a softer edge until one is typed. */
.rule.idle :deep(.combo input:not(:focus)) { border-color: color-mix(in srgb, var(--edge) 45%, var(--surface)); }
.remove {
  display: grid;
  place-items: center;
  height: 28px;
  border: none;
  background: transparent;
}
.remove:hover { background: var(--hover); }
.x { position: relative; width: 10px; height: 10px; }
.x::before, .x::after {
  content: '';
  position: absolute;
  inset: 4px -1px;
  background: currentColor;
  transform: rotate(45deg);
}
.x::after { transform: rotate(-45deg); }
.divider {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 2px 0;
  padding-left: 2px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
}
.divider::after { content: ''; flex: 1; border-top: 1px solid var(--edge); order: 1; }
.divider .remove { order: 2; width: 28px; height: 22px; color: var(--muted); }
.divider .remove:hover { color: var(--ink); }
.none, .hint { margin: 0; color: var(--muted); }
.none { padding: 4px 2px; }
.hint { padding: 0 14px 6px; font-size: 12px; }
.foot {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  border-top: 1px solid var(--line);
}
.spacer { flex: 1; }
.foot button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border: none;
  background: transparent;
}
.foot button:hover:not(:disabled) { background: var(--hover); }
.foot button:disabled { color: var(--muted); cursor: default; }
.add { font-weight: 600; }
.plus { position: relative; width: 10px; height: 10px; }
.plus::before, .plus::after {
  content: '';
  position: absolute;
  inset: 4px 0;
  background: currentColor;
}
.plus::after { inset: 0 4px; }

@media (max-width: 640px) {
  .rule {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 28px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line-soft);
  }
  .where, .join { grid-column: 1 / 3; justify-self: start; min-width: 96px; }
  .remove { grid-row: 1; grid-column: 3; }
  .combo, .no-value { grid-column: 1 / -1; }
  .no-value { display: none; }
}
</style>
