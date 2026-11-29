<script setup>
import { ref, computed } from 'vue'
import { NO_FILL } from '../pickers.js'
import { columnType } from '../types.js'

// A Button column's settings in the Field settings dialog: its label (fixed text, or a formula worked out per row), its
// action (Open URL: a formula's URL in a new tab; Open app, in a base's table only: one of the base's apps, given a
// parameter formula's result, by default the table's name and the row's first cell), a preview of the first rows'
// buttons, and the column names to put into the formula last focused. Enter in a formula saves the dialog (submit).
const props = defineProps({
  // The column's button entry (types.js columnType).
  settings: { type: Object, required: true },
  // The column names, to put into a formula with a click; name → how a formula refers to it (formula.js ref).
  names: { type: Array, default: () => [] },
  refer: { type: Function, required: true },
  // Whether the formula engine has loaded; until then there is no preview.
  ready: { type: Boolean, default: false },
  // (entry) → [{ label, target, why }] for the first rows, or null; see CsvTable's previewButton.
  preview: { type: Function, required: true },
  // The base's apps ([{ name, place: 'demand' | 'header' | 'view' }]), or null outside a base (no Open app).
  apps: { type: Array, default: null },
})
const emit = defineEmits(['submit'])

const NAME_LIMIT = 40
const PLACES = { demand: 'on demand', header: 'in the header', view: 'a view' }

// As saved, an entry has only what its action uses: every setting, the rest blank.
const start = columnType({ ...props.settings, type: 'button' })
const labelMode = ref(start.labelFormula !== null ? 'formula' : 'text')
const label = ref(start.label)
const labelFormula = ref(start.labelFormula ?? '')
const action = ref(start.action === 'app' && props.apps ? 'app' : 'url')
const url = ref(start.url)
// On-demand apps first: they are the ones made for buttons.
const appList = computed(() => [...(props.apps ?? [])].sort((a, b) => (a.place === 'demand' ? 0 : 1) - (b.place === 'demand' ? 0 : 1)))
const app = ref(start.app || appList.value[0]?.name || '')
const param = ref(start.param)

/** The entry as set now. */
const entry = () => ({
  type: 'button',
  label: label.value.trim(),
  labelFormula: labelMode.value === 'formula' && labelFormula.value.trim() ? labelFormula.value.trim() : null,
  action: action.value,
  url: url.value.trim(),
  app: app.value,
  param: param.value.trim(),
  after: null,
})
const samples = computed(() => (props.ready ? props.preview(entry()) : null))
// Why it can't be saved, or ''.
const problem = computed(() => {
  if (action.value === 'url' && !url.value.trim()) return 'Write the formula that gives each row’s URL.'
  if (action.value === 'app' && !app.value) return 'This base has no apps yet: add one in Edit details → Apps (On demand is for buttons).'
  return ''
})

// The formula a column name goes into: the one last focused.
const boxes = { labelFormula: ref(null), url: ref(null), param: ref(null) }
const models = { labelFormula, url, param }
let last = start.action === 'app' ? 'param' : 'url'
function insert(text) {
  // The last one focused while it still shows, else the action's own formula.
  const target = boxes[last].value?.isConnected ? last : action.value === 'app' ? 'param' : 'url'
  const el = boxes[target].value
  if (!el) return
  el.focus()
  el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end')
  models[target].value = el.value
}
/** Enter saves, as in a cell; Shift+Enter breaks the line. */
function onKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    emit('submit')
  }
}

defineExpose({ commit: entry, problem })
</script>

