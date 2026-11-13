<script setup>
import { ref, computed } from 'vue'
import { NO_FILL } from '../pickers.js'

// A Chips column's settings in the Field settings dialog: single or multi select, and its values.
// With "Allow new values" on (open), nothing about the values cells hold is kept: the column's values show
// read-only with their counts, worked out live, and only extra values no cell uses yet are saved. Off
// (restricted), the dictionary is the whole list of allowed values, edited one per line; cells outside it
// are flagged. One colour paints every chip the same rather than one colour per value. The dialog asks commit()
// for the entry when it saves.
const props = defineProps({
  // The settings to start from: { multi, open: true, extra } or { multi, open: false, dictionary }, with oneColor.
  settings: { type: Object, required: true },
  // The column's chips entry now, or null when it isn't Chips yet: taking values the cells use out of its
  // dictionary asks first.
  saved: { type: Object, default: null },
  // multi → the column's values (or list parts) with how many cells hold each, most used first.
  counts: { type: Function, required: true },
  // (values, multi) → how many cells hold one of them (case aside).
  usage: { type: Function, required: true },
})

const multi = ref(props.settings.multi)
const open = ref(props.settings.open !== false)
const oneColor = ref(props.settings.oneColor === true)
// Only when on, as types.js columnType keeps it.
const colorPart = () => (oneColor.value ? { oneColor: true } : {})
// Values match cells ignoring case and surrounding spaces, as the editor matches them.
const key = (v) => v.trim().toLowerCase()
const values = computed(() => props.counts(multi.value))
const usedKeys = computed(() => new Set(values.value.map(([v]) => key(v))))
const extraText = ref(open.value ? props.settings.extra.filter((v) => !usedKeys.value.has(key(v))).join('\n') : '')
/** The column's values, then the extras none of them is. */
const prefill = () => [...values.value.map(([v]) => v), ...linesOf(extraText.value).filter((v) => !usedKeys.value.has(key(v)))].join('\n')
const dictText = ref(open.value ? '' : props.settings.dictionary.join('\n'))

/** Distinct values of a box, one per line (and comma-separated in multi-select), as typed. */
function linesOf(text) {
  const all = text.split('\n').flatMap((line) => (multi.value ? line.split(',') : [line]))
  const seen = new Set()
  return all.map((v) => v.trim()).filter((v) => v && !seen.has(key(v)) && seen.add(key(v)))
}

/**
 * Off: the dictionary starts from the values cells use, then the extras. On again: only the entries no
 * cell uses stay, as extras; nothing is asked.
 */
function setOpen(value) {
  if (value === open.value) return
  if (value) extraText.value = linesOf(dictText.value).filter((v) => !usedKeys.value.has(key(v))).join('\n')
  else dictText.value = prefill()
  open.value = value
}

/** Append the column's values the dictionary doesn't have yet. */
function addMissing() {
  const have = new Set(linesOf(dictText.value).map(key))
  const missing = values.value.map(([v]) => v).filter((v) => !have.has(key(v)))
  if (missing.length) dictText.value = [dictText.value.replace(/\n+$/, ''), ...missing].filter(Boolean).join('\n')
}

const list = (vs) => {
  const names = vs.slice(0, 3).map((v) => `“${v}”`)
  const more = vs.length - names.length
  if (more) return `${names.join(', ')} and ${more} more`
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
}
const plural = (n) => `${n.toLocaleString()} ${n === 1 ? 'cell' : 'cells'}`

/**
 * { entry, edit, question } for saving. Open: the extras no cell uses. Restricted: the dictionary; when
 * values cells use were taken out of the saved dictionary, question asks first (Remove, or Rename when one
 * value was swapped for another on the same line), with edit what to do to those cells; question.back()
 * puts the values back in the list when the answer is no.
 */
