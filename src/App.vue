<script setup>
import { ref, computed, shallowRef, watch, onUnmounted, defineAsyncComponent } from 'vue'
import CsvTable from './components/CsvTable.vue'
import ColumnsMenu from './components/ColumnsMenu.vue'
import FilterMenu from './components/FilterMenu.vue'
import DownloadMenu from './components/DownloadMenu.vue'
import ReportsMenu from './components/ReportsMenu.vue'
import FormulasMenu from './components/FormulasMenu.vue'
import TextPane from './components/TextPane.vue'
import { DELIMITERS, delimiterName, parse, serialize, columnNames } from './csv.js'
import { samplesOf } from './prompts.js'
import { theme, toggleTheme } from './theme.js'
import { fieldType } from './types.js'
import { isSummary } from './summary.js'
import { splitFrontMatter, toMeta, fromMeta, readYaml, writeCsvy } from './csvy.js'

// Loaded with its SQL engine the first time it opens.
const SqlDialog = defineAsyncComponent(() => import('./components/SqlDialog.vue'))

const TEXT_KEY = 'csvhaus:text'
const NAME_KEY = 'csvhaus:name'
const HEADER_KEY = 'csvhaus:header'
const DELIMITER_KEY = 'csvhaus:delimiter'
const ZOOM_KEY = 'csvhaus:zoom'
const LINES_KEY = 'csvhaus:lines'
// 'true' while the open file came as CSVY: the Text tab then shows its YAML too.
const CSVY_KEY = 'csvhaus:csvy'
// How the open file is being looked at: filters, the sort, and hidden, chip (with their settings), Markdown, typed, sized, frozen, formula and summarized columns, dismissed type suggestions, and its SQL reports.
// Opening another file starts afresh (a CSVY file brings its own); zoom and row height carry over.
const VIEW_KEY = 'csvhaus:view'
// Run SQL's one last query, before SQL reports: moved into the open file's reports on first load, then removed.
const LEGACY_SQL_KEY = 'csvhaus:sql'
// Grid zoom steps; 1 is 100%.
const ZOOMS = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]
// Row heights: the most lines a cell shows. Past one, long text wraps.
const ROW_HEIGHTS = [
  { label: 'Short', lines: 1, title: 'Short rows — one line per cell' },
  { label: 'Medium', lines: 3, title: 'Medium rows — wrap long text, up to 3 lines' },
  { label: 'Tall', lines: 10, title: 'Tall rows — wrap long text, up to 10 lines' },
]
// Above this, keep it in memory only — localStorage quota is ~5MB and a write
// that throws would lose the document that is already there.
const MAX_STORED = 1_000_000

const load = (key) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const save = (key, value) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode, quota, or storage disabled — the app works without it.
  }
}

const text = ref(load(TEXT_KEY) || '')
const name = ref(load(NAME_KEY) || '')
const header = ref(load(HEADER_KEY) !== 'false')
const storedDelimiter = load(DELIMITER_KEY)
const delimiter = ref(DELIMITERS.some((d) => d.value === storedDelimiter) ? storedDelimiter : '')
const storedZoom = Number(load(ZOOM_KEY))
const zoom = ref(ZOOMS.includes(storedZoom) ? storedZoom : 1)
const storedLines = Number(load(LINES_KEY))
const lines = ref(ROW_HEIGHTS.some((r) => r.lines === storedLines) ? storedLines : 1)
const csvy = ref(load(CSVY_KEY) === 'true')

function loadView() {
  try {
    return validView(JSON.parse(load(VIEW_KEY)))
  } catch {
    return {}
  }
}

