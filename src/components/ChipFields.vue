<script setup>
import { ref, computed, nextTick, onUnmounted } from 'vue'
import { NO_FILL } from '../pickers.js'
import { Icon } from '../icons.js'
import { PALETTE, chipKey, colorOf, nextColor, newOption, wordColor } from '../chips.js'

// A Chips column's settings in the Field settings dialog: single or multi select, Allow new values, One color, and
// its options: an ordered list of { name, color }, each with a swatch that opens the palette, its name edited in
// place, a grip to drag it elsewhere in the list and a × to delete it. The list starts with the column's options
// and the values cells hold that aren't options yet. The dialog asks commit() for the entry when it saves.
// For a formula's Chips format (results) it is the list alone: each value's count is how many results give it, and
// "Add values from results" adds the values results give that it doesn't have yet, each with the color a new option gets.
const props = defineProps({
  // The settings to start from: { multi, open, oneColor }.
  settings: { type: Object, required: true },
  // (multi, all) → the options to start with, [{ name, color }]; with all, every value cells hold too.
  options: { type: Function, required: true },
  // multi → the column's values (or list parts) with how many cells hold each.
  counts: { type: Function, required: true },
  // (values, multi) → how many cells hold one of them (case aside).
  usage: { type: Function, required: true },
  // A formula's Chips format: no select, new values or one color settings; counts(true) are its results' values.
  results: { type: Boolean, default: false },
})

const multi = ref(props.settings.multi)
const open = ref(props.settings.open !== false)
const oneColor = ref(props.settings.oneColor === true)
// Only when on, as types.js columnType keeps it.
const colorPart = () => (oneColor.value ? { oneColor: true } : {})

let nextId = 0
// { id, name, color, orig: the name cells know it by (null for one added here), auto: its color follows its name
// (a common word's own) until one is picked, base: its color otherwise }.
const row = (o, orig) => ({ id: nextId++, name: o.name, color: o.color, orig, auto: orig === null, base: o.color })
const rows = ref(props.options(multi.value).map((o) => row(o, o.name)))
// Options deleted here that cells knew, with where they were, for the question's Cancel.
const gone = []

const countMap = computed(() => {
  const m = new Map()
  for (const [v, n] of props.counts(multi.value)) m.set(chipKey(v), (m.get(chipKey(v)) ?? 0) + n)
  return m
})
// A formula's results are worked out, so a value counts by its name as it is now.
const uses = (r) => (props.results ? countMap.value.get(chipKey(r.name)) ?? 0 : r.orig === null ? 0 : countMap.value.get(chipKey(r.orig)) ?? 0)

/** Values cells hold (multi-select or not) that the list doesn't have yet; all of them, or only those it starts with. */
const missing = (all) => {
  const have = new Set(rows.value.map((r) => chipKey(r.name)))
  return props.options(multi.value, all).filter((o) => !have.has(chipKey(o.name)))
}
/** Add them to the list: with all, each in the color it shows; else with the color a new option gets. */
const addMissing = (all) => {
  for (const o of missing(all)) rows.value.push(row({ name: o.name, color: all ? o.color : newOption(o.name, rows.value).color }, o.name))
}
/** Allow new values on: the values cells hold that aren't options join the list now, as they would on saving. */
function setOpen(value) {
  open.value = value
  if (value) addMissing(true)
}
// Allow new values off: values cells hold that aren't options (marked in the table), for "Add values from cells".
// A formula's: values results give that the list doesn't have, for "Add values from results".
const fromResults = computed(() => {
  if (!props.results) return []
  const have = new Set(rows.value.map((r) => chipKey(r.name)))
  return props.counts(true).map(([v]) => v).filter((v) => !have.has(chipKey(v)))
})
const outside = computed(() => (props.results ? fromResults.value.length : open.value ? 0 : missing(true).length))
/** Add values from cells, or a formula's from results (in the order rows give them, each with a new option's color). */
function addOutside() {
  if (!props.results) return addMissing(true)
  for (const v of fromResults.value) rows.value.push(row(newOption(v, rows.value), null))
}
/** Multi-select on or off: values cells hold that way and the list doesn't have yet join it. */
function setMulti(value) {
  multi.value = value
  addMissing(false)
}

// Two options with one name (case aside) can't be told apart in a cell.
const problem = computed(() => {
  const seen = new Set()
  for (const r of rows.value) {
    const k = chipKey(r.name)
    if (!k) continue
    if (seen.has(k)) return `Two ${props.results ? 'values' : 'options'} are called “${r.name.trim()}”: rename or delete one.`
    seen.add(k)
  }
  return ''
})
const dupes = computed(() => {
  const n = new Map()
  for (const r of rows.value) if (chipKey(r.name)) n.set(chipKey(r.name), (n.get(chipKey(r.name)) ?? 0) + 1)
  return n
})

