<script setup>
import { ref, shallowRef, computed, watch, watchEffect, onMounted, onUnmounted, nextTick, inject } from 'vue'
import { Tabulator, FilterModule, FormatModule, ResizeColumnsModule, ResizeTableModule, SortModule } from 'tabulator-tables'
import AiPrompt from './AiPrompt.vue'
import { serialize } from '../csv.js'
import { markdownTable } from '../mdtable.js'
import { sqlPrompt } from '../prompts.js'
import { NO_FILL } from '../pickers.js'
import { tableFiles, connection } from '../server.js'
import WindowControls from './WindowControls.vue'
import WindowEdges from './WindowEdges.vue'
import { escCloses } from '../windows.js'

Tabulator.registerModule([FilterModule, FormatModule, ResizeColumnsModule, ResizeTableModule, SortModule])

const props = defineProps({
  // Returns the file as parsed now, { columns, rows, types }: all rows, in file order.
  source: { type: Function, required: true },
  // The report shown, { title, query }; null for a new one, which starts empty.
  report: { type: Object, default: null },
  // The file's delimiter, for Download CSV.
  delimiter: { type: String, default: ',' },
  // () → the columns for Copy prompt for AI (prompts.js).
  columns: { type: Function, required: true },
  // The open file's key when it is a server file, else '': a query naming it uses the file as it is here.
  fileKey: { type: String, default: '' },
  // For a server CSVY file, whose reports save with it: App's { state, error } (saveState); else null. For a base's
  // report, the base file's.
  serverSave: { type: Object, default: null },
  // A base's report (BaseApp): () → its tables, [{ name, source }], source() giving a table as source does (it throws
  // saying why when the table can't be read). There is no data then: a query names the tables.
  tables: { type: Function, default: null },
  // A base table's own report (App in base mode): the base's other tables, [{ name, path }], which it can't read by
  // name; a query naming one says where that works.
  baseTables: { type: Array, default: () => [] },
  // (columns, samples, files) → Copy prompt for AI's text, columns being what columns() gave.
  prompt: { type: Function, default: sqlPrompt },
  // On a base's desktop (BaseApp, windows.js): a window by this key, not a modal dialog. Moved by its top bar,
  // resized by its edges; Esc closes it only when pressed in it and nothing there took it. Its owner closes the key.
  windowKey: { type: String, default: '' },
})
// save: { title, query } whenever either changes, for the report.
const emit = defineEmits(['close', 'save'])

const MAX_WIDTH = 320
// Where the divider between the query and the results sits: the query's share of the space, kept per browser.
const SPLIT_KEY = 'csvmax:sql-split'
// The report shows Saved this long after the last keystroke in its title or query.
const SETTLE_MS = 500

const dialog = ref(null)
const host = ref(null)
const desk = inject('desk', null)
if (props.windowKey) desk?.open(props.windowKey, { w: 1000, h: 660 })
// Two report windows can be open at once: ids of their own.
const uid = Math.random().toString(36).slice(2, 8)
/** A press on the top bar, not on its controls: the window moves with the pointer. */
function onBarDown(e) {
  if (props.windowKey && !e.target.closest('button, a, input, select, textarea')) desk.grab(e, props.windowKey)
}
function onWindowKey(e) {
  if (!props.windowKey || !escCloses(e)) return
  e.preventDefault()
  dialog.value.close()
}
const results = ref(null)
const panes = ref(null)
const ready = ref(false)
const examples = ref([])
const error = ref('')
// { rows, ms } of the last run, or null before the first.
const outcome = shallowRef(null)
// The last run's result, { columns, rows, numeric }, for Download CSV and Copy as Markdown.
const result = shallowRef(null)
const title = ref(props.report?.title ?? '')
// The window's bar, for when it is minimized.
watchEffect(() => props.windowKey && desk?.label(props.windowKey, title.value.trim() || 'SQL report', 'code'))
const copied = ref('')
const promptColumns = ref(null)
const promptFiles = ref(null)
// What a run is waiting for, e.g. "Reading sales/2026.csv…"; '' when it isn't.
const running = ref('')
// The results' quick filter.
const find = ref('')
const split = ref(storedSplit())
const typing = ref(false)

let sqlLib = null
let filesLib = null
let editor = null
let table = null
let data = []
let query = props.report?.query ?? ''
let names = []
let runs = 0
let typingTimer