/** A stored or CSVY view, with anything malformed dropped: it is only ever a convenience. */
function validView(v) {
  if (!v || typeof v !== 'object') return {}
  const str = (x) => typeof x === 'string'
  const list = (x) => (Array.isArray(x) ? x : [])
  return {
    filter: str(v.filter) ? v.filter : '',
    // [{ title, query }] in the order the SQL reports menu lists them. Older views have none.
    reports: list(v.reports)
      .filter((r) => r && str(r.title) && str(r.query))
      .map(({ title, query }) => ({ title, query })),
    rules: list(v.rules).filter(
      (r) => r && Number.isInteger(r.column) && r.column >= 0 && str(r.op) && str(r.value) && str(r.join)
    ),
    columns: {
      hidden: list(v.columns?.hidden).filter(str),
      chips: list(v.columns?.chips).filter(str),
      // Names of columns rendered as Markdown; only the source goes into the file. Older views have none.
      markdown: list(v.columns?.markdown).filter(str),
      // [name, { multi, dictionary: string[] | null, strict }]; only the cell text goes into the file.
      chipSettings: list(v.columns?.chipSettings)
        .filter((c) => Array.isArray(c) && str(c[0]) && c[1] && typeof c[1] === 'object')
        .map(([title, c]) => [
          title,
          {
            multi: c.multi === true,
            dictionary: Array.isArray(c.dictionary) ? c.dictionary.filter(str) : null,
            strict: c.strict === true && Array.isArray(c.dictionary),
          },
        ]),
      // [name, { type, ...settings }] (types.js); like chip settings, only the cell text goes into the file. Older views have none.
      types: list(v.columns?.types)
        .filter((c) => Array.isArray(c) && str(c[0]))
        .map(([title, c]) => [title, fieldType(c)])
        .filter(([, c]) => c),
      widths: list(v.columns?.widths).filter((w) => Array.isArray(w) && str(w[0]) && w[1] > 0),
      frozen: str(v.columns?.frozen) ? v.columns.frozen : null,
      // [{ name, formula, format, after }] in the order shown; after is the column left of it, null when first,
      // format how number or date results show (types.js), null for as they are. Views saved before formula columns have none.
      formulas: list(v.columns?.formulas)
        .filter((f) => f && str(f.name) && str(f.formula))
        .map((f) => ({ name: f.name, formula: f.formula, format: fieldType(f.format), after: str(f.after) ? f.after : null })),
      // Names of columns whose type suggestion was dismissed. Older views have none.
      dismissed: list(v.columns?.dismissed).filter(str),
      // [name, function] for the summary row (summary.js); only shown, never in the file. Older views have none.
      summaries: list(v.columns?.summaries).filter((c) => Array.isArray(c) && str(c[0]) && isSummary(c[1])),
      // { title, dir } of the sorted column, or null for file order. Older views have none.
      sort:
        str(v.columns?.sort?.title) && ['asc', 'desc'].includes(v.columns.sort.dir)
          ? { title: v.columns.sort.title, dir: v.columns.sort.dir }
          : null,
    },
  }
}
const savedView = loadView()
{
  const legacy = load(LEGACY_SQL_KEY)
  if (legacy !== null) {
    if (legacy.trim() && !savedView.reports?.length) savedView.reports = [{ title: 'Untitled report', query: legacy }]
    try {
      localStorage.removeItem(LEGACY_SQL_KEY)
    } catch {}
  }
}

const doc = shallowRef(null)
// The dialect the text was read in, so a save writes it back the same way.
const dialect = shallowRef({})
const parseError = ref('')
const edited = ref(false)
const tab = ref('table')
// Quick filter text, and the column filters ([{ id, field, op, value, join }], see filter.js).
const filter = ref(savedView.filter ?? '')
const rules = ref([])
// The open file's SQL reports, [{ title, query }].
const reports = ref(savedView.reports ?? [])
const counts = ref(null)
// { title, dir } of the sorted column, or null in file order.
const sort = ref(null)
// [{ field, title, visible }] for the Hide columns list.
const columns = ref([])
// How many Text columns look typed (see CsvTable's type suggestions).
const suggestionCount = ref(0)

// Stored filters wait for the table: they name columns by position, the table by field.
let savedRules = savedView.rules
// The table's part of the view ({ hidden, chips, markdown, chipSettings, types, widths, frozen, formulas, summaries, sort, dismissed }), as it last reported it.
let columnView = savedView.columns
// The view as last saved, { filter, rules, columns, reports }, for the CSVY front matter.
const viewState = shallowRef({ filter: filter.value, rules: savedRules ?? [], columns: columnView ?? {}, reports: reports.value })
// A query just moved into the reports is kept now, before anything else is saved.
if (savedView.reports?.length) save(VIEW_KEY, JSON.stringify(viewState.value))
// The CSVY front matter for the open file as it is now viewed.
const meta = computed(() =>
  toMeta(viewState.value, {
    header: header.value,
    delimiter: delimiter.value,
    zoom: zoom.value,
    rowHeight: ROW_HEIGHTS.find((r) => r.lines === lines.value).label.toLowerCase(),
  })
)

// A column that is gone takes its filters with it.
watch(columns, (cols) => {
  if (!cols.length) return
  if (savedRules) {
    rules.value = savedRules
      .filter((r) => r.column < cols.length)
      .map(({ column, ...r }, i) => ({ ...r, id: `saved-${i}`, field: cols[column].field }))
    savedRules = null
    return
  }
  const fields = new Set(cols.map((c) => c.field))
  if (rules.value.some((r) => !fields.has(r.field))) rules.value = rules.value.filter((r) => fields.has(r.field))
})