const paint = (name) => ({ '--hue': colorOf(name).hue, '--sat': colorOf(name).sat })
const list = ref(null)
const paletteFor = ref(null)

/** A new option (after index at, else at the end), with the next color; its name field takes the keys. */
async function addOption(at = rows.value.length) {
  const r = row({ name: '', color: nextColor(rows.value) }, null)
  rows.value.splice(at, 0, r)
  await nextTick()
  list.value?.querySelector(`[data-opt="${r.id}"] input`)?.focus()
}
/** A name typed: an option added here takes a common word's color (done is green) until a color is picked. */
function named(r) {
  if (r.auto) r.color = wordColor(r.name) ?? r.base
}
function setColor(r, color) {
  r.color = color
  r.auto = false
  paletteFor.value = null
}
function remove(i) {
  const [r] = rows.value.splice(i, 1)
  if (r.orig !== null) gone.push({ r, i })
  if (paletteFor.value === r.id) paletteFor.value = null
}

// --- Dragging options ------------------------------------------------------

const dragId = ref(null)
function startDrag(e, id) {
  if (e.button !== 0) return
  e.preventDefault()
  dragId.value = id
  paletteFor.value = null
  document.addEventListener('pointermove', onDragMove)
  document.addEventListener('pointerup', endDrag)
}
function onDragMove(e) {
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-opt]')
  const id = over && Number(over.dataset.opt)
  if (over === null || over === undefined || id === dragId.value || !list.value?.contains(over)) return
  const from = rows.value.findIndex((r) => r.id === dragId.value)
  const [moved] = rows.value.splice(from, 1)
  const rect = over.getBoundingClientRect()
  const to = rows.value.findIndex((r) => r.id === id) + (e.clientY > rect.top + rect.height / 2 ? 1 : 0)
  rows.value.splice(to, 0, moved)
}
function endDrag() {
  dragId.value = null
  document.removeEventListener('pointermove', onDragMove)
  document.removeEventListener('pointerup', endDrag)
}
onUnmounted(endDrag)

// --- Saving ----------------------------------------------------------------

const quoted = (vs) => {
  const names = vs.slice(0, 3).map((v) => `“${v}”`)
  const more = vs.length - names.length
  if (more) return `${names.join(', ')} and ${more} more`
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
}
const plural = (n) => `${n.toLocaleString()} ${n === 1 ? 'cell' : 'cells'}`
const renaming = (pairs) => pairs.map(([from, to]) => `“${from}” to “${to}”`).join(', ')

/**
 * { entry, edit, question } for saving. Options cells use that were deleted (or emptied) ask first, with edit taking
 * them out of those cells; options cells use that were renamed offer to rename them in the cells too, or keep the
 * cells as they are (question.alt). question.back() puts deleted options back in the list when the answer is no.
 */
function commit() {
  const kept = rows.value.filter((r) => r.name.trim())
  // A formula's list: no cells hold its values, so nothing to rename or take out.
  if (props.results) return { entry: { type: 'chips', options: kept.map((r) => ({ name: r.name.trim(), color: r.color })) }, edit: null, question: null }
  const entry = { type: 'chips', multi: multi.value, open: open.value, options: kept.map((r) => ({ name: r.name.trim(), color: r.color })), ...colorPart() }
  const removed = [...gone.map((g) => g.r), ...rows.value.filter((r) => r.orig !== null && !r.name.trim())]
    .map((r) => r.orig)
    .filter((v) => props.usage([v], multi.value) > 0)
  const rename = kept.filter((r) => r.orig !== null && r.name.trim() !== r.orig && props.usage([r.orig], multi.value) > 0).map((r) => [r.orig, r.name.trim()])
  if (!removed.length && !rename.length) return { entry, edit: null, question: null }
  const renamed = rename.length ? props.usage(rename.map(([from]) => from), multi.value) : 0
  if (!removed.length)
    return {
      entry,
      edit: { rename },
      question: {
        message: `Rename ${renaming(rename)} in ${plural(renamed)} too? Keeping the cells as they are leaves ${
          rename.length === 1 ? 'the old name' : 'the old names'
        } in them${open.value ? ', which come back as options' : ', marked as not an option'}.`,
        button: 'Rename in cells',
        alt: { button: 'Keep cells', edit: null },
      },
    }
  const back = () => {
    for (const { r, i } of gone.reverse()) rows.value.splice(Math.min(i, rows.value.length), 0, r)
    gone.length = 0
  }
  return {
    entry,
    edit: { remove: removed, rename },
    question: {
      message: `Remove ${quoted(removed)} from ${plural(props.usage(removed, multi.value))}? ${
        multi.value ? 'These cells will become empty, or lose that value if they hold several.' : 'These cells will become empty.'
      }${rename.length ? ` ${renaming(rename)} ${rename.length === 1 ? 'is' : 'are'} renamed in ${plural(renamed)}.` : ''}`,
      button: 'Remove',
      back,
    },
  }
}