function storedSplit() {
  const v = Number(localStorage.getItem(SPLIT_KEY))
  return v >= 0.1 && v <= 0.9 ? v : 0.35
}

function edited() {
  typing.value = true
  clearTimeout(typingTimer)
  typingTimer = setTimeout(() => (typing.value = false), SETTLE_MS)
}
function remember(text) {
  query = text
  edited()
  emit('save', { title: title.value, query })
}
const setTitle = (value) => {
  title.value = value
  edited()
  emit('save', { title: value, query })
}

// The report's save state, next to its title: { state: new | saving | saved | error, label }.
const saveStatus = computed(() => {
  if (typing.value) return { state: 'saving', label: 'Saving…' }
  if (!props.report) return { state: 'new', label: 'Not saved yet' }
  const s = props.serverSave
  if (s?.state === 'saving') return { state: 'saving', label: 'Saving…' }
  if (s?.state === 'error') return { state: 'error', label: `Not saved: ${s.error}` }
  return { state: 'saved', label: 'Saved' }
})
const saveNote = computed(
  () =>
    `${saveStatus.value.state === 'error' ? `${saveStatus.value.label}\n` : ''}The title and query are saved ${
      props.tables ? 'in the base’s file, on the server' : props.serverSave ? 'with the file, to the server' : 'with the file’s view'
    }; results aren’t stored and are run again when the report opens.`
)

// The quick filter: rows with a cell containing the text, in any case.
const matches = (row, q) => row.some((v) => String(v).toLowerCase().includes(q))
const shownRows = computed(() => {
  const q = find.value.trim().toLowerCase()
  const rows = result.value?.rows ?? []
  return q ? rows.filter((r) => matches(r, q)) : rows
})
function applyFind() {
  const q = find.value.trim().toLowerCase()
  if (!table) return
  if (q) table.setFilter((d) => matches(Object.values(d), q))
  else table.clearFilter()
}
watch(find, applyFind)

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
      // As text: Tabulator would read a title as HTML, and a column can be named anything in a file.
      titleFormatter: () => document.createTextNode(title),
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
  table.on('tableBuilt', applyFind)
}

function fail(e) {
  table?.destroy()
  table = null
  outcome.value = null
  result.value = null
  error.value = String(e?.message ?? e).trim()
}

/** Run the query: first read the server files it names, fresh each time; a newer run makes an older one's result moot. */
async function runQuery() {
  if (!sqlLib) return
  const run = ++runs
  const open = { key: props.fileKey, names, rows: data }
  let prepared
  try {
    prepared = await filesLib.withFiles(query, open, (key) => run === runs && (running.value = `Reading ${key}…`))
    // A base's tables the query names, read now: as their panes have them, unsaved edits too.
    if (props.tables) {
      const named = sqlLib.tableNames(query)
      const own = props.tables().filter((t) => named.includes(t.name)).map((t) => ({ table: t.name, ...tableOf(t) }))
      prepared = { ...prepared, tables: [...own, ...prepared.tables] }
    }
  } catch (e) {
    if (run === runs) {
      running.value = ''
      fail(e)
    }
    return
  }
  if (run !== runs) return
  running.value = ''
  try {
    const res = props.tables
      ? sqlLib.run(prepared.query, [], [...new Set(prepared.tables.flatMap((t) => t.names))], prepared.tables, {
          data: false,
          known: props.tables().map((t) => t.name),
        })
      : sqlLib.run(prepared.query, data, names, prepared.tables, { base: props.baseTables })
    error.value = ''
    outcome.value = { rows: res.rows.length, ms: res.ms }
    show(res)
  } catch (e) {
    fail(e)
  }
}

function useExample(text) {
  editor.setDoc(text)
  remember(text)
  runQuery()
  editor.focus()
}

/** While connected, add an example joining the file with another CSV or CSVY file on the server (a small one). */
async function addJoinExample() {
  const files = await tableFiles()
  const others = (files ?? []).filter((f) => f.key !== props.fileKey && f.size <= 1024 * 1024).map((f) => f.key)
  if (!others.length) return
  const q = await filesLib.joinExample(names, others)
  if (q && !examples.value.includes(q)) examples.value = [...examples.value, q]
}