const table = ref(null)
const fileInput = ref(null)

const summary = computed(() => {
  const c = counts.value
  if (!c) return ''
  const rows = `${c.rows.toLocaleString()} ${c.rows === 1 ? 'row' : 'rows'}`
  const hidden = columns.value.filter((col) => !col.visible).length
  const cols = `${c.columns.toLocaleString()} ${c.columns === 1 ? 'column' : 'columns'}${hidden ? ` (${hidden} hidden)` : ''}`
  return c.shown < c.rows ? `${c.shown.toLocaleString()} of ${rows} × ${cols}` : `${rows} × ${cols}`
})

/** Re-parse the text into the table. */
function applyText() {
  clearTimeout(textTimer)
  textPending = false
  if (!text.value.trim()) {
    doc.value = null
    parseError.value = ''
    return
  }
  const parsed = parse(text.value, { header: header.value, delimiter: delimiter.value })
  dialect.value = parsed
  parseError.value = parsed.error
  doc.value = { columns: parsed.columns, rows: parsed.rows, header: header.value }
}

function persist() {
  try {
    if (text.value.length > MAX_STORED) localStorage.removeItem(TEXT_KEY)
    else localStorage.setItem(TEXT_KEY, text.value)
  } catch {}
  save(NAME_KEY, name.value)
}

// Typing in the text tab re-parses, debounced so a fast typist doesn't rebuild the table per key.
let textTimer
let textPending = false
function onText(value) {
  text.value = value
  edited.value = true
  textPending = true
  clearTimeout(textTimer)
  textTimer = setTimeout(() => {
    applyText()
    persist()
  }, 250)
}

// Table edits go the other way: the text is rewritten from the table, never re-parsed.
let tableTimer
let tablePending = false
function onTableChange() {
  edited.value = true
  tablePending = true
  clearTimeout(tableTimer)
  tableTimer = setTimeout(flushTable, 400)
}
function flushTable() {
  clearTimeout(tableTimer)
  if (!tablePending || !table.value) return
  tablePending = false
  text.value = serialize(table.value.toRows(), dialect.value)
  persist()
}

// Everything kept here per file is also written to and read from CSVY front matter (csvy.js toMeta and
// fromMeta, then validView): new per-file view state must be added there too.
function saveView() {
  const cols = columns.value
  viewState.value = {
    filter: filter.value,
    // By position: fields are renumbered whenever the table is rebuilt.
    rules: rules.value
      .map(({ id, field, ...r }) => ({ ...r, column: cols.findIndex((c) => c.field === field) }))
      .filter((r) => r.column >= 0),
    columns: columnView,
    reports: reports.value.map(({ title, query }) => ({ title, query })),
  }
  save(VIEW_KEY, JSON.stringify(viewState.value))
}
watch([filter, rules, reports], saveView, { deep: true })

function onView(view) {
  columnView = view
  saveView()
}

/**
 * Replace everything with a newly opened or pasted document. Its front matter, when it is CSVY,
 * brings the view and settings back; without one the view starts afresh.
 */
async function loadText(content, fileName = '') {
  content = content.replace(/^﻿/, '')
  const front = splitFrontMatter(content)
  let restored = null
  let notice = ''
  if (front) {
    try {
      restored = fromMeta(await readYaml(front.yaml))
      if (!restored) notice = 'Ignored the YAML front matter: it has no csvhaus settings.'
    } catch {
      notice = 'Ignored the YAML front matter: it could not be read.'
    }
  }
  clearTimeout(tableTimer)
  tablePending = false
  text.value = front ? front.csv : content
  name.value = fileName
  edited.value = false
  csvy.value = !!front
  save(CSVY_KEY, String(csvy.value))
  const view = restored ? validView(restored.view) : {}
  if (restored) restoreSettings(restored.settings)
  filter.value = view.filter ?? ''
  rules.value = []
  reports.value = view.reports ?? []
  sqlReport.value = null
  savedRules = view.rules ?? null
  columnView = view.columns ?? {}
  saveView()
  table.value?.resetColumns(view.columns)
  tab.value = 'table'
  applyText()
  persist()
  if (notice && !parseError.value) parseError.value = notice
}

