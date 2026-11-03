<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import FormatFields from './FormatFields.vue'
import AiPrompt from './AiPrompt.vue'
import { TYPES, familyOf, kindOf } from '../types.js'
import { NO_FILL } from '../pickers.js'

const props = defineProps({
  name: { type: String, default: '' },
  formula: { type: String, default: '' },
  // How number or date results show: a types.js type, or null for as they are.
  format: { type: Object, default: null },
  // Which box has the focus first: 'formula' or 'name'.
  focus: { type: String, default: 'formula' },
  isNew: { type: Boolean, default: false },
  // (samples) → a prompt for an AI to write the formula (prompts.js).
  prompt: { type: Function, required: true },
  // The column names, the file's and other formula columns', to put into the formula with a click.
  names: { type: Array, default: () => [] },
  // name → how a formula refers to it (formula.js ref), once loaded.
  refer: { type: Function, required: true },
  // Names other columns have, which this one can't.
  taken: { type: Array, default: () => [] },
  // Whether the formula engine has loaded; until then there is no preview.
  ready: { type: Boolean, default: false },
  // (formula, format) → { error } or { type, sample, error }, or null; see CsvTable's previewFormula.
  preview: { type: Function, required: true },
  // () → example formulas for this file.
  examples: { type: Function, required: true },
})
const emit = defineEmits(['save', 'close'])

const RESULT_TYPES = { number: 'Number', date: 'Date', boolean: 'TRUE / FALSE', text: 'Text' }
// The formats for each kind of result, every one of its family (types.js FAMILIES); the first shows results as they are.
const AS_IS = { value: 'text', label: 'As is' }
const family = (name) => [AS_IS, ...TYPES.filter((t) => t.value !== 'text' && familyOf(t.value) === name)]
const FORMATS = { number: family('number'), date: family('date') }
// The kind of result a format is for: Number, Currency and Percent show numbers; Date, Date & time and Time dates.
const RESULT_KIND = { number: 'number', date: 'date', time: 'date' }
// Column names shown to click before asking for a search.
const NAME_LIMIT = 40

const dialog = ref(null)
const nameInput = ref(null)
const formulaInput = ref(null)
const name = ref(props.name)
const formula = ref(props.formula)
const format = ref(props.format)
const prompting = ref(false)

const nameError = computed(() => {
  if (!name.value.trim()) return 'Give the column a name.'
  if (props.taken.includes(name.value)) return 'Another column has this name.'
  return ''
})
// What the results are, as they come: the format only applies to its kind.
const resultType = computed(() =>
  props.ready && formula.value.trim() ? props.preview(formula.value)?.type ?? null : null
)
const formats = computed(() => FORMATS[resultType.value] ?? null)
// The format for these results; another kind's is kept until saved, in case the formula goes back.
const shownFormat = computed({
  get: () => (format.value && RESULT_KIND[kindOf(format.value)] === resultType.value ? format.value : null),
  set: (value) => (format.value = value),
})
const result = computed(() =>
  props.ready && formula.value.trim() ? props.preview(formula.value, shownFormat.value) : null
)
const exampleList = computed(() => (props.ready ? props.examples() : []))

/** Put text in the formula where the caret is, replacing any selection. */
function insert(text) {
  const el = formulaInput.value
  el.focus()
  el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end')
  formula.value = el.value
}

function useExample(text) {
  formula.value = text
  nextTick(() => formulaInput.value.focus())
}

function save() {
  if (nameError.value) return
  // A format for another kind of result is dropped; with no rows to tell, it is kept.
  const kept = !resultType.value || !result.value?.sample?.length ? format.value : shownFormat.value
  emit('save', { name: name.value, formula: formula.value.trim(), format: kept })
  dialog.value.close()
}

/** Enter saves, as in a cell; Shift+Enter breaks the line. */
function onFormulaKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    save()
  }
}

