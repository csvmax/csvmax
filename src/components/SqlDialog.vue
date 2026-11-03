<script setup>
import { ref, shallowRef, onMounted, onUnmounted, nextTick } from 'vue'
import { Tabulator, FormatModule, ResizeColumnsModule, ResizeTableModule, SortModule } from 'tabulator-tables'
import AiPrompt from './AiPrompt.vue'
import { serialize } from '../csv.js'
import { markdownTable } from '../mdtable.js'
import { sqlPrompt } from '../prompts.js'
import { NO_FILL } from '../pickers.js'

Tabulator.registerModule([FormatModule, ResizeColumnsModule, ResizeTableModule, SortModule])

const props = defineProps({
  // Returns the file as parsed now, { columns, rows, types }: all rows, in file order.
  source: { type: Function, required: true },
  // The report shown, { title, query }; null for a new one, which starts empty.
  report: { type: Object, default: null },
  // The file's delimiter, for Download CSV.
  delimiter: { type: String, default: ',' },
  // () → the columns for Copy prompt for AI (prompts.js).
  columns: { type: Function, required: true },
})
// save: { title, query } whenever either changes, for the report.
const emit = defineEmits(['close', 'save'])

const MAX_WIDTH = 320

const dialog = ref(null)
const host = ref(null)
const results = ref(null)
const ready = ref(false)
const examples = ref([])
const error = ref('')
// { rows, ms } of the last run, or null before the first.
const outcome = shallowRef(null)
// The last run's result, { columns, rows, numeric }, for Download CSV and Copy as Markdown.
const result = shallowRef(null)
const title = ref(props.report?.title ?? '')
const copied = ref('')
const promptColumns = ref(null)

let sqlLib = null
let editor = null
let table = null
let data = []
let query = props.report?.query ?? ''
let names = []

function remember(text) {
  query = text
  emit('save', { title: title.value, query })
}
const setTitle = (value) => {
  title.value = value
  emit('save', { title: value, query })
}

function show({ columns, rows }) {
  table?.destroy()
  const numeric = columns.map((_, i) => {
    const vs = rows.map((r) => r[i]).filter((v) => v !== '')
    return vs.length > 0 && vs.every((v) => typeof v === 'number')
  })
  result.value = { columns, rows, numeric }
  table = new Tabulator(results.value, {
    // Fields by position: a result column can be called anything, dots and all.
    data: rows.map((r) => Object.fromEntries(r.map((v, i) => [`c${i}`, v]))),
    columns: columns.map((title, i) => ({
      title,
      field: `c${i}`,
      maxInitialWidth: MAX_WIDTH,
      hozAlign: numeric[i] ? 'right' : 'left',
      sorter: numeric[i] ? 'number' : 'string',
      headerSortTristate: true,
    })),
    layout: 'fitData',
    height: '100%',
    placeholder: 'No rows',
    rowHeader: { formatter: 'rownum', headerSort: false, hozAlign: 'right', resizable: false, width: 56, cssClass: 'rownum' },
  })
}

function runQuery() {
  if (!sqlLib) return
  try {
    const res = sqlLib.run(query, data, names)
    error.value = ''
    outcome.value = { rows: res.rows.length, ms: res.ms }
    show(res)
  } catch (e) {
    table?.destroy()
    table = null
    outcome.value = null
    result.value = null
    error.value = String(e?.message ?? e).trim()
  }
}

function useExample(text) {
  editor.setDoc(text)
  remember(text)
  runQuery()
  editor.focus()
}

onMounted(async () => {
  dialog.value.showModal()
  const { columns, rows, types } = props.source()
  sqlLib = await import('../sql.js')
  if (!host.value) return
  names = sqlLib.columnNames(columns)
  data = sqlLib.records(names, rows, types)
  examples.value = sqlLib.examples(names, data)
  editor = sqlLib.createSqlEditor(host.value, { doc: query, onChange: remember, onRun: runQuery })
  ready.value = true
  // A saved report runs as it opens.
  if (query.trim()) runQuery()
  await nextTick()
  editor.focus()
})

const fileName = () => (title.value.trim() || 'Untitled report').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim()

