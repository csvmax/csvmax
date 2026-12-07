<script setup>
import { ref, computed, nextTick, watch } from 'vue'
import FormatFields from './FormatFields.vue'
import ChipFields from './ChipFields.vue'
import AiPrompt from './AiPrompt.vue'
import { TYPES, familyOf, kindOf } from '../types.js'
import { NO_FILL } from '../pickers.js'

// A formula column's settings in the Field settings dialog: the formula with a hint, a preview of the
// first rows' results with how many rows give an error, the results' format, Copy prompt for AI, and the
// column names and examples to put in with a click. Enter in the formula saves the dialog (submit).
const props = defineProps({
  formula: { type: String, default: '' },
  // How number or date results show: a types.js type, or null for as they are.
  format: { type: Object, default: null },
  // (samples) → a prompt for an AI to write the formula (prompts.js).
  prompt: { type: Function, required: true },
  // The column names, the file's and other formula columns', to put into the formula with a click.
  names: { type: Array, default: () => [] },
  // name → how a formula refers to it (formula.js ref), once loaded.
  refer: { type: Function, required: true },
  // Whether the formula engine has loaded; until then there is no preview.
  ready: { type: Boolean, default: false },
  // (formula, format) → { error } or { type, sample, error, errors, scanned, rows }, or null; see CsvTable's previewFormula.
  preview: { type: Function, required: true },
  // formula → [[value, count]]: the chips its results give (CsvTable formulaChips), for the Chips format.
  chips: { type: Function, required: true },
  // () → example formulas for this file.
  examples: { type: Function, required: true },
})
const emit = defineEmits(['submit'])

const RESULT_TYPES = { number: 'Number', date: 'Date', boolean: 'TRUE / FALSE', text: 'Text' }
// The formats for each kind of result, every one of its family (types.js FAMILIES) but Auto-number, whose
// cells csvmax numbers itself; the first shows results as they are.
const AS_IS = { value: 'text', label: 'As is' }
// Chips: any result, split at its commas, each chip in its value's color from the list (ChipFields).
const CHIPS = { value: 'chips', label: 'Chips' }
const family = (name) => [AS_IS, ...TYPES.filter((t) => t.value !== 'text' && t.value !== 'autonumber' && familyOf(t.value) === name), CHIPS]
const FORMATS = { number: family('number'), date: family('date'), text: [AS_IS, CHIPS], boolean: [AS_IS, CHIPS] }
// The kind of result a format is for: Number, Currency and Percent show numbers; Date, Date & time and Time dates.
const RESULT_KIND = { number: 'number', date: 'date', time: 'date' }
// Column names shown to click before asking for a search.
const NAME_LIMIT = 40

const formulaInput = ref(null)
const formula = ref(props.formula)
const format = ref(props.format)
const prompting = ref(false)
const chipPanel = ref(null)
// The Chips format's list as saved: ChipFields starts from it, and keeps its edits while another format is picked.
const savedChips = props.format?.type === 'chips' ? props.format.options : []

// What the results are, as they come: the format only applies to its kind.
const resultType = computed(() =>
  props.ready && formula.value.trim() ? props.preview(formula.value)?.type ?? null : null
)
const formats = computed(() => FORMATS[resultType.value] ?? null)
// The format for these results; another kind's is kept until saved, in case the formula goes back. Chips fit any.
const shownFormat = computed({
  get: () => (format.value && (format.value.type === 'chips' || RESULT_KIND[kindOf(format.value)] === resultType.value) ? format.value : null),
  set: (value) => (format.value = value),
})
const result = computed(() =>
  props.ready && formula.value.trim() ? props.preview(formula.value, shownFormat.value?.type === 'chips' ? null : shownFormat.value) : null
)
// The values results give, worked out again as the formula changes.
const resultChips = computed(() => (props.ready && formula.value.trim() ? props.chips(formula.value) : []))
const isChips = computed(() => shownFormat.value?.type === 'chips' && !!formats.value && !!result.value?.sample)
// Mounted once Chips is first shown, then kept (hidden) so its list's edits outlive picking another format.
const chipsShown = ref(false)
watch(isChips, (on) => on && (chipsShown.value = true), { immediate: true })
const problem = computed(() => (isChips.value ? chipPanel.value?.problem ?? '' : ''))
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

/** { formula, format } to save: a format for another kind of result is dropped; with no rows to tell, it is kept. */
function commit() {
  const kept = !resultType.value || !result.value?.sample?.length ? format.value : shownFormat.value
  if (kept?.type !== 'chips') return { formula: formula.value.trim(), format: kept }
  return { formula: formula.value.trim(), format: { type: 'chips', options: chipPanel.value ? chipPanel.value.commit().entry.options : savedChips } }
}

/** Enter saves, as in a cell; Shift+Enter breaks the line. */
function onFormulaKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    emit('submit')
  }
}

const plural = (n, word) => `${n.toLocaleString()} ${n === 1 ? word : `${word}s`}`

defineExpose({ commit, problem })
</script>

<template>
  <div class="formula-fields">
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
          <span class="errors" :class="{ bad: result.errors }">
            {{ result.errors ? plural(result.errors, 'error') : 'No errors' }}{{
              result.scanned < result.rows ? ` in the first ${result.scanned.toLocaleString()} rows` : result.rows ? ` in ${plural(result.rows, 'row')}` : ''
            }}
          </span>
        </template>
      </div>

      <div v-if="formats && result?.sample" class="format">
        <span class="label">Format</span>
        <FormatFields :key="resultType" v-model="shownFormat" :types="formats" />
      </div>
      <div v-if="chipsShown" v-show="isChips" class="chips">
        <p class="hint">
          Each result is one chip; one with commas, like <code>a, b</code>, is split into a chip per part. A result
          that isn't in the list is a gray chip.
        </p>
        <ChipFields
          ref="chipPanel"
          results
          :settings="{ multi: true, open: false }"
          :options="() => savedChips"
          :counts="() => resultChips"
          :usage="() => 0"
        />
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

      <p class="note">Worked out from each row; only shown here: the file, the Text tab and downloads never include it.</p>
  </div>
</template>

<style scoped>
.formula-fields { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.label { font-size: 13px; font-weight: 600; letter-spacing: 0.02em; }
textarea {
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
textarea:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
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
.chips { display: flex; flex-direction: column; gap: 4px; }
.note { margin: 2px 0 0; color: var(--muted); font-size: 12.5px; }
.errors { flex-basis: 100%; font-size: 12px; }
</style>