onMounted(() => {
  dialog.value.showModal()
  const el = props.focus === 'name' ? nameInput.value : formulaInput.value
  el.focus()
  if (props.focus === 'name') el.select()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="formula-dialog"
    aria-labelledby="formula-title"
    @close="emit('close')"
    @pointerdown.self="dialog.close()"
  >
    <form method="dialog" @submit.prevent="save">
      <h2 id="formula-title">{{ isNew ? 'Insert formula column' : 'Edit formula column' }}</h2>

      <label class="label" for="formula-name">Name</label>
      <input id="formula-name" ref="nameInput" v-model="name" v-bind="NO_FILL" name="formula-name" spellcheck="false" />
      <p v-if="nameError && name !== props.name" class="hint bad">{{ nameError }}</p>

      <label class="label" for="formula-text">Formula</label>
      <textarea
        id="formula-text"
        ref="formulaInput"
        v-bind="NO_FILL"
        name="formula-text"
        v-model="formula"
        rows="3"
        spellcheck="false"
        placeholder="Price * Qty"
        @keydown="onFormulaKey"
      />
      <p class="hint">
        Columns by name: <code>Price * Qty</code>. Names with spaces or symbols go in braces:
        <code>{Unit price}</code>. Excel's functions, like <code>ROUND(x, 2)</code>, <code>IF(x &gt; 9, "a", "b")</code>,
        <code>SUM</code>, <code>CONCAT</code>, <code>LEFT</code>, <code>DATE</code>. Text in quotes; <code>&amp;</code>
        joins it, <code>=</code> and <code>&lt;&gt;</code> compare. A percent is its digits: <code>12.5%</code> is 12.5, so
        divide by 100 for a rate, <code>Price * Rate / 100</code>. Dates are dates: <code>Day + 1</code> is the next day,
        <code>YEAR(Day)</code> and <code>DATEDIF</code> work; a time is a fraction of a day, a duration its seconds.
        Other formula columns can be used too.
      </p>

      <button type="button" class="ai" :aria-expanded="prompting" @click="prompting = !prompting">Copy prompt for AI</button>
      <AiPrompt v-if="prompting" :build="prompt" @close="prompting = false" />

      <div class="preview" aria-live="polite">
        <template v-if="!ready">Loading formulas…</template>
        <template v-else-if="!formula.trim()">Results of the first rows show here.</template>
        <template v-else-if="result?.error && !result.sample">
          <span class="dot" /><span class="bad">{{ result.error }}</span>
        </template>
        <template v-else-if="result">
          <span class="type">{{ RESULT_TYPES[result.type] }}</span>
          <span class="sample mono">{{ result.sample.length ? result.sample.join(' · ') : 'No rows' }}</span>
          <span v-if="result.error" class="bad row-error"><span class="dot" />{{ result.error }}</span>
        </template>
      </div>

      <div v-if="formats && result?.sample" class="format">
        <span class="label">Format</span>
        <FormatFields :key="resultType" v-model="shownFormat" :types="formats" />
      </div>

      <div v-if="ready && names.length" class="pick">
        <span class="label">Columns</span>
        <button
          v-for="n in names.slice(0, NAME_LIMIT)"
          :key="n"
          type="button"
          class="token mono"
          :title="`Insert ${refer(n)}`"
          @click="insert(refer(n))"
        >
          {{ n || '(blank)' }}
        </button>
        <span v-if="names.length > NAME_LIMIT" class="muted">and {{ names.length - NAME_LIMIT }} more</span>
      </div>
      <div v-if="exampleList.length" class="pick">
        <span class="label">Examples</span>
        <button v-for="x in exampleList" :key="x" type="button" class="token mono" @click="useExample(x)">{{ x }}</button>
      </div>

      <p class="note">Only shown here: the file, the Text tab and downloads never include it.</p>

      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="!!nameError">{{ isNew ? 'Insert' : 'Save' }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.formula-dialog {
  width: min(560px, calc(100vw - 32px));
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.formula-dialog::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 6px; padding: 16px 18px 18px; }
h2 { margin: 0 0 6px; font-size: 16px; font-weight: 600; }
.label { font-size: 13px; font-weight: 600; letter-spacing: 0.02em; }
label.label { margin-top: 4px; }
input, textarea {
  padding: 6px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
}
textarea {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  line-height: 19px;
  resize: vertical;
}
input:focus, textarea:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.hint { margin: 0; color: var(--muted-2); font-size: 12.5px; line-height: 1.6; }
code {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 11.5px;
  padding: 0 4px;
  background: var(--hover);
  white-space: nowrap;
}
.bad { color: color-mix(in srgb, var(--red) 80%, var(--ink)); }
.preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  min-height: 34px;
  margin-top: 4px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--muted-2);
  font-size: 13px;
}
.type {
  padding: 0 6px;
  border: 1px solid var(--edge);
  color: var(--ink);
  font-size: 12px;
  font-weight: 600;
}
.sample { min-width: 0; overflow: hidden; color: var(--ink); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
.row-error { display: flex; align-items: center; gap: 8px; flex-basis: 100%; }
.dot { flex: none; width: 9px; height: 9px; margin-right: 8px; background: var(--red); }
.row-error .dot { margin-right: 0; }
.pick { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 4px; max-height: 92px; overflow: auto; }
.pick .label { margin-right: 4px; }
.token {
  max-width: 100%;
  overflow: hidden;
  padding: 2px 8px;
  border: 1px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.token:hover { background: var(--hover); }
.muted { color: var(--muted); font-size: 12px; }
.format { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
.ai { align-self: flex-start; padding: 2px 10px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font-size: 12.5px; }
.ai:hover, .ai[aria-expanded='true'] { background: var(--hover); }
.note { margin: 6px 0 0; color: var(--muted); font-size: 12.5px; }
.actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
.actions button { padding: 6px 16px; border: 1px solid var(--edge); background: transparent; }
.actions button:hover:not(:disabled) { background: var(--hover); }
.actions button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions button.primary:hover:not(:disabled) { background: var(--red); border-color: var(--red); color: #fff; }
.actions button:disabled { opacity: 0.5; cursor: default; }
</style>