defineExpose({ commit, problem })
</script>

<template>
  <div class="chip-fields">
    <template v-if="!results">
    <div class="mode" role="radiogroup" aria-label="Values per cell">
      <button type="button" role="radio" :aria-checked="!multi" :class="{ on: !multi }" @click="setMulti(false)">Single select</button>
      <button type="button" role="radio" :aria-checked="multi" :class="{ on: multi }" @click="setMulti(true)">Multi select</button>
    </div>
    <p class="hint">{{ multi ? 'A cell like “a, b” shows two chips and is saved as that text.' : 'Each cell is one chip.' }}</p>

    <button type="button" class="toggle" role="checkbox" :aria-checked="open" @click="setOpen(!open)">
      <span class="check" :class="{ on: open }" />Allow new values
    </button>
    <p class="hint">
      {{
        open
          ? 'A value typed or pasted into a cell joins the options, with the next color.'
          : 'Only these options can be picked; cells holding others are marked in the table.'
      }}
    </p>

    <button type="button" class="toggle" role="checkbox" :aria-checked="oneColor" @click="oneColor = !oneColor">
      <span class="check" :class="{ on: oneColor }" />One color for every chip
    </button>
    <p class="hint">{{ oneColor ? 'Every chip in the column is the same gray-blue; the options keep their colors for later.' : 'Each option shows in its own color.' }}</p>
    </template>

    <div class="label">{{ results ? 'Values' : 'Options' }} <span class="muted">{{ rows.length ? `${rows.length} · drag to reorder; ${results ? 'Group by follows this order' : 'the cell editor lists them in this order'}` : 'none yet' }}</span></div>
    <ul v-if="rows.length" ref="list" class="options" aria-label="Options">
      <li v-for="(r, i) in rows" :key="r.id" :data-opt="r.id" :class="{ dragging: dragId === r.id }">
        <span class="grip" title="Drag to reorder" aria-hidden="true" @pointerdown="startDrag($event, r.id)" />
        <button
          type="button"
          class="swatch"
          :style="paint(r.color)"
          :title="`Color: ${r.color}`"
          :aria-label="`Color of ${r.name || 'this option'}: ${r.color}`"
          :aria-expanded="paletteFor === r.id"
          @click="paletteFor = paletteFor === r.id ? null : r.id"
        />
        <input
          v-model="r.name"
          v-bind="NO_FILL"
          class="name"
          :class="{ bad: dupes.get(r.name.trim().toLowerCase()) > 1 }"
          :style="paint(r.color)"
          name="chip-option"
          spellcheck="false"
          :placeholder="results ? 'Value' : 'Option name'"
          :aria-label="results ? 'Value' : 'Option name'"
          @input="named(r)"
          @keydown.enter.prevent="addOption(i + 1)"
        />
        <span class="count" :title="results ? (uses(r) ? `${uses(r).toLocaleString()} ${uses(r) === 1 ? 'result gives' : 'results give'} it` : 'No result gives it') : uses(r) ? `${plural(uses(r))} hold it` : 'No cell holds it'">{{ uses(r) ? uses(r).toLocaleString() : '' }}</span>
        <button type="button" class="remove" :title="`Delete ${r.name || 'this option'}`" :aria-label="`Delete ${r.name || 'this option'}`" @click="remove(i)">
          <Icon name="close" />
        </button>
        <div v-if="paletteFor === r.id" class="palette" role="radiogroup" :aria-label="`Color of ${r.name || 'this option'}`">
          <button
            v-for="c in PALETTE"
            :key="c"
            type="button"
            role="radio"
            class="color"
            :class="{ on: r.color === c }"
            :style="paint(c)"
            :title="c"
            :aria-label="c"
            :aria-checked="r.color === c"
            @click="setColor(r, c)"
          >
            <Icon v-if="r.color === c" name="check" />
          </button>
        </div>
      </li>
    </ul>
    <div class="adds">
      <button type="button" class="add" @click="addOption()"><Icon name="plus" />{{ results ? 'Add value' : 'Add option' }}</button>
      <button v-if="outside" type="button" class="add" @click="addOutside">Add values from {{ results ? 'results' : 'cells' }} ({{ outside.toLocaleString() }})</button>
    </div>
    <p v-if="problem" class="hint bad">{{ problem }}</p>
  </div>