/** Header row, delimiter, zoom and row height from CSVY front matter; ones that aren't valid stay as they are. */
function restoreSettings(s) {
  if (typeof s.header === 'boolean') save(HEADER_KEY, String((header.value = s.header)))
  const d = s.delimiter ?? ''
  if (DELIMITERS.some((x) => x.value === d)) save(DELIMITER_KEY, (delimiter.value = d))
  if (ZOOMS.includes(s.zoom)) save(ZOOM_KEY, String((zoom.value = s.zoom)))
  const r = ROW_HEIGHTS.find((r) => r.label.toLowerCase() === s.rowHeight)
  if (r) save(LINES_KEY, String((lines.value = r.lines)))
}

async function openFile(file) {
  if (!file) return
  let content
  try {
    content = await file.text()
  } catch {
    parseError.value = `Could not read ${file.name}. Try opening it again.`
    return
  }
  await loadText(content, file.name)
}

function onFileInput(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  openFile(file)
}

async function pasteDocument() {
  let content
  try {
    content = await navigator.clipboard.readText()
  } catch {
    parseError.value = 'Clipboard not available. Paste into the Text tab instead.'
    return
  }
  await loadText(content)
}

// The Download menu, one entry per option: file() gives the text to save, its name (from the
// open file's, or data.csv / data.tsv) and optionally its MIME type, with the table's edits already
// settled into text. It may return a promise.
const DOWNLOADS = [
  {
    id: 'csv',
    title: 'CSV',
    note: 'The file itself: every row in file order, every column. No formula columns, summaries or view settings.',
    file: (base, ext) => ({ text: text.value, name: csvy.value || !name.value ? `${base}${ext}` : name.value }),
  },
  {
    id: 'view',
    title: 'Current view',
    note: 'Filtered rows as sorted, visible columns as ordered, formulas as shown. No hidden columns or summary.',
    file: (base, ext) => ({ text: serialize(table.value.toViewRows(), dialect.value), name: `${base}-view${ext}` }),
  },
  {
    id: 'csvy',
    title: 'CSVY',
    note: 'The full CSV plus every view setting, in YAML front matter. Reopen it in csvhaus to get everything back.',
    file: async (base) => ({
      text: await writeCsvy(meta.value, text.value),
      name: `${base}.csvy`,
      type: 'application/x-csvy',
    }),
  },
]

async function download(id) {
  flushTable()
  const tsv = dialect.value.delimiter === '\t'
  const [, base = 'data', own] = name.value.match(/^(.+?)(\.[^.]*)?$/) ?? []
  const ext = own && !/^\.csvy$/i.test(own) ? own : tsv ? '.tsv' : '.csv'
  const file = await DOWNLOADS.find((d) => d.id === id).file(base, ext)
  const blob = new Blob([file.text], { type: file.type ?? (tsv ? 'text/tab-separated-values' : 'text/csv') })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// The Copy as menu, one entry per format, like the Download menu: copy() puts it on the clipboard and
// returns how much it copied, { rows, total }, or null when there was nothing to copy.
const COPIES = [
  {
    id: 'svg',
    title: 'SVG',
    note: 'A picture of the table as shown: filtered, sorted, zoomed, in this theme. Up to 1,000 rows.',
    copy: copySvg,
  },
  {
    id: 'markdown',
    title: 'Markdown',
    note: 'The current view as a Markdown table: filtered rows as sorted, visible columns as ordered, formulas as shown. No summary row.',
    copy: copyMarkdown,
  },
]

// The Copy as menu says what happened for a moment.
const copied = ref('')
let copiedTimer
async function writeSvg(svg) {
  // As an image where the browser can put one on the clipboard, and always as markup.
  if (globalThis.ClipboardItem?.supports?.('image/svg+xml')) {
    const blob = (type) => new Blob([svg], { type })
    try {
      return await navigator.clipboard.write([
        new ClipboardItem({ 'image/svg+xml': blob('image/svg+xml'), 'text/plain': blob('text/plain') }),
      ])
    } catch {}
  }
  await navigator.clipboard.writeText(svg)
}
async function copySvg() {
  const shot = table.value.toSvg()
  if (!shot) return null
  await writeSvg(shot.svg)
  return { rows: shot.rows, total: shot.total }
}
async function copyMarkdown() {
  flushTable()
  const md = table.value.toMarkdown()
  if (!md) return null
  await navigator.clipboard.writeText(md.text)
  return { rows: md.rows, total: md.rows }
}
async function copyAs(id) {
  const option = COPIES.find((c) => c.id === id)
  let done
  try {
    done = await option.copy()
  } catch {
    parseError.value = `Clipboard not available. Could not copy the table as ${option.title}.`
    return
  }
  if (!done) return
  copied.value =
    done.rows < done.total ? `Copied ${done.rows.toLocaleString()} of ${done.total.toLocaleString()} rows` : 'Copied'
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copied.value = ''), 1800)
}