/** The result as a CSV file named after the report, in the file's delimiter: exactly the rows and columns shown. */
function downloadCsv() {
  const { columns, rows } = result.value
  const tsv = props.delimiter === '\t'
  const text = serialize([columns, ...rows], { delimiter: props.delimiter })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: tsv ? 'text/tab-separated-values' : 'text/csv' }))
  a.download = `${fileName()}${tsv ? '.tsv' : '.csv'}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

let copiedTimer
async function copyMarkdown() {
  const { columns, rows, numeric } = result.value
  try {
    await navigator.clipboard.writeText(markdownTable(columns, rows, numeric))
    copied.value = 'Copied'
  } catch {
    copied.value = 'Clipboard not available'
  }
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copied.value = ''), 1800)
}

function togglePrompt() {
  promptColumns.value = promptColumns.value ? null : props.columns()
}
onUnmounted(() => {
  clearTimeout(copiedTimer)
  editor?.destroy()
  table?.destroy()
})

const plural = (n, word) => `${n.toLocaleString()} ${n === 1 ? word : `${word}s`}`
</script>

<template>
  <dialog ref="dialog" class="sql" aria-labelledby="sql-title" @close="emit('close')">
    <div class="head">
      <h2 id="sql-title">SQL report</h2>
      <input
        id="report-title"
        class="title-input"
        v-bind="NO_FILL"
        name="report-title"
        :value="title"
        placeholder="Untitled report"
        aria-label="Report title"
        spellcheck="false"
        @input="setTitle($event.target.value)"
      />
      <div class="grow" />
      <button class="ai" :aria-expanded="!!promptColumns" @click="togglePrompt">Copy prompt for AI</button>
      <button class="close" aria-label="Close" title="Close (Esc)" @click="dialog.close()"><span class="x" /></button>
    </div>
    <p class="note">
      Query the whole file as <code>data</code>, formula columns too, in file order: filters and sorting don't apply.
      Typed columns are values: amounts and percents are numbers, dates <code>YYYY-MM-DD</code>, durations seconds. Read-only.
    </p>
    <AiPrompt v-if="promptColumns" class="prompt" :build="(samples) => sqlPrompt(promptColumns, samples)" @close="promptColumns = null" />
    <div class="examples">
      <span class="label">Examples</span>
      <button v-for="q in examples" :key="q" class="example mono" :title="q" @click="useExample(q)">{{ q }}</button>
    </div>
    <div ref="host" class="editor">
      <p v-if="!ready" class="loading">Loading SQL…</p>
    </div>
    <div class="bar">
      <button class="primary" :disabled="!ready" title="Run (⌘Enter)" @click="runQuery">
        Run <span class="keys">⌘↵</span>
      </button>
      <div v-if="error" class="error" role="alert"><span class="dot" /><span class="message mono">{{ error }}</span></div>
      <div v-else-if="outcome" class="ok">
        <span class="tick" />{{ plural(outcome.rows, 'row') }}<span class="meta">in {{ outcome.ms < 1 ? '<1' : Math.round(outcome.ms) }} ms</span>
      </div>
      <div v-else class="meta">Columns are the headers; bracket names with spaces, like [Unit price].</div>
      <div v-if="result && !error" class="exports">
        <span v-if="copied" class="meta" aria-live="polite">{{ copied }}</span>
        <button title="The result as a CSV file named after the report" @click="downloadCsv">Download CSV</button>
        <button title="The result as a Markdown table" @click="copyMarkdown">Copy as Markdown</button>
      </div>
    </div>
    <div class="results">
      <div ref="results" class="grid" />
      <p v-if="!outcome && !error" class="empty">Run a query, or pick an example, to see its results here.</p>
    </div>
  </dialog>
</template>

<style scoped>
.sql {
  display: flex;
  flex-direction: column;
  width: min(1100px, calc(100vw - 48px));
  height: min(820px, calc(100vh - 48px));
  max-width: none;
  max-height: none;
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--bg);
  color: var(--ink);
}
.sql:not([open]) { display: none; }
.sql::backdrop { background: color-mix(in srgb, #000 40%, transparent); }

.head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 20px 6px;
}
.title-input {
  width: 260px;
  padding: 4px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
  font-weight: 600;
}
.title-input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.ai, .exports button { flex: none; padding: 4px 10px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font-size: 12.5px; white-space: nowrap; }
.ai:hover, .ai[aria-expanded='true'], .exports button:hover { background: var(--hover); }
.prompt { margin: 0 20px 10px; }
.grow { flex: 1; }
.exports { display: flex; align-items: center; gap: 8px; margin-left: auto; }
h2 { margin: 0; font-size: 17px; font-weight: 600; letter-spacing: 0.02em; }
.note { margin: 0 20px 10px; color: var(--muted-2); font-size: 13px; }
code { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; padding: 0 4px; background: var(--hover); }
.close {
  align-self: center;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  background: transparent;
}
.close:hover { background: var(--hover); }
.x { position: relative; width: 12px; height: 12px; }
.x::before, .x::after {
  content: '';
  position: absolute;
  inset: 5px -1px;
  background: currentColor;
  transform: rotate(45deg);
}
.x::after { transform: rotate(-45deg); }

.examples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 0 20px 12px;
}
.label { margin-right: 4px; font-size: 13px; font-weight: 600; letter-spacing: 0.02em; }
.example {
  max-width: 100%;
  overflow: hidden;
  padding: 4px 10px;
  border: 1px solid var(--edge);
  background: var(--surface);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.example:hover { background: var(--hover); }

.editor {
  display: flex;
  flex: none;
  height: 150px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}
.loading { margin: 12px 20px; color: var(--muted); font-size: 13px; }

.bar {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 48px;
  padding: 8px 20px;
  border-bottom: 2px solid var(--edge);
  font-size: 13px;
}
.primary {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 14px;
  border: none;
  background: var(--fill);
  color: var(--fill-ink);
  font-weight: 600;
}
.primary:hover:not(:disabled) { background: var(--red); color: #fff; }
.primary:disabled { opacity: 0.5; cursor: default; }
.keys { font-weight: 400; opacity: 0.7; font-size: 12px; }
.error, .ok { display: flex; align-items: center; gap: 8px; min-width: 0; }
.error { color: color-mix(in srgb, var(--red) 80%, var(--ink)); }
.message { font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 5.4em; overflow: auto; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.tick { flex: none; width: 10px; height: 10px; background: var(--blue); border-radius: 50%; }
.meta { color: var(--muted-2); }

.results { position: relative; display: flex; flex: 1; min-height: 0; background: var(--surface); }
.grid { flex: 1; min-width: 0; }
.empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}
</style>