</template>

<style scoped>
.chip-fields { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
button { border: none; background: transparent; color: var(--ink); }
.mode { display: flex; align-self: flex-start; border: 1px solid var(--edge); }
.mode button { padding: 4px 12px; }
.mode button + button { border-left: 1px solid var(--line); }
.mode button:hover:not(.on) { background: var(--hover); }
.mode button.on { background: var(--fill); color: var(--fill-ink); }
.hint { margin: 0 0 4px; color: var(--muted-2); font-size: 12.5px; }
.hint.bad { color: var(--red); }
.label { display: flex; align-items: baseline; gap: 8px; margin-top: 2px; font-weight: 600; }
.muted { color: var(--muted); font-weight: 400; }
.toggle { display: flex; align-items: center; gap: 10px; align-self: flex-start; margin-top: 4px; padding: 2px 0; }
.check { flex: none; width: 12px; height: 12px; border: 1px solid var(--edge); }
.check.on { background: var(--blue); border-color: var(--blue); }

/* The options: grip, swatch, name (painted as its chip), how many cells hold it, ×; the palette opens under its row. */
.options {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: min(300px, 40vh);
  margin: 0;
  padding: 4px 0;
  overflow-y: auto;
  border: 1px solid var(--line);
  background: var(--bg);
  list-style: none;
}
.options li { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 1px 6px 1px 2px; }
.options li:hover { background: var(--hover); }
.options li.dragging { background: var(--hover); opacity: 0.6; }
.grip {
  flex: none;
  width: 18px;
  height: 22px;
  padding: 5px 4px;
  cursor: grab;
  color: var(--muted);
  background: radial-gradient(circle, currentColor 1.2px, transparent 1.6px) 0 0 / 6px 6px content-box;
  touch-action: none;
}
.grip:hover { color: var(--ink); }
/* A chip's own colors (table.css .chip), in both themes. */
.swatch, .name, .color {
  background: hsl(var(--hue) calc(65% * var(--sat, 1)) 88%);
  color: hsl(var(--hue) calc(55% * var(--sat, 1)) 24%);
}
[data-theme='dark'] .swatch, [data-theme='dark'] .name, [data-theme='dark'] .color {
  background: hsl(var(--hue) calc(28% * var(--sat, 1)) 27%);
  color: hsl(var(--hue) calc(50% * var(--sat, 1)) 84%);
}
.swatch {
  flex: none;
  width: 22px;
  height: 22px;
  border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
  border-radius: 3px;
  cursor: pointer;
}
.swatch:hover, .swatch[aria-expanded='true'] { outline: 1px solid var(--ink); outline-offset: 1px; }
.name {
  flex: 1;
  min-width: 0;
  height: 22px;
  padding: 0 6px;
  border: 1px solid transparent;
  border-radius: 3px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
}
.name::placeholder { color: inherit; opacity: 0.55; }
.name:focus { outline: none; border-color: var(--blue); }
.name.bad { border-color: var(--red); }
.count { flex: none; min-width: 3ch; color: var(--muted); font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11.5px; text-align: right; }
.remove { display: inline-flex; flex: none; align-items: center; padding: 4px; color: var(--muted-2); cursor: pointer; }
.remove:hover { background: var(--hover); color: var(--red); }
.palette {
  display: grid;
  grid-template-columns: repeat(13, 26px);
  justify-content: start;
  gap: 6px;
  flex-basis: 100%;
  margin: 2px 0 6px 50px;
  padding: 8px;
  border: 1px solid var(--edge);
  background: var(--surface);
}
.color {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 1px solid color-mix(in srgb, currentColor 30%, transparent);
  border-radius: 3px;
  cursor: pointer;
}
.color:hover { outline: 1px solid var(--muted-2); outline-offset: 1px; }
.color.on { outline: 2px solid var(--ink); outline-offset: 1px; }
.adds { display: flex; gap: 18px; }
.add { display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; padding: 2px 0; color: var(--blue); cursor: pointer; }
[data-theme='dark'] .add { color: #8fb0ef; }
.add:hover { text-decoration: underline; }
</style>