/** A base's table as a query sees it: { names, rows }. */
function tableOf(t) {
  const { columns, rows, types } = t.source()
  const names = sqlLib.columnNames(columns)
  return { names, rows: sqlLib.records(names, rows, types) }
}

/** A base's examples: a peek at its first tables, and a JOIN of two on a column both have. */
function baseExamples() {
  const tables = props.tables()
  const out = tables.slice(0, 3).map((t) => `SELECT * FROM ${sqlLib.quote(t.name)} LIMIT 10`)
  const cols = (t) => {
    try {
      return sqlLib.columnNames(t.source().columns)
    } catch {
      return []
    }
  }
  const read = tables.slice(0, 4).map((t) => ({ t, names: cols(t) }))
  for (const [i, a] of read.entries())
    for (const b of read.slice(i + 1)) {
      const on = a.names.find((n) => b.names.includes(n))
      if (on) {
        const c = sqlLib.quote(on)
        return [...out, `SELECT * FROM ${sqlLib.quote(a.t.name)} a JOIN ${sqlLib.quote(b.t.name)} b ON a.${c} = b.${c} LIMIT 10`]
      }
    }
  return out
}

onMounted(async () => {
  if (props.windowKey) dialog.value.show()
  else dialog.value.showModal()
  const { columns, rows, types } = props.tables ? { columns: [], rows: [], types: [] } : props.source()
  ;[sqlLib, filesLib] = await Promise.all([import('../sql.js'), import('../sqlfiles.js')])
  if (!host.value) return
  names = sqlLib.columnNames(columns)
  data = sqlLib.records(names, rows, types)
  examples.value = props.tables ? baseExamples() : sqlLib.examples(names, data)
  editor = sqlLib.createSqlEditor(host.value, { doc: query, onChange: remember, onRun: runQuery })
  ready.value = true
  // A saved report runs as it opens.
  if (query.trim()) runQuery()
  await nextTick()
  editor.focus()
  if (!props.tables) addJoinExample()
})

// The divider: dragged with a pointer, or moved with the arrow keys.
function setSplit(v) {
  split.value = Math.min(0.85, Math.max(0.12, v))
  try {
    localStorage.setItem(SPLIT_KEY, String(split.value))
  } catch {}
}
function onDividerDown(e) {
  if (e.button !== 0) return
  e.preventDefault()
  e.currentTarget.setPointerCapture(e.pointerId)
}
function onDividerMove(e) {
  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
  const box = panes.value.getBoundingClientRect()
  const divider = e.currentTarget.offsetHeight
  setSplit((e.clientY - box.top - divider / 2) / (box.height - divider))
}
function onDividerKey(e) {
  const by = { ArrowUp: -0.05, ArrowDown: 0.05 }[e.key]
  if (!by) return
  e.preventDefault()
  setSplit(split.value + by)
}

const fileName = () => (title.value.trim() || 'Untitled report').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim()