function commit() {
  if (open.value) {
    const extra = linesOf(extraText.value).filter((v) => !usedKeys.value.has(key(v)))
    return { entry: { type: 'chips', multi: multi.value, open: true, extra, ...colorPart() }, edit: null, question: null }
  }
  const next = linesOf(dictText.value)
  const entry = { type: 'chips', multi: multi.value, open: false, dictionary: next, ...colorPart() }
  const old = props.saved?.open === false ? props.saved.dictionary : []
  const keep = new Set(next.map(key))
  const had = new Set(old.map(key))
  const removed = old.map((v, i) => [v, i]).filter(([v]) => !keep.has(key(v)))
  const used = removed.filter(([v]) => props.usage([v], multi.value) > 0)
  if (!used.length) return { entry, edit: null, question: null }
  const back = () => {
    const lines = linesOf(dictText.value)
    for (const [v, i] of removed) lines.splice(Math.min(i, lines.length), 0, v)
    dictText.value = lines.join('\n')
  }
  const added = next.filter((v) => !had.has(key(v)))
  if (removed.length === 1 && added.length === 1 && next.indexOf(added[0]) === removed[0][1]) {
    const [from] = removed[0]
    const to = added[0]
    return {
      entry,
      edit: { rename: [from, to] },
      question: { message: `Rename “${from}” to “${to}” in ${plural(props.usage([from], multi.value))}?`, button: 'Rename', back },
    }
  }
  const vs = used.map(([v]) => v)
  return {
    entry,
    edit: { remove: vs },
    question: {
      message: `Remove ${list(vs)} from ${plural(props.usage(vs, multi.value))}? ${
        multi.value ? 'These cells will become empty, or lose that value if they hold several.' : 'These cells will become empty.'
      }`,
      button: 'Remove',
      back,
    },
  }
}

defineExpose({ commit })
</script>

<template>
  <div class="chip-fields">
    <div class="mode" role="radiogroup" aria-label="Values per cell">
      <button type="button" role="radio" :aria-checked="!multi" :class="{ on: !multi }" @click="multi = false">Single select</button>
      <button type="button" role="radio" :aria-checked="multi" :class="{ on: multi }" @click="multi = true">Multi select</button>
    </div>
    <p class="hint">{{ multi ? 'A cell like “a, b” shows two chips and is saved as that text.' : 'Each cell is one chip.' }}</p>

    <button type="button" class="toggle" role="checkbox" :aria-checked="open" @click="setOpen(!open)">
      <span class="check" :class="{ on: open }" />Allow new values
    </button>
    <p class="hint">
      {{
        open
          ? 'Any value can be typed; the picker offers the column’s values, most used first, and the extra values below.'
          : 'Only these values can be picked; cells holding others are marked in the table.'
      }}
    </p>

    <button type="button" class="toggle" role="checkbox" :aria-checked="oneColor" @click="oneColor = !oneColor">
      <span class="check" :class="{ on: oneColor }" />One colour for every chip
    </button>
    <p class="hint">{{ oneColor ? 'Every chip in the column is the same gray-blue.' : 'Each value gets a colour of its own.' }}</p>

    <template v-if="open">
      <div class="label">Values in this column <span class="muted">{{ values.length ? `${values.length} · worked out from the cells` : 'none yet' }}</span></div>
      <ul v-if="values.length" class="values" aria-label="Values in this column">
        <li v-for="[v, n] in values" :key="v"><span class="value">{{ v }}</span><span class="count">{{ n.toLocaleString() }}</span></li>
      </ul>
      <label class="label" for="chip-extra">Extra values <span class="muted">one per line, for values no cell uses yet</span></label>
      <textarea id="chip-extra" v-model="extraText" v-bind="NO_FILL" name="chip-extra" rows="3" spellcheck="false" />
    </template>
    <template v-else>
      <div class="label">
        <label for="chip-dictionary">Allowed values <span class="muted">one per line</span></label>
        <button type="button" class="link" @click="addMissing">Add values from column</button>
      </div>
      <textarea id="chip-dictionary" v-model="dictText" v-bind="NO_FILL" name="chip-dictionary" rows="8" spellcheck="false" />
    </template>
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
.label { display: flex; align-items: baseline; gap: 8px; margin-top: 2px; font-weight: 600; }
.muted { color: var(--muted); font-weight: 400; }
.link { margin-left: auto; padding: 0; color: var(--blue); font-weight: 400; }
[data-theme='dark'] .link { color: #8fb0ef; }
.link:hover { text-decoration: underline; }
.values {
  max-height: 150px;
  margin: 0;
  padding: 2px 0;
  overflow-y: auto;
  border: 1px solid var(--line);
  background: var(--bg);
  list-style: none;
}
.values li { display: flex; justify-content: space-between; gap: 12px; padding: 2px 10px; }
.values .value { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.values .count { flex: none; color: var(--muted); font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11.5px; }
textarea {
  padding: 6px 8px;
  border: 1px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
  line-height: 18px;
  resize: vertical;
}
textarea:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.toggle { display: flex; align-items: center; gap: 10px; align-self: flex-start; margin-top: 4px; padding: 2px 0; }
.check { flex: none; width: 12px; height: 12px; border: 1px solid var(--edge); }
.check.on { background: var(--blue); border-color: var(--blue); }
</style>