// Both change how the text is read, so settle any table edits into it first.
function setHeader(value) {
  flushTable()
  header.value = value
  save(HEADER_KEY, String(value))
  applyText()
}
function setDelimiter(value) {
  flushTable()
  delimiter.value = value
  save(DELIMITER_KEY, value)
  applyText()
}

// SQL reports read the text, freshly parsed: every row in file order, whatever the view shows.
// Formula columns come after the file's own, as their cells show them; the table's rows are the parsed ones.
// types are each column's type or formula format, by name from the view, so sql.js can read typed cells as values;
// formula says which columns are formula columns.
// The report open in the SQL popup: { index } in reports, null for a new one not yet saved; or null when closed.
const sqlReport = ref(null)
function sqlSource() {
  flushTable()
  const parsed = parse(text.value, { header: header.value, delimiter: delimiter.value })
  const byName = new Map([
    ...(columnView.types ?? []),
    ...(columnView.formulas ?? []).filter((f) => f.format).map((f) => [f.name, f.format]),
  ])
  const typesOf = (columns) => columns.map((c) => byName.get(c) ?? null)
  const formulas = table.value?.formulaColumns()
  if (!formulas?.names.length || formulas.rows.length !== parsed.rows.length)
    return { ...parsed, types: typesOf(parsed.columns), formula: parsed.columns.map(() => false) }
  const width = parsed.columns.length
  const columns = [...parsed.columns, ...formulas.names]
  return {
    columns,
    types: typesOf(columns),
    formula: columns.map((_, i) => i >= width),
    rows: parsed.rows.map((r, i) => [...Array.from({ length: width }, (_, k) => r[k] ?? ''), ...formulas.rows[i]]),
  }
}

/** The columns as a query sees them, for Copy prompt for AI: names as the query writes them, types, a few cells. */
function sqlColumns() {
  const { columns, types, rows, formula } = sqlSource()
  const sample = rows.slice(0, 500)
  return columnNames(columns).map((name, i) => ({
    name,
    type: types[i],
    formula: formula[i],
    result: formula[i] ? (table.value?.promptColumns().find((c) => c.formula && c.name === columns[i])?.result ?? null) : null,
    samples: samplesOf(sample.map((r) => r[i])),
  }))
}

function openReport(index) {
  sqlReport.value = { index }
}
/** The popup's title or query changed: a new report is added with its first change. */
function saveReport(report) {
  const r = sqlReport.value
  if (!r) return
  if (r.index === null) {
    reports.value.push(report)
    r.index = reports.value.length - 1
  } else reports.value[r.index] = report
}
function moveReport(from, to) {
  const [r] = reports.value.splice(from, 1)
  reports.value.splice(to, 0, r)
}

// Formula columns in table order, for the Formulas menu (CsvTable's formulas event).
const formulaList = ref([])

function setZoom(step) {
  const i = ZOOMS.indexOf(zoom.value)
  zoom.value = step === 0 ? 1 : ZOOMS[Math.min(Math.max(i + step, 0), ZOOMS.length - 1)]
  save(ZOOM_KEY, String(zoom.value))
}

function setLines(value) {
  lines.value = value
  save(LINES_KEY, String(value))
}

function showTab(next) {
  if (next === 'text') flushTable()
  else if (textPending) {
    applyText()
    persist()
  }
  tab.value = next
}

// --- Drag and drop -------------------------------------------------------

const dragging = ref(false)
let dragDepth = 0
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files')
function onDragEnter(e) {
  if (!hasFiles(e)) return
  dragDepth++
  dragging.value = true
}
function onDragLeave(e) {
  if (!hasFiles(e)) return
  if (--dragDepth <= 0) {
    dragDepth = 0
    dragging.value = false
  }
}
function onDrop(e) {
  dragDepth = 0
  dragging.value = false
  openFile(e.dataTransfer?.files?.[0])
}

// Keep the last session's work if the tab is closed mid-debounce.
const onUnload = () => {
  flushTable()
  if (textPending) persist()
}
addEventListener('pagehide', onUnload)
onUnmounted(() => {
  clearTimeout(textTimer)
  clearTimeout(tableTimer)
  clearTimeout(copiedTimer)
  removeEventListener('pagehide', onUnload)
})