/** The result as a CSV file named after the report, in the file's delimiter: the rows the quick filter keeps, in result order. */
function downloadCsv() {
  const { columns } = result.value
  const tsv = props.delimiter === '\t'
  const text = serialize([columns, ...shownRows.value], { delimiter: props.delimiter })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: tsv ? 'text/tab-separated-values' : 'text/csv' }))
  a.download = `${fileName()}${tsv ? '.tsv' : '.csv'}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

let copiedTimer
async function copyMarkdown() {
  const { columns, numeric } = result.value
  try {
    await navigator.clipboard.writeText(markdownTable(columns, shownRows.value, numeric))
    copied.value = 'Copied'
  } catch {
    copied.value = 'Clipboard not available'
  }
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copied.value = ''), 1800)
}

async function togglePrompt() {
  if (promptColumns.value) return void (promptColumns.value = null)
  const files = await tableFiles()
  promptFiles.value = files && files.map((f) => f.key)
  promptColumns.value = props.columns()
}
onUnmounted(() => {
  runs++
  clearTimeout(copiedTimer)
  clearTimeout(typingTimer)
  editor?.destroy()
  table?.destroy()
})

const plural = (n, word) => `${n.toLocaleString()} ${n === 1 ? word : `${word}s`}`
</script>

<template>
  <Teleport :to="windowKey ? desk.el.value : 'body'" :disabled="!windowKey">
  <dialog
    ref="dialog"
    class="sql"
    :class="{ window: !!windowKey, front: windowKey && desk.front(windowKey) }"
    :style="windowKey ? desk.style(windowKey) : undefined"
    :data-window="windowKey ? '' : undefined"
    :data-win="windowKey || undefined"
    :aria-labelledby="`sql-title-${uid}`"
    @close="emit('close')"
    @keydown="onWindowKey"
    @pointerdown.capture="windowKey && desk.raise(windowKey)"
    @focusin="windowKey && desk.raise(windowKey)"
  >
    <WindowEdges v-if="windowKey" :win-key="windowKey" inside />
    <div class="head" @pointerdown="onBarDown">
      <h2 :id="`sql-title-${uid}`">SQL report</h2>
      <input
        :id="`report-title-${uid}`"
        class="title-input"
        v-bind="NO_FILL"
        name="report-title"
        :value="title"
        placeholder="Untitled report"
        aria-label="Report title"
        spellcheck="false"
        @input="setTitle($event.target.value)"
      />
      <span class="save" :class="saveStatus.state" role="status" :title="saveNote">
        <span class="mark" />{{ saveStatus.label }}
      </span>
      <button class="ai" :aria-expanded="!!promptColumns" @click="togglePrompt">Copy prompt for AI</button>
      <WindowControls v-if="windowKey" :win-key="windowKey" :size="[28, 28]" />
      <button class="close" aria-label="Close" title="Close (Esc)" @click="dialog.close()"><span class="x" /></button>
    </div>
    <p v-if="tables" class="note">
      Query the base's tables by their names, in brackets: <code>SELECT * FROM [TV Shows]</code>. Each is its whole file,
      unsaved edits and formula columns too, in file order: filters and sorting don't apply. Typed columns are values:
      amounts and percents are numbers, dates <code>YYYY-MM-DD</code>, durations seconds, ratings stars, checkboxes 1 or 0. Read-only.
    </p>
    <p v-else class="note">
      Query the whole file as <code>data</code>, formula columns too, in file order: filters and sorting don't apply.
      Typed columns are values: amounts and percents are numbers, dates <code>YYYY-MM-DD</code>, durations seconds, ratings stars, checkboxes 1 or 0. Read-only.
      <template v-if="connection">
        Other CSV and CSVY files on your server join by their path in brackets: <code>JOIN [sales/2026.csv] s</code>.
      </template>
    </p>
    <AiPrompt
      v-if="promptColumns"
      class="prompt"
      :build="(samples) => prompt(promptColumns, samples, promptFiles)"
      @close="promptColumns = null"
    />
    <div class="examples">
      <span class="label">Examples</span>
      <button v-for="q in examples" :key="q" class="example mono" :title="q" @click="useExample(q)">{{ q }}</button>
    </div>
    <div ref="panes" class="panes" :style="{ '--split': split }">
      <div ref="host" class="editor">
        <p v-if="!ready" class="loading">Loading SQL…</p>
      </div>
      <div
        class="divider"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the query and the results"
        :aria-valuenow="Math.round(split * 100)"
        aria-valuemin="12"
        aria-valuemax="85"
        tabindex="0"
        title="Drag to resize"
        @pointerdown="onDividerDown"
        @pointermove="onDividerMove"
        @keydown="onDividerKey"
      />
      <div class="output">
        <div class="bar">
          <button class="primary" :disabled="!ready" title="Run (⌘Enter)" @click="runQuery">
            Run <span class="keys">⌘↵</span>
          </button>
          <div v-if="running" class="meta" role="status">{{ running }}</div>
          <div v-else-if="error" class="error" role="alert"><span class="dot" /><span class="message mono">{{ error }}</span></div>
          <div v-else-if="outcome" class="ok">
            <span class="tick" />{{ plural(outcome.rows, 'row') }}<span class="meta">in {{ outcome.ms < 1 ? '<1' : Math.round(outcome.ms) }} ms</span>
          </div>
          <div v-else class="meta">Columns are the headers; bracket names with spaces, like [Unit price].</div>
          <div v-if="result && !error && !running" class="exports">
            <input
              v-model="find"
              v-bind="NO_FILL"
              class="find"
              type="search"
              name="sql-find"
              placeholder="Filter results"
              aria-label="Filter results"
              spellcheck="false"
            />
            <span v-if="find.trim()" class="meta count" aria-live="polite">{{ shownRows.length.toLocaleString() }} of {{ plural(result.rows.length, 'row') }}</span>
            <span v-if="copied" class="meta" aria-live="polite">{{ copied }}</span>
            <button :title="find.trim() ? 'The rows shown as a CSV file named after the report' : 'The result as a CSV file named after the report'" @click="downloadCsv">Download CSV</button>
            <button :title="find.trim() ? 'The rows shown as a Markdown table' : 'The result as a Markdown table'" @click="copyMarkdown">Copy as Markdown</button>
          </div>
        </div>
        <div class="results">
          <div ref="results" class="grid" />
          <p v-if="!outcome && !error && !running" class="empty">Run a query, or pick an example, to see its results here.</p>
        </div>
      </div>
    </div>
  </dialog>
  </Teleport>
</template>

<style scoped>
.sql {
  display: flex;
  flex-direction: column;
  width: 90vw;
  height: 85vh;
  max-width: none;
  max-height: none;
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--bg);
  color: var(--ink);
}
.sql:not([open]) { display: none; }
@media (max-width: 700px), (max-height: 560px) {
  .sql { width: calc(100vw - 16px); height: calc(100vh - 16px); }
}
.sql::backdrop { background: color-mix(in srgb, #000 40%, transparent); }
/* A window on a base's desktop (windowKey): placed by the desk (inline left, top, width, height, z-index). */
.sql.window {
  position: absolute;
  right: auto;
  bottom: auto;
  margin: 0;
  border-color: var(--win-back);
  overflow: hidden;
  box-shadow: var(--win-shadow-back);
}
.sql.window.front { border-color: var(--win-front); box-shadow: var(--win-shadow-front); }
.sql.window > .head { cursor: move; touch-action: none; user-select: none; }
.sql.window:not(.front) h2 { color: var(--muted-2); }

.head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  padding: 14px 20px 6px;
}
.title-input {
  flex: 0 1 260px;
  min-width: 120px;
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
.ai { margin-left: auto; }
.prompt { margin: 0 20px 10px; }
.save { display: flex; flex: none; align-items: center; gap: 7px; max-width: 100%; overflow: hidden; color: var(--muted-2); font-size: 12.5px; text-overflow: ellipsis; white-space: nowrap; cursor: default; }
.save .mark { flex: none; width: 9px; height: 9px; border-radius: 50%; background: #2f9e44; }
.save.saved .mark { position: relative; width: 12px; height: 12px; }
.save.saved .mark::after {
  content: '';
  position: absolute;
  left: 4px;
  top: 2px;
  width: 3px;
  height: 6px;
  border: solid #fff;
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(45deg);
}
.save.new .mark, .save.saving .mark { background: none; border: 1.5px solid var(--muted); }
.save.error { color: var(--red); font-weight: 600; }
.save.error .mark { border-radius: 0; background: var(--red); }
.exports { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.find {
  width: 200px;
  padding: 4px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
  font-size: 12.5px;
}
.find:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.count { white-space: nowrap; }
h2 { margin: 0; white-space: nowrap; font-size: 17px; font-weight: 600; letter-spacing: 0.02em; }
.note { margin: 0 20px 10px; color: var(--muted-2); font-size: 13px; }
code { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; padding: 0 4px; background: var(--hover); }
.win-controls + .close { margin-left: -14px; }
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

.panes { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; border-top: 1px solid var(--line); }
.editor {
  display: flex;
  flex: var(--split) 1 0;
  min-width: 0;
  min-height: 60px;
  overflow: hidden;
  background: var(--surface);
}
.output { display: flex; flex: calc(1 - var(--split)) 1 0; flex-direction: column; min-width: 0; min-height: 120px; }
.divider {
  position: relative;
  flex: none;
  height: 7px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  background: var(--bg);
  cursor: row-resize;
  touch-action: none;
}
.divider::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 2px;
  width: 36px;
  height: 1px;
  margin-left: -18px;
  border-top: 1px solid var(--muted);
  border-bottom: 1px solid var(--muted);
}
.divider:hover, .divider:focus-visible { background: var(--hover); outline: none; }
.editor :deep(.cm-editor) { min-width: 0; }
.loading { margin: 12px 20px; color: var(--muted); font-size: 13px; }

.bar {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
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