<template>
  <div class="button-fields">
    <div class="group" role="radiogroup" aria-labelledby="button-label-title">
      <span id="button-label-title" class="label">Label</span>
      <label class="pick" :class="{ on: labelMode === 'text' }">
        <input v-model="labelMode" type="radio" name="button-label" value="text" />Fixed text
      </label>
      <label class="pick" :class="{ on: labelMode === 'formula' }">
        <input v-model="labelMode" type="radio" name="button-label" value="formula" />Formula, per row
      </label>
    </div>
    <input v-if="labelMode === 'text'" v-model="label" v-bind="NO_FILL" name="button-text" class="text" spellcheck="false" placeholder="Open" aria-label="Button label" @keydown.enter.prevent="emit('submit')" />
    <textarea
      v-else
      :ref="(el) => (boxes.labelFormula.value = el)"
      v-model="labelFormula"
      v-bind="NO_FILL"
      name="button-label-formula"
      rows="2"
      spellcheck="false"
      placeholder='"Track " & {Order}'
      aria-label="Label formula"
      @focus="last = 'labelFormula'"
      @keydown="onKey"
    />
    <p v-if="labelMode === 'formula'" class="hint">Blank or failing for a row: the fixed text above ({{ label.trim() || 'Open' }}) shows.</p>
    <input v-if="labelMode === 'formula'" v-model="label" v-bind="NO_FILL" name="button-text-fallback" class="text" spellcheck="false" placeholder="Open" aria-label="Button label when the formula gives none" />

    <div class="group" role="radiogroup" aria-labelledby="button-action-title">
      <span id="button-action-title" class="label">Action</span>
      <label class="pick" :class="{ on: action === 'url' }">
        <input v-model="action" type="radio" name="button-action" value="url" />Open URL
      </label>
      <label v-if="apps" class="pick" :class="{ on: action === 'app' }">
        <input v-model="action" type="radio" name="button-action" value="app" />Open app
      </label>
    </div>
    <p v-if="!apps" class="hint">Open URL opens the row’s URL in a new browser tab. (In a base’s table, a button can open one of its apps too.)</p>

    <template v-if="action === 'url'">
      <span class="label small">URL formula</span>
      <textarea
        :ref="(el) => (boxes.url.value = el)"
        v-model="url"
        v-bind="NO_FILL"
        name="button-url"
        rows="2"
        spellcheck="false"
        placeholder='"https://track.example.com/?n=" & {Tracking number}'
        aria-label="URL formula"
        @focus="last = 'url'"
        @keydown="onKey"
      />
      <p class="hint">A column with links alone works too: <code>{Website}</code>. A row whose formula gives nothing (or not a link) gets a grayed-out button.</p>
    </template>
    <template v-else>
      <label class="row-field">
        <span class="label small">App</span>
        <select v-model="app" v-bind="NO_FILL" name="button-app" :disabled="!appList.length">
          <option v-for="a in appList" :key="a.name" :value="a.name">{{ a.name }} ({{ PLACES[a.place] }})</option>
        </select>
      </label>
      <span class="label small">Parameter formula</span>
      <textarea
        :ref="(el) => (boxes.param.value = el)"
        v-model="param"
        v-bind="NO_FILL"
        name="button-param"
        rows="2"
        spellcheck="false"
        placeholder="Empty: the table’s name and the row’s first cell"
        aria-label="Parameter formula"
        @focus="last = 'param'"
        @keydown="onKey"
      />
      <p class="hint">
        The app opens in a popup (a window on a desktop), one per row: the same row’s button brings it back to the front. It gets
        <code>csvmax.context</code> with <code>table</code>, <code>param</code> and the row’s values as <code>row</code>.
      </p>
    </template>

    <div v-if="ready && names.length" class="tokens">
      <span class="label small">Columns</span>
      <button v-for="n in names.slice(0, NAME_LIMIT)" :key="n" type="button" class="token mono" :title="`Insert ${refer(n)}`" @mousedown.prevent @click="insert(refer(n))">
        {{ n || '(blank)' }}
      </button>
      <span v-if="names.length > NAME_LIMIT" class="muted">and {{ names.length - NAME_LIMIT }} more</span>
    </div>

    <div class="preview" aria-live="polite">
      <span class="label small">First rows</span>
      <p v-if="problem" class="bad"><span class="dot" />{{ problem }}</p>
      <p v-else-if="!ready" class="muted">Loading formulas…</p>
      <p v-else-if="!samples?.length" class="muted">No rows</p>
      <ul v-else>
        <li v-for="(s, i) in samples" :key="i">
          <span class="cell-button" :class="{ off: !!s.why }">{{ s.label }}</span>
          <span v-if="s.why" class="why">{{ s.why }}</span>
          <span v-else class="target mono">{{ s.target }}</span>
        </li>
      </ul>
    </div>
    <p class="note">
      Worked out from each row; not in the file. A cell’s text is its {{ action === 'app' ? 'parameter' : 'URL' }}: that is what Current view, filters, sorting
      and SQL see, and Copy as Markdown writes {{ action === 'app' ? 'its label' : '[label](URL)' }}.
    </p>
  </div>
</template>

<style scoped>
.button-fields { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.label { font-size: 13px; font-weight: 600; letter-spacing: 0.02em; }
.label.small { margin-top: 4px; }
.group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin-top: 4px; }
.group .label { margin-right: 6px; }
.pick { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border: 1px solid var(--edge); font-size: 13px; cursor: pointer; }
.pick input { position: absolute; opacity: 0; pointer-events: none; }
.pick.on { background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.pick:has(input:focus-visible) { outline: 2px solid var(--blue); outline-offset: 1px; }
.text, textarea, select { padding: 6px 8px; border: 1px solid var(--edge); border-radius: 0; background: var(--surface); color: var(--ink); font: inherit; }
textarea { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; line-height: 19px; resize: vertical; }
:is(.text, textarea, select):focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.row-field { display: flex; flex-direction: column; gap: 4px; }
.hint { margin: 0; color: var(--muted-2); font-size: 12.5px; line-height: 1.6; }
code { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11.5px; padding: 0 4px; background: var(--hover); white-space: nowrap; }
.tokens { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 4px; max-height: 92px; overflow: auto; }
.tokens .label { margin: 0 4px 0 0; }
.token { max-width: 100%; overflow: hidden; padding: 2px 8px; border: 1px solid var(--edge); background: var(--surface); color: var(--ink); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.token:hover { background: var(--hover); }
.preview { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; padding: 6px 10px; border: 1px solid var(--line); background: var(--bg); font-size: 13px; }
.preview ul { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.preview li { display: flex; align-items: center; gap: 10px; min-width: 0; line-height: 22px; }
.preview .cell-button { flex: none; max-width: 45%; cursor: default; }
.target, .why { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.target { color: var(--ink); }
.why { color: var(--muted-2); }
.bad { margin: 0; color: color-mix(in srgb, var(--red) 80%, var(--ink)); }
.dot { display: inline-block; width: 9px; height: 9px; margin-right: 8px; background: var(--red); }
.muted { margin: 0; color: var(--muted); font-size: 12px; }
.note { margin: 2px 0 0; color: var(--muted); font-size: 12.5px; }
</style>