// Restore whatever was open last time.
applyText()
</script>

<template>
  <div
    class="app"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <header>
      <button class="tab" :class="{ on: tab === 'table' }" @click="showTab('table')">Table</button>
      <button class="tab" :class="{ on: tab === 'text' }" @click="showTab('text')">Text</button>
      <div class="spacer" />
      <button
        class="theme"
        role="switch"
        :aria-checked="theme === 'dark'"
        aria-label="Dark theme"
        :title="`${theme === 'dark' ? 'Dark' : 'Light'} theme — click for ${theme === 'dark' ? 'light' : 'dark'}`"
        @click="toggleTheme"
      >
        <span class="bullet" /><span class="theme-label">{{ theme === 'dark' ? 'Dark' : 'Light' }}</span>
      </button>
      <div class="marks">
        <span class="sq" /><span class="ci" /><span class="tri" />
      </div>
    </header>

    <TextPane
      v-if="tab === 'text'"
      :model-value="text"
      :error="parseError"
      :meta="csvy ? meta : null"
      @update:model-value="onText"
      @open-file="fileInput.click()"
      @show-table="showTab('table')"
    />

    <main v-show="tab === 'table'" class="viewer">
      <div class="bar">
        <button @click="fileInput.click()">Open file…</button>
        <DownloadMenu :options="DOWNLOADS" :disabled="!doc" @pick="download" />
        <DownloadMenu label="Copy as" :status="copied" :options="COPIES" :disabled="!doc" @pick="copyAs" />
        <span class="div" />
        <button :disabled="!doc" @click="table.addRow()">Add row</button>
        <button :disabled="!doc" title="Undo (⌘Z)" @click="table.undo()">Undo</button>
        <button :disabled="!doc" title="Redo (⌘Y)" @click="table.redo()">Redo</button>
        <span class="div" />
        <ColumnsMenu
          :columns="columns"
          @toggle="(field, visible) => table.setColumnVisible(field, visible)"
          @show-all="table.showAllColumns()"
        />
        <FilterMenu v-model:rules="rules" :columns="columns" :values="(field) => table.columnValues(field)" />
        <ReportsMenu
          :reports="reports"
          :disabled="!doc"
          :columns="sqlColumns"
          @open="openReport"
          @new="openReport(null)"
          @delete="(i) => reports.splice(i, 1)"
          @move="moveReport"
        />
        <FormulasMenu
          :formulas="formulaList"
          :disabled="!doc"
          :columns="() => table.promptColumns()"
          @edit="(field) => table.editFormula(field)"
          @delete="(field) => table.deleteFormula(field)"
          @add="table.addFormula()"
        />
        <button
          v-if="doc && suggestionCount"
          class="suggest"
          title="Text columns that look like numbers, dates or times: give them a type"
          @click="table.reviewSuggestions()"
        >
          Review suggestions ({{ suggestionCount }})
        </button>
        <span class="div" />
        <button
          class="check-button"
          role="checkbox"
          :aria-checked="header"
          title="Use the first row as column names"
          @click="setHeader(!header)"
        >
          <span class="check" :class="{ on: header }" />Header row
        </button>
        <label class="field">
          <span>Delimiter</span>
          <select :value="delimiter" @change="setDelimiter($event.target.value)">
            <option v-for="d in DELIMITERS" :key="d.label" :value="d.value">{{ d.label }}</option>
          </select>
        </label>
        <div class="spacer" />
        <button v-if="sort" class="sorted" title="Clear sort and go back to file order" @click="table.clearSort()">
          Sorted by <strong>{{ sort.title || 'untitled' }}</strong>
          <span :class="sort.dir === 'asc' ? 'up' : 'down'" />
          <span class="x" aria-label="Clear sort" />
        </button>
        <div class="rows" role="radiogroup" aria-label="Row height">
          <button
            v-for="r in ROW_HEIGHTS"
            :key="r.lines"
            role="radio"
            :aria-checked="lines === r.lines"
            :aria-label="`${r.label} rows`"
            :title="r.title"
            :class="{ on: lines === r.lines }"
            @click="setLines(r.lines)"
          >
            <span class="lines" :class="r.label.toLowerCase()" />
          </button>
        </div>
        <div class="zoom" role="group" aria-label="Grid text size">
          <button title="Smaller text" aria-label="Smaller text" :disabled="zoom === ZOOMS[0]" @click="setZoom(-1)">
            <span class="minus" />
          </button>
          <button class="level mono" title="Reset to 100%" @click="setZoom(0)">{{ Math.round(zoom * 100) }}%</button>
          <button title="Larger text" aria-label="Larger text" :disabled="zoom === ZOOMS.at(-1)" @click="setZoom(1)">
            <span class="plus" />
          </button>
        </div>
        <label class="field quick-filter">
          <span>Quick filter</span>
          <input v-model="filter" type="search" placeholder="Any cell contains…" :disabled="!doc" />
        </label>
      </div>

      <div class="body">
        <CsvTable
          ref="table"
          :doc="doc"
          :filter="filter"
          :rules="rules"
          :active="tab === 'table'"
          :scale="zoom"
          :lines="lines"
          :saved="savedView.columns"
          @change="onTableChange"
          @count="counts = $event"
          @sort="sort = $event"
          @columns="columns = $event"
          @suggestions="suggestionCount = $event"
          @formulas="formulaList = $event"
          @view="onView"
        />
        <div v-if="!doc" class="empty">
          <p class="lead">Open a CSV file to view and edit it.</p>
          <p>Drop a file anywhere on the page, open one, or paste CSV text.</p>
          <div class="actions">
            <button class="primary" @click="fileInput.click()">Open file…</button>
            <button @click="pasteDocument">Paste</button>
          </div>
          <p class="note">Everything stays in this browser. Nothing is uploaded.</p>
        </div>
      </div>

      <div class="status">
        <div v-if="parseError" class="error"><span class="dot" />{{ parseError }}</div>
        <template v-if="doc">
          <div class="ok"><span class="tick" />{{ summary }}</div>
          <span class="meta">{{ delimiterName(dialect.delimiter) }}-separated</span>
          <span v-if="name" class="meta name mono">{{ name }}</span>
          <span v-if="edited" class="meta edited"><span class="tri" />Edited</span>
          <div class="spacer" />
          <span class="hint">Double-click or Enter to edit · Right-click for rows and columns</span>
        </template>
      </div>
    </main>

    <SqlDialog
      v-if="sqlReport"
      :source="sqlSource"
      :report="sqlReport.index === null ? null : reports[sqlReport.index]"
      :delimiter="dialect.delimiter || ','"
      :columns="sqlColumns"
      @save="saveReport"
      @close="sqlReport = null"
    />

    <div v-if="dragging" class="drop"><span>Drop to open</span></div>

    <input
      ref="fileInput"
      type="file"
      accept=".csv,.tsv,.tab,.txt,.csvy,text/csv,text/tab-separated-values,text/plain"
      aria-label="Choose a CSV file"
      hidden
      @change="onFileInput"
    />
  </div>
</template>

<style scoped>
.app {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--bg);
}
header {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  padding: 16px 20px 0;
  border-bottom: 2px solid var(--edge);
}
.spacer { flex: 1; }
.tab {
  font-weight: 600;
  letter-spacing: 0.02em;
  padding: 8px 16px 10px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  margin-bottom: -2px;
}
.tab.on {
  background: var(--fill);
  color: var(--fill-ink);
  border-bottom-color: var(--fill);
}
.theme {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  padding: 5px 10px;
  margin: 0 12px 8px 0;
  border: 1px solid var(--edge);
  background: transparent;
}
.theme:hover { background: var(--hover); }
.bullet { width: 10px; height: 10px; border-radius: 50%; background: var(--ink); }
.marks { display: flex; gap: 6px; align-items: center; padding-bottom: 12px; }
.sq { width: 12px; height: 12px; background: var(--red); }
.ci { width: 12px; height: 12px; background: var(--blue); border-radius: 50%; }
.tri { width: 12px; height: 12px; background: var(--yellow); clip-path: polygon(50% 0, 100% 100%, 0 100%); }

.viewer {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 10px 20px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}
.bar button {
  padding: 5px 10px;
  border: none;
  background: transparent;
  white-space: nowrap;
}
.bar button:hover:not(:disabled) { background: var(--hover); }
.bar button:disabled { color: var(--muted); cursor: default; }
.bar button.suggest { display: flex; align-items: center; gap: 7px; }
.bar button.suggest::before { content: ''; width: 8px; height: 8px; background: var(--yellow); }
.div { width: 1px; height: 18px; background: var(--edge); margin: 0 8px; }
.check-button { display: flex; align-items: center; gap: 8px; }
.check {
  flex: none;
  width: 12px;
  height: 12px;
  border: 1px solid var(--edge);
}
.check.on { background: var(--blue); border-color: var(--blue); }
.field {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: 8px;
  font-size: 13px;
}
.field > span { font-weight: 600; letter-spacing: 0.02em; }
.field select, .field input {
  padding: 4px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
}
.field input { width: 220px; max-width: 40vw; padding: 5px 10px; }
.field input:disabled { opacity: 0.5; }
.bar button.sorted {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-right: 8px;
  padding: 4px 8px 4px 10px;
  border: 1px solid var(--edge);
  font-size: 13px;
}
.sorted strong { font-weight: 600; max-width: 20ch; overflow: hidden; text-overflow: ellipsis; }
.up { width: 10px; height: 8px; background: var(--blue); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.down { width: 10px; height: 8px; background: var(--red); clip-path: polygon(0 0, 100% 0, 50% 100%); }
.x { position: relative; width: 10px; height: 10px; margin-left: 2px; }
.x::before, .x::after {
  content: '';
  position: absolute;
  inset: 4px -1px;
  background: currentColor;
  transform: rotate(45deg);
}
.x::after { transform: rotate(-45deg); }
.zoom { display: flex; align-items: center; border: 1px solid var(--edge); margin-right: 8px; }
.bar .zoom button { display: grid; place-items: center; min-width: 28px; height: 26px; padding: 0 6px; }
.bar .zoom .level { min-width: 52px; font-size: 12px; border-left: 1px solid var(--line); border-right: 1px solid var(--line); }
.minus, .plus { position: relative; width: 10px; height: 10px; }
.rows { display: flex; align-items: center; border: 1px solid var(--edge); margin-right: 8px; }
.bar .rows button { display: grid; place-items: center; min-width: 30px; height: 26px; padding: 0 7px; }
.bar .rows button + button { border-left: 1px solid var(--line); }
.bar .rows button.on { background: var(--fill); color: var(--fill-ink); }
/* A row of text lines, as many as the height shows: one bar, a short stack, a tall one. */
.lines {
  width: 13px;
  background: repeating-linear-gradient(currentColor 0 2px, transparent 2px 4px);
}
.lines.short { height: 2px; }
.lines.medium { height: 6px; }
.lines.tall { height: 14px; }
.minus::before, .plus::before, .plus::after {
  content: '';
  position: absolute;
  inset: 4px 0;
  background: currentColor;
}
.plus::after { inset: 0 4px; }

.body {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
  background: var(--surface);
}
.empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 24px;
  color: var(--muted-2);
  text-align: center;
}
.empty p { margin: 0; }
.empty .lead { font-size: 18px; font-weight: 600; color: var(--ink); margin-bottom: 4px; }
.empty .note { margin-top: 18px; font-size: 13px; color: var(--muted); }
.actions { display: flex; gap: 8px; margin-top: 18px; }
.actions button {
  padding: 7px 16px;
  border: 1px solid var(--edge);
  background: transparent;
}
.actions button:hover { background: var(--hover); }
.actions button.primary {
  font-weight: 600;
  background: var(--fill);
  border-color: var(--fill);
  color: var(--fill-ink);
}
.actions button.primary:hover { background: var(--red); border-color: var(--red); color: #fff; }

.status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 18px;
  row-gap: 6px;
  min-height: 45px;
  padding: 10px 20px;
  border-top: 2px solid var(--edge);
  background: var(--bg);
  font-size: 13px;
}
.error, .ok { display: flex; align-items: center; gap: 8px; min-width: 0; }
.error { color: var(--red); }
.ok { color: var(--ink); }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.tick { flex: none; width: 10px; height: 10px; background: var(--blue); border-radius: 50%; }
.meta { color: var(--muted-2); }
.name { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 40ch; }
.edited { display: flex; align-items: center; gap: 7px; }
.edited .tri { width: 10px; height: 10px; }
.hint { color: var(--muted); }

.drop {
  position: absolute;
  inset: 8px;
  z-index: 50;
  display: grid;
  place-items: center;
  border: 2px dashed var(--edge);
  background: color-mix(in srgb, var(--bg) 85%, transparent);
  font-size: 18px;
  font-weight: 600;
  pointer-events: none;
}

@media (max-width: 760px) {
  header { padding: 12px 12px 0; }
  .tab { padding: 8px 12px 10px; }
  .theme { margin-right: 0; }
  .theme-label, .marks, .hint { display: none; }
  .bar, .status { padding-left: 12px; padding-right: 12px; }
  .div { display: none; }
  .quick-filter { margin-left: 0; width: 100%; }
  .quick-filter input { flex: 1; width: auto; max-width: none; }
}
</style>
