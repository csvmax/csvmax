<script>
import { HistoryModule as History } from 'tabulator-tables'

// Tabulator's step replays (HistoryModule.undoers and redoers) are one set for every table, but the ones CsvTable
// adds close over its own grid. In a base several CsvTables are open at once, so each keeps its own (claimReplays,
// as it is set up) and a step replays with those of the table it was made in (this.table: the step's Tabulator).
const replaysOf = new WeakMap()
const CORE = new Set(['cellEdit', 'rowAdd', 'rowDelete', 'rowMove'])
function claimReplays() {
  const mine = { undo: {}, redo: {} }
  for (const [kind, replays] of [['undo', History.undoers], ['redo', History.redoers]]) {
    for (const [type, fn] of Object.entries(replays)) {
      if (CORE.has(type) || fn.dispatch) continue
      mine[kind][type] = fn
      const dispatch = function (action) {
        return replaysOf.get(this.table)?.[kind][type]?.call(this, action)
      }
      dispatch.dispatch = true
      replays[type] = dispatch
    }
  }
  return mine
}
</script>

<script setup>
import { ref, watch, nextTick, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import {
  Tabulator,
  AccessorModule,
  ColumnCalcsModule,
  EditModule,
  ExportModule,
  FilterModule,
  FormatModule,
  FrozenColumnsModule,
  GroupRowsModule,
  HistoryModule,
  InteractionModule,
  KeybindingsModule,
  MenuModule,
  MoveColumnsModule,
  MutatorModule,
  PopupModule,
  ResizeColumnsModule,
  ResizeTableModule,
  SelectRangeModule,
  SortModule,
  TooltipModule,
} from 'tabulator-tables'
import { letters, typed, cellValue, parseTsv, tsvField, columnNames } from '../csv.js'
import { markdownTable } from '../mdtable.js'
import { formulaPrompt, samplesOf } from '../prompts.js'
import * as summary from '../summary.js'
import { tableToSvg } from '../svg.js'
import { compile, isActive } from '../filter.js'
import { ONE_COLOR, COLORS, chipParts, joinParts, looksMulti, wordColor, linkValues, joinLinks, chipKey, colorOf, nextColor, withValues, legacyOptions, offListColors } from '../chips.js'
import * as types from '../types.js'
import * as cleanup from '../cleanup.js'
import { typedField, mountPopup, noFill } from '../pickers.js'
import { linkOf, markdownLink, isEmail as isEmailText } from '../links.js'
import { pointerDrag } from '../drag.js'
import { icon } from '../icons.js'
import { shiftHeld } from '../shift.js'
import { Reader, loadReader, mountReader } from '../reader.js'
import { connection, pickPath, readValue, pathValues, isUrlValue, publicUrl, isImageKey, isMarkdownKey, baseName } from '../server.js'
import SuggestionsDialog from './SuggestionsDialog.vue'
import FindReplaceDialog from './FindReplaceDialog.vue'
import SplitColumnDialog from './SplitColumnDialog.vue'
import DedupeDialog from './DedupeDialog.vue'
import AddColumnPopover from './AddColumnPopover.vue'
import PasteDialog from './PasteDialog.vue'
// Field settings, with every type's settings (and Link, Lookup and Rollup's): not in the first download, fetched
// once the grid is built (so a double-click on a header and typing finds it there).
const loadFieldDialog = () => import('./FieldDialog.vue')
const FieldDialog = defineAsyncComponent(loadFieldDialog)

Tabulator.registerModule([
  AccessorModule,
  ColumnCalcsModule,
  EditModule,
  ExportModule,
  FilterModule,
  FormatModule,
  FrozenColumnsModule,
  GroupRowsModule,
  HistoryModule,
  InteractionModule,
  KeybindingsModule,
  MenuModule,
  MoveColumnsModule,
  MutatorModule,
  PopupModule,
  ResizeColumnsModule,
  ResizeTableModule,
  SelectRangeModule,
  SortModule,
  TooltipModule,
])

// Columns size themselves to their content up to MAX_WIDTH, then truncate with
// an ellipsis, and never below AUTO_MIN_WIDTH. Both only bound the automatic
// size: a column can be dragged wider, or narrower down to MIN_WIDTH. A column
// just added starts at NEW_WIDTH (see startWide), but a formula column is sized
// to its results right away. All are at 100% zoom and grow with it.
const MAX_WIDTH = 320
const AUTO_MIN_WIDTH = 80
const NEW_WIDTH = 160
const MIN_WIDTH = 48
const TIP_LIMIT = 2000
// A Markdown cell's hover preview is a document that scrolls inside itself, so it can show more.
const RICH_TIP_LIMIT = 20000
// Options a chip editor lists before asking for more letters.
const SUGGEST_LIMIT = 200
// A chips column's settings until the user saves some: one value per cell, any value allowed.
const CHIP_DEFAULTS = { type: 'chips', multi: false, open: true, options: [] }
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
// Rows past this are left out of Copy as SVG: a picture of more is too big to paste anywhere.
const SVG_ROWS = 1000
// Most columns the rows can be grouped by, one inside another.
const GROUP_LEVELS = 3
// Width the gutter's drag grip, checkbox and expand icon add to the row numbers, at 100% zoom.
const GUTTER_CONTROLS = 46

const props = defineProps({
  // { columns: string[], rows: string[][], header: boolean }, or null for nothing loaded.
  doc: { type: Object, default: null },
  // Quick filter: rows with any visible cell containing this.
  filter: { type: String, default: '' },
  // Column filters, [{ id, field, op, value, join }]; see filter.js.
  rules: { type: Array, default: () => [] },
  // Tabulator measures content to size columns, so it can't be built while hidden.
  active: { type: Boolean, default: true },
  // Grid zoom: 1 is 100%. Scales text, padding and the column width limits.
  scale: { type: Number, default: 1 },
  // Most lines a cell shows. At 1 text stays on one line; above it, long text wraps.
  lines: { type: Number, default: 1 },
  // Field types (formula columns too), hidden, sized, frozen and summarized columns, dismissed type suggestions and the sort from last time, as the view event gives them. Read once, when mounted.
  saved: { type: Object, default: null },
  // In a base, this table's link fields (BaseApp's linkContext, over linkhub.js); null outside one, where link
  // columns only show (their file names the other table) and lookups and rollups can't be worked out.
  links: { type: Object, default: null },
})
// rows: the rows, their cells or how they show changed, for the gallery (see Gallery below); it reads them again.
// open: a row (Tabulator's internal one) to open in the card popup: its expand icon, Expand row, or Shift+Space.
// note: a short line for the status bar after a copy, cut, paste or clear ("Pasted 12 cells").
// filter: Filter this value's rules for a cell, [{ field, op, value }], to add to the column filters.
// open-link: (table, id, onTop) a link chip clicked, to open that row of the other table in a popup.
// built: the grid is built (again), for the base's link hub.
// group: the levels the rows are grouped by now, [{ field, title, dir }] (none: []), for the Group panel.
const emit = defineEmits(['change', 'count', 'sort', 'group', 'columns', 'view', 'suggestions', 'rows', 'renamed', 'open', 'note', 'filter', 'open-link', 'built'])

const host = ref(null)
let table = null
let ready = false
// Whether the table was last built with a header row.
let builtHeader = null
// Stops the "+ Add row" bar following Shift.
let stopShift = null
let pending = false
// Field → header text. Fields are opaque (c0, c1…) so header names can be
// anything — empty, duplicated, or full of dots that Tabulator would read as paths.
let titles = new Map()
// Names of hidden columns. Kept by name so they stay hidden when the text is
// edited and the table rebuilt; App clears them when another file is opened.
const hidden = new Set()
// Name → field type entry, { type, ...settings } (types.js columnType), of each file column that isn't
// Text: Long text, Markdown, URL, Email, Chips ({ multi, open, options }) or a value type
// (Number, Currency… with its format). Kept the same way. A formula column's type is its def (formulaDefs).
const kinds = new Map()
// Name → width at 100% zoom, for columns the user sized. Kept the same way.
const widths = new Map()
// Fields of columns added since the table was built that started at NEW_WIDTH and have stayed empty
// since: they keep it when measured again (see fitFloor). Never saved.
const fresh = new Set()
// Name → summary function (summary.js) shown under the column, kept the same way.
// None is no entry.
const summaries = new Map()
// Names of columns whose type suggestion was dismissed, kept the same way.
const dismissed = new Set()
// Name of the last frozen column: it and every column left of it stay put when
// scrolling sideways. Null for none. Kept the same way.
let frozenTo = null
// { title, dir } of the sorted column, or null for file order. Kept the same way.
let sortBy = null
// Group by: [{ title, dir }], outermost level first, kept the same way. Whether groups start collapsed (Collapse
// all), and the groups that are the other way, each as the JSON of its values' path ([outermost, …, its own]).
// See Grouping.
let groupBy = []
let groupsClosed = false
const toggled = new Set()
// Fields in order as last reported, so a move can tell where its column came from.
let order = []
// Field → { options, colors } for chips columns (see shownOptions); worked out when first needed
// and dropped whenever the data changes.
const chipColorCache = new Map()
let nextField = 0
// The open Field settings dialog: { field (null for a new formula column), anchor, name, entry }, or null.
const fieldDialog = ref(null)
// The open Find and replace or Split column dialog: { field, title, rows }, or null.
const replacing = ref(null)
const splitting = ref(null)
// The open Remove duplicate rows dialog: { count, rows }, or null.
const deduping = ref(null)

// Formula columns (see formula.js): view-only columns worked out from each
// row's cells. Their definitions, { name, formula, after }, in the order they
// are shown; after is the name of the column to their left, null for first.
// Kept across rebuilds like hidden columns; App clears them when another file is opened.
// def.format, when set, is how number or date results are shown: a types.js type. def.chips, when set (an array,
// the Chips format's list of values, [{ name, color }]), shows each result as chips instead; def.format is null then.
let formulaDefs = []
/** A formula entry's format as a def keeps it: { format, chips }. */
const formulaFormat = (format) => (format?.type === 'chips' ? { format: null, chips: format.options ?? [] } : { format: format ?? null, chips: null })
// Field (f0, f1…) → { def, compiled, inputs, problems, type } for this build:
// compiled is formula.js's compile(), inputs the fields it reads, problems
// shown text → message for its error cells, type its results' kind (resultType).
const formulas = new Map()
// Row data → { field: result } for every formula column: the values themselves
// (number, Date, FormulaError…), where the cells hold the text they show.
let results = new WeakMap()
// formula.js once loaded; it is fetched with the first formula column.
let formulaLib = null
let formulaLoad = null
const formulaReady = ref(false)
// markdown.js once loaded; it is fetched with the first Markdown column.
// Until then those columns show their text as it is.
let markdownLib = null
let markdownLoad = null

/** Take on a view as the view event gives it, forgetting the one before. Takes effect on the next build. */
/**
 * A lookup's or rollup's column as a formula column's def (it is worked out the same way, see compileLinked): kind,
 * the link column it reads through, the other table's column and the rollup's function.
 */
const linkedDef = (name, { type, link, field, fn = null, after = null, showDecimals = null }) => ({ name, kind: type, link, field, fn, formula: '', format: null, after, showDecimals })
/**
 * A Button column's def (types.js columnType's button): worked out per row as a formula is (compileButton), its
 * settings (label, labelFormula, action, url, app, param) in button.
 */
function buttonDef(name, entry) {
  const { type, after, ...button } = types.columnType({ ...entry, type: 'button' })
  return { name, kind: 'button', button, formula: '', format: null, after }
}
/** A Button column's entry as the view keeps it: only what its label and action use. */
const buttonEntry = ({ button: b, after }) => ({
  type: 'button',
  label: b.label,
  ...(b.labelFormula !== null ? { labelFormula: b.labelFormula } : {}),
  action: b.action,
  ...(b.action === 'app' ? { app: b.app, ...(b.param.trim() ? { param: b.param } : {}) } : { url: b.url }),
  after,
})
/** A computed column's def for its entry (a formula's, a lookup's, a rollup's or a button's), named name. */
const defOf = (name, entry) =>
  entry.type === 'formula'
    ? { name, ...formulaFormat(entry.format), formula: entry.formula, after: entry.after ?? null }
    : entry.type === 'button'
      ? buttonDef(name, entry)
      : linkedDef(name, entry)
/** A computed column's entry: a formula's, or a lookup's, rollup's or button's. */
const defEntry = (def) =>
  def.kind === 'lookup'
    ? { type: 'lookup', link: def.link, field: def.field, after: def.after }
    : def.kind === 'rollup'
      ? { type: 'rollup', link: def.link, field: def.field, fn: def.fn, after: def.after, ...(def.showDecimals === null ? {} : { showDecimals: def.showDecimals }) }
      : def.kind === 'button'
        ? buttonEntry(def)
        : { type: 'formula', formula: def.formula, format: def.chips ? { type: 'chips', options: def.chips } : def.format ?? null, after: def.after }
const isComputed = (entry) => ['formula', 'lookup', 'rollup', 'button'].includes(entry?.type)
/** Whether a computed column's def reads another table through a link (a lookup or a rollup). */
const isLinked = (def) => def.kind === 'lookup' || def.kind === 'rollup'
/** Every formula's text, for an undo to put back as it was (a Button's settings, which hold its formulas, too). */
const formulaTexts = () => formulaDefs.map((d) => [d, d.formula, d.button ? { ...d.button } : null])
function putTexts(texts) {
  for (const [d, text, button] of texts) {
    d.formula = text
    if (button) d.button = button
  }
}

function restore(view) {
  // Another file: its widths are its own, never moved over from this one's columns.
  builtHeader = null
  hidden.clear()
  kinds.clear()
  widths.clear()
  summaries.clear()
  dismissed.clear()
  for (const title of view?.dismissed ?? []) dismissed.add(title)
  for (const title of view?.hidden ?? []) hidden.add(title)
  for (const [title, fn] of view?.summaries ?? []) summaries.set(title, fn)
  formulaDefs = []
  for (const [title, entry] of view?.types ?? []) {
    if (isComputed(entry)) formulaDefs.push(defOf(title, entry))
    else kinds.set(title, entry)
  }
  for (const [title, width] of view?.widths ?? []) widths.set(title, width)
  frozenTo = view?.frozen ?? null
  sortBy = view?.sort ?? null
  groupBy = (view?.groups ?? []).slice(0, GROUP_LEVELS)
  groupsClosed = view?.groupsClosed === true
  toggled.clear()
  for (const path of view?.toggled ?? []) toggled.add(JSON.stringify(path))
}
restore(props.saved)

const fieldsInOrder = () =>
  table.getColumns().map((c) => c.getField()).filter((f) => titles.has(f))
const isFormula = (field) => formulas.has(field)
/** The file's own columns, in order: the ones toRows writes. */
const csvFields = () => fieldsInOrder().filter((f) => !isFormula(f))

/** A file column's type entry (types.js columnType), or null for Text; a formula column's as its def says. */
function entryOf(field) {
  if (!isFormula(field)) return kinds.get(titles.get(field)) ?? null
  return defEntry(formulas.get(field).def)
}
/** A column's type name: 'text', 'longtext', 'chips', 'currency'…, 'formula'. */
const typeName = (field) => (isFormula(field) ? formulas.get(field).def.kind ?? 'formula' : kinds.get(titles.get(field))?.type ?? 'text')
/** A file column's value type (types.js fieldType: Number, Currency, Date…), or null for the text types. */
const typeOf = (field) => {
  const e = isFormula(field) ? null : kinds.get(titles.get(field))
  return e && types.kindOf(e) ? e : null
}
const isMarkdown = (field) => typeName(field) === 'markdown'
// Show decimals (types.js shownText): the type a column's cells are rounded by as they show, or null. A typed
// column's own; a formula's format; a rollup's own setting over the rolled-up column's format (or plain numbers).
// Cells keep their full text: editing, the file, Download, SQL, filters and summaries go by it.
const PLAIN_NUMBER = types.fieldType({ type: 'number', thousands: '' })
function shownType(field) {
  if (!isFormula(field)) return typeOf(field)
  const f = formulas.get(field)
  if (f?.def.kind !== 'rollup') return f?.def.kind ? null : f?.def.format ?? null
  return f.def.showDecimals === null ? null : types.fieldType({ ...(f.format ?? PLAIN_NUMBER), showDecimals: f.def.showDecimals })
}
/** A cell's text as it shows: rounded to the column's Show decimals. */
const shownCell = (field, text) => types.shownText(text, shownType(field))
/** A formula column with the Chips format: its results show as chips, split at their commas. */
const isChipFormula = (field) => isFormula(field) && !formulas.get(field).def.kind && !!formulas.get(field).def.chips
/** Columns whose cells show as chips: Chips columns, and formula columns with the Chips format (see settingsOf). */
const isChips = (field) => typeName(field) === 'chips' || isChipFormula(field)
const isUrl = (field) => typeName(field) === 'url'
const isEmail = (field) => typeName(field) === 'email'
const isLong = (field) => typeName(field) === 'longtext'
const isServerPath = (field) => typeName(field) === 'serverpath'
const isAuto = (field) => typeName(field) === 'autonumber'
const isLink = (field) => typeName(field) === 'link'
const isButton = (field) => typeName(field) === 'button'
const isCheck = (field) => typeName(field) === 'checkbox'
const isRating = (field) => typeName(field) === 'rating'
/** Checkbox and Rating columns: their cells are written by a click or a key, never in an editor. */
const isMark = (field) => isCheck(field) || isRating(field)
/** A link column's other side, { field, table, other }, while the table is in its base; null where it only shows. */
const pairOf = (field) => (props.links && isLink(field) ? props.links.linksOf().find((l) => l.field === titles.get(field)) ?? null : null)
/** Whether the table is in a link pair: its first column names its rows there, so it stays first. */
const linked = () => !!props.links?.linksOf().length
const FIRST_STAYS = 'The first column names this table’s rows for its links, so it stays first'
/** Columns whose cells csvmax writes and nobody edits: formula results and Auto-numbers. */
const isFixed = (field) => isFormula(field) || isAuto(field) || (isLink(field) && !pairOf(field))
/**
 * A chips column's settings, { multi, open, options } with oneColor when on (or, until it opens, as saved before options).
 * A formula's Chips format reads as a multi-select column without new values whose cells are never marked: a result
 * that isn't one of its values is a gray chip (chipColor).
 */
const settingsOf = (field) =>
  isChipFormula(field)
    ? { type: 'chips', multi: true, open: false, options: formulas.get(field).def.chips }
    : isChips(field) ? kinds.get(titles.get(field)) : CHIP_DEFAULTS

// --- Cells ---------------------------------------------------------------

/**
 * A textarea editor. Enter saves, Shift+Enter or Alt+Enter adds a line break,
 * Escape cancels. Arrow keys move the caret rather than the selection. Single
 * line (every column but Long text and Markdown): Enter saves whatever the
 * modifiers, and line breaks the cell already has are kept. Where the
 * selection goes after Enter or Tab is editKeys'.
 */
const lineEditor = (cell, onRendered, success, cancel) => textEditor(cell, onRendered, success, cancel, false)
function textEditor(cell, onRendered, success, cancel, multiline = true) {
  const start = String(cell.getValue() ?? '')
  const input = document.createElement('textarea')
  input.className = 'cell-editor'
  input.value = start
  input.spellcheck = false
  noFill(input)
  input.name = 'cell-value'
  input.rows = 1

  const fit = () => {
    input.style.height = ''
    input.style.height = `${input.scrollHeight}px`
    cell.getRow().normalizeHeight()
  }
  let done = false
  const finish = (save) => {
    if (done) return
    done = true
    save && input.value !== start ? success(input.value) : cancel()
    // Forced, so a row the editor grew shrinks back to its content.
    setTimeout(() => cell.getRow().normalizeHeight(true))
  }

  onRendered(() => {
    input.focus({ preventScroll: true })
    input.setSelectionRange(input.value.length, input.value.length)
    fit()
  })
  input.addEventListener('input', fit)
  input.addEventListener('blur', () => finish(true))
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      // Kept from the table, or the range module would reopen the editor.
      e.stopPropagation()
      if (e.shiftKey && multiline) return
      e.preventDefault()
      if (e.altKey && multiline) {
        input.setRangeText('\n', input.selectionStart, input.selectionEnd, 'end')
        fit()
      } else finish(true)
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      finish(false)
    } else if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
      e.stopPropagation()
    }
  })
  return input
}

/**
 * The editor for a chips column: the field keeps showing its chips (with a caret) while a popup under it lists the values it can take (see chipOptions) with their counts, under a filter box that
 * has the keys. A check marks the values the cell holds; a blank first row clears it; with new values
 * allowed, an "Add option" row takes typed text no value matches exactly. Single select saves and closes on
 * the first pick, and Esc cancels. Multi-select checks and unchecks, staying open, and saves what is checked
 * when it closes: Esc there means done. Enter picks the highlighted row, Tab saves and moves on; the field
 * shows each check mark at once. Clicking outside closes it as Esc does.
 * Like pickers.js's typedField it is plain DOM: chipField is the field, with its popup on <body> under
 * anchor (the field by default); the grid's cell editor (chipEditor) and the card popup both mount it.
 * query is text already typed into the filter box, lines how many lines the field's chips have room for.
 * save(text) when the text changed, else cancel(). navigate(dRow, dCol), when given, hears where an Enter
 * pick (a row down, up with Shift) or Tab (a column right, left with Shift) moves on to, before either.
 */
function chipField(field, { value, anchor = null, bounds = null, query = '', lines = Infinity, save, cancel, navigate = null }) {
  const start = String(value ?? '')
  // A link column (in its base) picks rows of the other table: several, one per line; a value it doesn't have
  // yet ("Add “X” to Authors") is created there when the edit saves, as part of its step.
  const link = pairOf(field)
  const { multi, open } = link ? { multi: true, open: true } : settingsOf(field)
  const options = link ? props.links.ids(link.table).map((v) => [v, 0]) : chipOptions(table, field)
  const parse = (text) => (link ? linkValues(text) : chipParts(text, multi))
  const join = (list) => (link ? joinLinks(list) : multi ? joinParts(list) : list[0] ?? '')
  const chip = (v) => (link ? linkChip(v, null) : chipNode(v, chipColor(table, field, v)))
  // The cell's values. A multi-select cell's values no option has (new values not allowed) are listed to uncheck.
  let current = parse(start)
  const has = (list, v) => list.some((x) => chipKey(x) === chipKey(v))
  if (multi) for (const v of current) if (!has(options.map(([o]) => o), v)) options.push([v, 0])
  // Values the field holds that the other table doesn't have yet: made there on save.
  const known = link ? new Set(options.map(([o]) => o)) : null

  const face = document.createElement('div')
  face.className = 'chip-face'
  const shown = document.createElement('span')
  shown.className = 'chip-face-value'
  face.append(shown)
  face.insertAdjacentHTML('beforeend', icon('chevron-down', 'chip-caret'))
  // While editing, a multi-select or link field's chips each have a × that takes the value out at once.
  const untick = (v) => {
    current = current.filter((x) => chipKey(x) !== chipKey(v))
    showValue()
    render(v)
  }
  const showValue = () =>
    shown.replaceChildren(
      ...(!current.length
        ? []
        : link
          ? [linksNode(field, joinLinks(current), lines, untick, known)]
          : [chipsNode(table, field, multi ? joinParts(current) : current[0], lines, multi ? untick : null)])
    )
  showValue()

  const search = noFill(document.createElement('input'))
  search.className = 'chip-search'
  search.name = 'chip-filter'
  search.spellcheck = false
  search.placeholder = link ? `Find or add a row of ${link.table}` : open ? 'Find or add a value' : 'Find a value'
  search.value = query
  search.setAttribute('role', 'combobox')
  search.setAttribute('aria-autocomplete', 'list')
  search.setAttribute('aria-expanded', 'true')
  const list = document.createElement('div')
  list.className = 'chip-choices'
  list.setAttribute('role', 'listbox')
  list.setAttribute('aria-multiselectable', String(multi))
  let popup = null
  // { kind: 'clear' | 'option' | 'add', value, count }, in the order shown, and the highlighted one.
  let rows = []
  let active = 0
  let done = false

  function render(keep = null) {
    const q = search.value.trim().toLowerCase()
    const matches = q ? options.filter(([v]) => v.toLowerCase().includes(q)) : options
    // The blank row only without a filter: typing is looking for a value, not for none.
    rows = q ? [] : [{ kind: 'clear' }]
    for (const [v, n] of matches.slice(0, SUGGEST_LIMIT)) rows.push({ kind: 'option', value: v, count: n })
    if (q && open && !options.some(([v]) => chipKey(v) === q)) rows.push({ kind: 'add', value: search.value.trim() })
    // On keep, else on the value typed text matches exactly, else the first row.
    const target = keep ?? (q || null)
    const at = target === null ? -1 : rows.findIndex((r) => r.kind === 'option' && chipKey(r.value) === chipKey(target))
    active = at >= 0 ? at : 0
    const items = rows.map((row, i) => {
      const item = document.createElement('div')
      item.className = `chip-option ${row.kind}`
      item.setAttribute('role', 'option')
      if (row.kind === 'clear') {
        item.setAttribute('aria-label', 'Clear the cell')
        item.title = 'Clear the cell'
      } else if (row.kind === 'add') {
        const label = document.createElement('span')
        label.className = 'add-label'
        label.textContent = link ? 'Add' : 'Add option:'
        item.append(label, ...(multi && !link ? chipParts(row.value, true) : [row.value]).map(chip))
        if (link) {
          const to = document.createElement('span')
          to.className = 'add-label'
          to.textContent = `to ${link.table}`
          item.append(to)
        }
      } else {
        const picked = has(current, row.value)
        item.setAttribute('aria-selected', String(picked))
        const n = document.createElement('span')
        n.className = 'count'
        n.textContent = row.count || ''
        item.append(chip(row.value), n)
        item.insertAdjacentHTML('beforeend', picked ? icon('check', 'chip-check') : '<span class="chip-check"></span>')
      }
      item.addEventListener('mousemove', () => i !== active && highlight(i))
      item.addEventListener('click', () => pick(i))
      return item
    })
    const more = matches.length - Math.min(matches.length, SUGGEST_LIMIT)
    const note = more ? `${more} more — type to narrow` : rows.length ? '' : 'No matching values'
    if (note) {
      const div = document.createElement('div')
      div.className = 'chip-note'
      div.textContent = note
      items.push(div)
    }
    list.replaceChildren(...items)
    popup.place()
    highlight(active)
  }

  function highlight(i) {
    list.children[active]?.classList.remove('active')
    active = i
    if (!rows[active]) return
    list.children[active].classList.add('active')
    list.children[active].scrollIntoView({ block: 'nearest' })
  }

  // Picks rows[i]; nav, for a pick by key, is where the selection goes once a single select saves.
  function pick(i, nav = null) {
    const row = rows[i]
    if (!row || done) return
    if (row.kind === 'clear') {
      current = []
      return finish(true, nav)
    }
    const values = row.kind === 'add' && multi && !link ? chipParts(row.value, true) : [row.value]
    if (!multi) {
      current = values
      return finish(true, nav)
    }
    if (row.kind === 'add') {
      for (const v of values) {
        if (!has(options.map(([o]) => o), v)) options.push([v, 0])
        if (!has(current, v)) current.push(v)
      }
    } else current = has(current, row.value) ? current.filter((v) => chipKey(v) !== chipKey(row.value)) : [...current, row.value]
    showValue()
    // A pick ends that search; the list is whole again, still on the value just checked.
    search.value = ''
    render(values.at(-1))
  }

  function finish(keep, nav = null) {
    if (done) return
    done = true
    popup?.close()
    const next = join(current)
    // An untouched multi-select cell keeps its text as it was, "a,b" not "a, b".
    const same = next === join(parse(start))
    if (nav) navigate?.(nav.row, nav.col)
    if (!keep || same) return cancel()
    // Rows for new names first, so the edit links them; its step takes them out again on ⌘Z.
    const created = link ? props.links.ensure(link.table, current.filter((v) => !known.has(v))) : []
    const before = lastStep()
    save(next)
    keepCreated(created, before)
  }
  // Closing without a pick: multi-select keeps what was checked, single select had nothing to keep.
  const dismiss = () => finish(multi)

  search.addEventListener('input', () => render())
  search.addEventListener('blur', dismiss)
  // The popup keeps the focus in the box on a press (pickers.js); in the box itself, a press places the caret.
  search.addEventListener('mousedown', (e) => e.stopPropagation())
  search.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) {
      e.preventDefault()
      if (rows.length) highlight((active + step + rows.length) % rows.length)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      if (rows.length) highlight(e.key === 'Home' ? 0 : rows.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (rows.length) pick(active, { row: e.shiftKey ? -1 : 1, col: 0 })
      else dismiss()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      const nav = { row: 0, col: e.shiftKey ? -1 : 1 }
      const row = rows[active]
      // Single select takes the highlighted value (or none), as Enter would; anything else leaves it as it was.
      if (!multi && row?.kind === 'option') current = [row.value]
      else if (!multi && row?.kind === 'clear') current = []
      else if (!multi) current = chipParts(start, false)
      finish(true, nav)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      dismiss()
    }
  })

  return {
    input: face,
    /** Open the popup under the field, with the keys in its filter box. */
    focus() {
      if (done || popup) return
      popup = mountPopup('chip-options', anchor ?? face, bounds)
      popup.root.append(search, list)
      // As wide as the field: in a zoomed card popup that is more than its offsetWidth.
      popup.root.style.minWidth = `${Math.max(220, (anchor ?? face).getBoundingClientRect().width)}px`
      // Starting on the value a single select holds, so Enter keeps it rather than surprise; a multi-select
      // starts on the first value, not on the blank row that would clear it.
      render(query ? null : multi ? options[0]?.[0] ?? null : current[0] ?? null)
      search.focus({ preventScroll: true })
      search.setSelectionRange(search.value.length, search.value.length)
    },
  }
}

/** The history's last step (undone ones aside), or null. */
const lastStep = () => (table ? table.modules.history.history[table.modules.history.index] ?? null : null)
/**
 * Rows a link edit created in another table (linkhub ensure) go on the step it made (the last one, if it isn't
 * before any more): undoing it takes them out again, redoing makes them again. See HistoryModule.prototype.undo below.
 */
function keepCreated(created, before) {
  const step = lastStep()
  if (!created.length || !step || step === before) return
  step.linkRows = [...(step.linkRows ?? []), ...created]
  step.links = props.links
}

/** chipField as the grid's cell editor, under the cell; a key typed on the cell to start it is its filter. */
function chipEditor(cell, onRendered, success, cancel) {
  const start = String(cell.getValue() ?? '')
  // A one-line input would drop the line breaks (a link cell has one value per line).
  if (start.includes('\n') && !isLink(cell.getField())) return lineEditor(cell, onRendered, success, cancel)
  // Keys go back to the grid, unless the press that ended it put the focus somewhere else.
  const back = () => setTimeout(() => (document.activeElement ?? document.body) === document.body && table?.rowManager.element.focus({ preventScroll: true }))
  const editing = cell._cell
  const editor = chipField(cell.getField(), {
    value: start,
    anchor: cell.getElement(),
    bounds: table.rowManager.element,
    query: typedKey,
    lines: props.lines,
    save: (text) => (success(text), back()),
    cancel: () => (cancel(), back()),
    navigate: (dRow, dCol) => moveAfterEdit(editing, dRow, dCol),
  })
  editor.input.classList.add('cell-editor')
  onRendered(editor.focus)
  return editor.input
}

/**
 * The editor for a typed column: pickers.js's typedField, under the cell. It
 * saves typed text in the column's format and refuses text it can't read; date
 * and time columns get a calendar, a time list or both.
 */
function typedEditor(cell, onRendered, success, cancel) {
  const start = String(cell.getValue() ?? '')
  // A one-line input would drop the line breaks.
  if (start.includes('\n')) return lineEditor(cell, onRendered, success, cancel)
  const editor = typedField({
    value: start,
    type: typeOf(cell.getField()),
    anchor: cell.getElement(),
    bounds: table.rowManager.element,
    save: success,
    cancel,
  })
  editor.input.className = 'cell-editor'
  onRendered(editor.focus)
  return editor.input
}

/**
 * The editor for a Server path column: the path picker (PathPicker, a modal in App) opens over the page; the cell
 * shows its path meanwhile.
 */
function pathEditor(cell, onRendered, success, cancel) {
  const start = String(cell.getValue() ?? '')
  const span = document.createElement('span')
  span.className = 'cell-editor path-editing'
  span.textContent = pathValues(start).join(', ')
  onRendered(() => pickPath(start, pathOptions(cell.getField())).then((text) => (text === null || text === start ? cancel() : success(text))))
  return span
}

/**
 * A Server path column's picker settings (server.js pickPath): its Files to pick, Allow multiple, Store public
 * URLs, Upload folder and Open uploader first, and the folder its paths are in most, where Upload… starts for an
 * empty cell without an Upload folder.
 */
function pathOptions(field) {
  const { pick = 'all', multi = false, public: makePublic = false, uploadFolder = '', uploadFirst = false } = kinds.get(titles.get(field)) ?? {}
  const counts = new Map()
  for (const row of table.rowManager.rows)
    for (const v of pathValues(row.data[field])) {
      if (isUrlValue(v)) continue
      const dir = pick === 'folders' ? v : v.split('/').slice(0, -1).join('/')
      if (dir) counts.set(dir, (counts.get(dir) ?? 0) + 1)
    }
  const folder = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  return { pick, multi, makePublic, folder, uploadFolder, uploadFirst }
}

/**
 * Each distinct non-empty value in a column with how often it occurs, in natural
 * order. With multi, the parts of comma-separated lists count as values.
 */
function columnValues(t, field, multi = false) {
  const counts = new Map()
  for (const row of t.getData()) {
    for (const v of chipParts(String(row[field] ?? ''), multi)) counts.set(v, (counts.get(v) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => collator.compare(a[0], b[0]))
}

/**
 * What a chip editor offers, as [value, count]: the column's options in their order, then (until they join it)
 * values cells hold that aren't options yet.
 */
function chipOptions(t, field) {
  const counts = new Map()
  for (const [v, n] of columnValues(t, field, settingsOf(field).multi)) counts.set(chipKey(v), (counts.get(chipKey(v)) ?? 0) + n)
  return shownOptions(t, field).options.map((o) => [o.name, counts.get(chipKey(o.name)) ?? 0])
}

/** Each distinct value cells hold in a column, in file order (a multi-select one's parts in their order). */
function cellValues(t, field, multi) {
  const out = []
  for (const row of t.rowManager.rows) out.push(...chipParts(String(row.data[field] ?? ''), multi))
  return out
}

/** A chips column's saved options; for one saved before it had any, as legacyOptions works them out from its cells. */
function savedOptions(t, field) {
  const s = settingsOf(field)
  return s.options ?? legacyOptions(s, columnValues(t, field, s.multi))
}

/**
 * A chips column's options as they show now, { options, colors (chipKey → color name) }: its saved options (worked out
 * from its old settings for a column saved before it had any, legacyOptions); with new values allowed, then the values
 * cells hold that aren't options yet, in file order, each with the color it gets when it joins them (syncOptions).
 */
function shownOptions(t, field) {
  let shown = chipColorCache.get(field)
  if (shown) return shown
  const s = settingsOf(field)
  const saved = savedOptions(t, field)
  const options = s.open ? withValues(saved, cellValues(t, field, s.multi)) : saved
  const colors = new Map(options.map((o) => [chipKey(o.name), o.color]))
  // Without new values, values that aren't options don't join them: they keep the color they always had. A
  // formula's are gray (chipColor).
  if (!s.open && !isChipFormula(field)) {
    const off = columnValues(t, field, s.multi).map(([v]) => v).filter((v) => !colors.has(chipKey(v)))
    for (const [v, c] of offListColors(options, off)) colors.set(chipKey(v), c)
  }
  shown = { options, colors }
  chipColorCache.set(field, shown)
  return shown
}

/**
 * The color a value gets in a column, as { hue, sat }: its option's, or, for one that isn't an option yet, the one it
 * would get as one. With One color on, every value the same. Every chip in csvmax (cells, cards, popups, the editor's
 * list, Copy as SVG) is painted by this.
 */
function chipColor(t, field, value) {
  if (settingsOf(field).oneColor) return ONE_COLOR
  const shown = shownOptions(t, field)
  const own = shown.colors.get(chipKey(value))
  // A formula's result that isn't one of its Chips values is the no-color chip.
  if (isChipFormula(field)) return own ? colorOf(own) : COLORS.gray
  return colorOf(own ?? wordColor(value) ?? nextColor(shown.options))
}

/** A value as a colored chip; with remove, a × that calls remove(value). Built as text: CSV is untrusted. */
function chipNode(value, color, remove = null) {
  const chip = document.createElement('span')
  chip.className = 'chip'
  chip.style.setProperty('--hue', color.hue)
  chip.style.setProperty('--sat', color.sat)
  chip.textContent = value
  if (remove) chip.append(chipX(value, remove))
  return chip
}

/**
 * A chip's ×, which takes its value out (remove(value)): only in the card popup and while a cell is being edited.
 * The press keeps the focus where it is (an editor's filter box), and the click goes no further (no editor opens).
 */
function chipX(value, remove) {
  const x = document.createElement('button')
  x.type = 'button'
  x.className = 'chip-x'
  x.title = `Remove ${value}`
  x.setAttribute('aria-label', `Remove ${value}`)
  x.innerHTML = icon('x')
  x.addEventListener('mousedown', (e) => (e.preventDefault(), e.stopPropagation()))
  x.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    remove(value)
  })
  return x
}

/**
 * A chips column's cell: one chip, or in a multi-select column one per part, in a row (wrapping in taller rows).
 * remove gives a multi-select column's chips a × (see chipX).
 */
function chipsNode(t, field, value, lines = props.lines, remove = null) {
  if (!settingsOf(field).multi) return chipNode(value, chipColor(t, field, value))
  const list = document.createElement('span')
  // Taller rows wrap the chips onto as many lines as they show.
  list.className = lines > 1 ? 'chip-list wrap' : 'chip-list'
  list.append(...chipParts(value, true).map((part) => chipNode(part, chipColor(t, field, part), remove)))
  return list
}

/**
 * A link column's cell: a chip per linked row (a value per line), squarer than a chips column's and all one quiet
 * color. In its base, a chip naming no row of the other table is an orphan, struck through; a click on a chip
 * opens its row (open-link). remove gives each a × (see chipX). Built as text: CSV is untrusted.
 */
function linksNode(field, value, lines = props.lines, remove = null, known = null) {
  const link = pairOf(field)
  const list = document.createElement('span')
  list.className = lines > 1 ? 'chip-list link-list wrap' : 'chip-list link-list'
  // While editing (known: the other table's rows as the picker opened), a value typed in is no orphan: it is made there on save.
  list.append(...linkValues(value).map((v) => linkChip(v, known && !known.has(v) ? null : link, remove)))
  return list
}
function linkChip(value, link, remove = null) {
  const chip = document.createElement('span')
  chip.className = 'chip link-chip'
  chip.textContent = value
  if (link && props.links.ready(link.table)) {
    if (props.links.exists(link.table, value)) {
      chip.dataset.link = value
      chip.title = `${value} in ${link.table}: click to open`
    } else {
      chip.classList.add('orphan')
      chip.title = `Not in ${link.table}: no row is called “${value}”`
    }
  }
  if (remove) chip.append(chipX(value, remove))
  return chip
}
/** A click on a link chip (in a cell, or a popup's field with onTop): its row opens in a popup. */
function openLinkChip(e, field, onTop) {
  // Tabulator's Enter-to-edit calls cellClick without an event.
  const chip = e?.target?.closest?.('.link-chip[data-link]')
  const link = chip && pairOf(field)
  // Not a chip in a cell being edited (the picker's field): its × and clicks are the editor's.
  if (!link || (!onTop && (table?.modules.edit?.currentCell || chip.closest('.chip-face')))) return false
  e.stopPropagation()
  emit('open-link', link.table, chip.dataset.link, onTop)
  return true
}

/** Draw a column's cells again, after its chips or settings changed. */
function relayout(field) {
  // Not its summary cell, which has a formatter of its own.
  for (const cell of table.getColumn(field)._column.cells) if (cell.loaded && cell.row.type === 'row') cell.layoutElement()
}

/** Redraw the chips columns' cells after their colors were worked out again. */
function recolorChips() {
  chipColorCache.clear()
  for (const field of fieldsInOrder().filter(isChips)) relayout(field)
}

// --- Invalid cells -------------------------------------------------------
//
// One way to flag a cell whose value is wrong for its column, for every check
// that needs it. cellProblem(field, value) says what is wrong, in a sentence,
// or '' if nothing is. The column formatter puts .cell-invalid on such a cell
// (light red, table.css), the tooltip leads with the message, and Copy as SVG
// shades it too. A new check is one more line in cellProblem.

const notAnOption = (parts) => `Not an option: ${parts.join(', ')}`
const NOT_A_LINK = 'Not a link: expected a web address or an email'
const NOT_AN_EMAIL = 'Not an email address'

function cellProblem(field, value) {
  // A formula column's error cells show the error's code (#DIV/0!); its problems say what each means.
  if (isFormula(field)) return formulas.get(field).problems?.get(value) ?? ''
  // A typed column's text has to be in its format: "Expected date DD.MM.YYYY".
  const type = typeOf(field)
  if (type) return types.problem(value, type) || (isAuto(field) ? repeatProblem(field, value) : '')
  // A URL column's text has to be a web address or an email, an Email column's an email address.
  if (value && isUrl(field)) return linkOf(value) ? '' : NOT_A_LINK
  if (value && isEmail(field)) return isEmailText(value) ? '' : NOT_AN_EMAIL
  if (!value || !isChips(field)) return ''
  const s = settingsOf(field)
  if (s.open) return ''
  // As the editor matches typed text: ignoring case and surrounding spaces.
  const known = new Set((s.options ?? s.dictionary).map((o) => chipKey(o.name ?? o)))
  const bad = chipParts(value, s.multi).filter((part) => !known.has(chipKey(part)))
  return bad.length ? notAnOption(bad) : ''
}

/**
 * Wrapped text: the cell shows up to props.lines of it. Built as text: CSV is untrusted. A Text column's
 * line breaks show as spaces (flow); a Long text column's break the line.
 */
function linesNode(value, flow = false) {
  const div = document.createElement('div')
  div.className = flow ? 'cell-lines flow' : 'cell-lines'
  // A space keeps an empty cell one line tall, as the plain formatter does.
  div.textContent = value || '\u00a0'
  return div
}

/** A Markdown cell, rendered (markdown.js builds it as nodes, never as HTML). Up to props.lines lines show. */
function markdownNode(value, lines = props.lines) {
  const div = document.createElement('div')
  div.className = lines === 1 ? 'cell-md md one-line' : 'cell-md md'
  if (value) div.append(markdownLib.render(value, lines === 1))
  else div.textContent = '\u00a0'
  return div
}

const CHECK_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.5"/></svg>'
// Lucide's star.
const STAR_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/></svg>'

/** A Checkbox or Rating cell as text, for Copy as Markdown: ✓ or nothing, ★★★☆☆; text the column can't read as it is. */
function markText(field, text) {
  const mark = markOf(field, text)
  if (!mark) return text
  return 'check' in mark ? (mark.check ? '✓' : '') : '★'.repeat(mark.stars) + '☆'.repeat(mark.max - mark.stars)
}

/** A Checkbox cell's box, ticked when on. */
function checkNode(on) {
  const box = document.createElement('span')
  box.className = on ? 'cell-check on' : 'cell-check'
  box.setAttribute('role', 'img')
  box.setAttribute('aria-label', on ? 'Checked' : 'Unchecked')
  box.innerHTML = CHECK_SVG
  return box
}

/** A Rating cell's stars: max of them, the first n filled, each with its number (data-star) for clicks. */
function starsNode(n, max) {
  const list = document.createElement('span')
  list.className = 'cell-stars'
  list.setAttribute('role', 'img')
  list.setAttribute('aria-label', `${n} of ${max} stars`)
  for (let i = 1; i <= max; i++) {
    const star = document.createElement('span')
    star.className = i <= n ? 'star on' : 'star'
    star.dataset.star = i
    star.innerHTML = STAR_SVG
    list.append(star)
  }
  return list
}

/**
 * What a Checkbox or Rating cell shows: { check } whether it is ticked, or { stars, max }; null for text the column
 * can't read (shown as it is, and marked) and for other columns.
 */
function markOf(field, text) {
  if (!isMark(field)) return null
  const type = typeOf(field)
  if (!type) return null
  if (isCheck(field)) {
    const on = types.isChecked(text, type)
    return on === null ? null : { check: on }
  }
  const n = String(text ?? '').trim() ? types.read(text, type) : 0
  return n === null ? null : { stars: n, max: type.max }
}

/**
 * A cell's value as chips, rendered Markdown or a link, the way its column shows it, for the grid and for
 * gallery cards; null for text shown as it is. lines is how many lines it has room for (Infinity on a card).
 */
function valueNode(t, field, value, lines) {
  const mark = markOf(field, value)
  if (mark) return 'check' in mark ? checkNode(mark.check) : starsNode(mark.stars, mark.max)
  if (value && isLink(field)) return linksNode(field, value, lines)
  // A formula's error (#DIV/0!) shows as the error it is, not as a chip.
  if (value && isChips(field) && !(isFormula(field) && cellProblem(field, value))) return chipsNode(t, field, value, lines)
  if (markdownLib && isMarkdown(field)) return markdownNode(value, lines)
  if (value && isUrl(field) && linkOf(value)) return linkNode(value)
  if (value && isEmail(field) && isEmailText(value)) return linkNode(value, `mailto:${value.trim()}`)
  if (value.trim() && isServerPath(field)) return pathNode(value, kinds.get(titles.get(field)).pick)
  return null
}

/**
 * A Server path cell: a chip with the file's (or folder's) icon and name, the whole path (or public URL) as its
 * title; with several (one per line), a paperclip and "3 files" with all of them as its title. Never the file itself: images
 * and documents only load in the card popup. Built as text: CSV is untrusted. null for a cell of blank lines.
 */
function pathNode(value, pick) {
  const values = pathValues(value)
  if (!values.length) return null
  const chip = document.createElement('span')
  chip.className = 'path-chip'
  chip.title = values.join('\n')
  const name = document.createElement('span')
  name.className = 'path-name'
  if (values.length > 1) {
    chip.classList.add('path-many')
    chip.innerHTML = icon('paperclip', 'path-icon')
    name.textContent = `${values.length} ${pick === 'folders' ? 'folders' : 'files'}`
  } else {
    const [v] = values
    const kind = pick === 'folders' ? 'folder' : isImageKey(v) ? 'file-image' : isMarkdownKey(v) ? 'file-text' : 'file'
    chip.innerHTML = icon(kind, 'path-icon')
    name.textContent = baseName(v) || v
  }
  chip.append(name)
  return chip
}

// An arrow out of a box: open in a new tab. Static markup, no cell text in it.
const OPEN_ICON =
  '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>'

/** A URL or Email column's cell: its text as a link, then an open icon; both open the link (see openLink). Built as text: CSV is untrusted. */
function linkNode(value, href = linkOf(value)) {
  const label = href.startsWith('mailto:') ? 'Send email' : 'Open link'
  const link = (className) => {
    const a = document.createElement('a')
    a.className = className
    a.href = href
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    return a
  }
  const text = link('link-text')
  text.textContent = value
  const open = link('link-open')
  open.title = `${label}: ${href}`
  open.setAttribute('aria-label', label)
  open.innerHTML = OPEN_ICON
  const span = document.createElement('span')
  span.className = 'cell-link'
  span.append(text, open)
  return span
}

// A click on a link opens it a moment later, so a double-click (or Enter) can edit the cell instead.
let linkTimer
function openLink(e) {
  // Tabulator calls cellClick again, with no event, when an edit starts from the keyboard.
  const a = e?.target?.closest?.('.cell-link a')
  if (!a) return
  // A modified click opens it the browser's way (new tab, window), right away.
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  clearTimeout(linkTimer)
  const href = a.href
  linkTimer = setTimeout(() => window.open(href, '_blank', 'noopener,noreferrer'), 300)
}
const cancelLink = () => clearTimeout(linkTimer)

// The Markdown preview open (its tooltip and cell), and how to take its reader down.
let richTip = null
let unmountTip = null

// Tabulator hides a tooltip and shows it again at each move over its cell. A Markdown preview stays put
// instead, so the pointer can go on into it and scroll it; another cell still moves it on.
const moveCheck = TooltipModule.prototype.mousemoveCheck
TooltipModule.prototype.mousemoveCheck = function (action, e, component) {
  if (richTip && this.popupInstance?.element === richTip.el && component === richTip.cell) return
  return moveCheck.call(this, action, e, component)
}

/**
 * What is wrong with the cell (see cellProblem), and the whole value if it is cut off; a Markdown cell's
 * whole document (ComarkReader) if it is cut off or shows a chip for a table, diagram, image… Until the
 * reader is fetched (the first such hover fetches it) the preview is the cell's own rendering. Built as
 * text: CSV is untrusted.
 */
function overflowTip(e, cell) {
  // Summary cells say what they are in their title.
  if (cell._getSelf().row.type !== 'row') return ''
  if (isServerPath(cell.getField()) && String(cell.getValue() ?? '').trim()) return pathTip(cell)
  const el = cell.getElement().querySelector('.chip-list, .chip, .cell-lines, .cell-md, .link-text') ?? cell.getElement()
  const value = String(cell.getValue() ?? '')
  const problem = cellProblem(cell.getField(), value)
  const md = el.classList.contains('cell-md')
  // On one line, line breaks show as spaces, so the cell never shows all of a value that has them.
  const cut =
    el.scrollWidth > el.clientWidth ||
    el.scrollHeight > el.clientHeight ||
    (props.lines === 1 && value.includes('\n')) ||
    (md && !!el.querySelector('.md-chip'))
  if (!cut && !problem) return ''
  const tip = document.createElement('div')
  if (problem) {
    const line = document.createElement('div')
    line.className = 'tip-problem'
    line.textContent = problem
    tip.append(line)
  }
  if (cut && md) {
    const text = value.length > RICH_TIP_LIMIT ? `${value.slice(0, RICH_TIP_LIMIT)}…` : value
    // The cell's rendering, all of it, until the reader has the document.
    const full = document.createElement('div')
    full.className = 'md md-tip'
    full.append(markdownLib.render(text))
    richPreview(tip, cell, full, text)
  } else if (cut) tip.append(value.length > TIP_LIMIT ? `${value.slice(0, TIP_LIMIT)}…` : value)
  return tip
}

/**
 * A rich preview in tip: fallback (a node) until source (text, or a promise of it) is drawn by the reader, which
 * is fetched first if need be. It stays put while the pointer is over its cell, so it can be scrolled. A source
 * that fails puts its error's message in fallback.
 */
function richPreview(tip, cell, fallback, source) {
  unmountTip?.()
  unmountTip = null
  const host = document.createElement('div')
  host.className = 'md-tip-reader'
  tip.classList.add('md-tip-rich')
  tip.append(host)
  richTip = { el: tip, cell: cell._getSelf() }
  // Placed for its first contents; once the document is drawn, kept inside the window.
  const fit = new ResizeObserver(() => {
    const r = tip.getBoundingClientRect()
    const over = Math.min(r.bottom + 8 - window.innerHeight, r.top - 8)
    if (over > 0 && tip.style.top) tip.style.top = `${parseFloat(tip.style.top) - over}px`
  })
  fit.observe(tip)
  const mount = (text) => {
    const unmount = mountReader(host, text, fallback)
    unmountTip = () => (fit.disconnect(), unmount())
  }
  unmountTip = () => fit.disconnect()
  const current = () => richTip?.el === tip
  if (Reader && typeof source === 'string') return mount(source)
  host.append(fallback)
  Promise.all([source, loadReader()]).then(
    ([text]) => current() && tip.isConnected && mount(text),
    (e) => current() && (fallback.textContent = e.message)
  )
}

/**
 * A Server path cell's tooltip: its path, and for a Markdown file (a path ending in .md) the file itself,
 * downloaded now and drawn by the reader. Nothing else is downloaded. Built as text: CSV is untrusted.
 */
function pathTip(cell) {
  const values = pathValues(cell.getValue())
  const tip = document.createElement('div')
  for (const v of values) {
    const line = document.createElement('div')
    line.className = 'tip-path'
    line.textContent = v
    tip.append(line)
  }
  // One Markdown file: shown. A public URL is read without the token.
  const [key] = values
  if (values.length !== 1 || !isMarkdownKey(key)) return tip
  const note = document.createElement('div')
  note.className = 'tip-note'
  if (!connection.value && !isUrlValue(key)) {
    note.textContent = 'Connect a folder or server to see the file.'
    tip.append(note)
    return tip
  }
  note.textContent = 'Loading…'
  const text = readValue(key).then(
    (t) => (t.length > RICH_TIP_LIMIT ? `${t.slice(0, RICH_TIP_LIMIT)}…` : t || ' '),
    (e) => {
      throw new Error(e.status === 404 ? 'Missing: this file isn’t on the server.' : `Couldn’t read it: ${e.message}.`)
    }
  )
  richPreview(tip, cell, note, text)
  return tip
}

// The key typeToEdit starts an edit with, while the editor is made.
let typedKey = ''

/** Start editing the selected cell with the key that was typed, like a spreadsheet. */
function typeToEdit(e) {
  // Shift+Space opens the active cell's row in the card popup instead.
  if (e.key === ' ' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input, textarea')) {
    const cell = table?.modules.edit?.currentCell ? null : table?.modules.selectRange?.getActiveCell()
    if (cell) {
      e.preventDefault()
      emit('open', cell.row)
    }
    return
  }
  if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
  if (!table || e.target.closest('input, textarea')) return
  if (table.modules.edit?.currentCell) return
  const cell = table.modules.selectRange?.getActiveCell()
  if (!cell || !titles.has(cell.column.getField()) || isFixed(cell.column.getField()) || isMark(cell.column.getField())) return
  e.preventDefault()
  // A chips cell's editor takes the key into its filter box (chipEditor).
  typedKey = e.key
  cell.getComponent().edit()
  typedKey = ''
  const input = cell.getElement().querySelector('input.cell-editor, textarea.cell-editor')
  if (input) {
    input.value = e.key
    input.dispatchEvent(new Event('input'))
  }
}

// --- Selection -----------------------------------------------------------

/**
 * Select nothing. Tabulator always keeps an active range; an unbounded one is
 * its own "nothing selected" state (it makes one when the last range is removed).
 */
function deselect() {
  const ranges = table?.modules.selectRange
  if (!ready || !ranges?.getActiveCell()) return
  selectNothing(ranges)
  // Keys go back to the page rather than to a grid with nothing to act on.
  if (host.value.contains(document.activeElement)) document.activeElement.blur()
}
/** deselect's ranges part, without its checks and the blur. */
function selectNothing(ranges) {
  ranges.clearRanges()
  // Bounds are settled on a timer; until then the range would cover the first cell. With a row
  // header Tabulator starts it in the first column, which kept that column's header highlighted.
  const none = ranges.addRange()
  none.start.col = none.end.col = undefined
  none._updateMinMax()
  ranges.selecting = 'cell'
  ranges.layoutElement(true)
  // The active-cell outline is only moved, never hidden, while there is no active cell.
  ranges.overlay.style.visibility = 'hidden'
}

/**
 * Rows are virtual: one scrolled off keeps its element, classes and all, and is put back as it was.
 * Tabulator redraws the selection's classes only on the rows on screen, and check marks are drawn on the rows
 * they change, so a row coming back could still show an old selection's yellow (and its number's
 * highlight) or a tint it lost. Each row is brought up to date as it comes back into view.
 */
function watchRowsShown() {
  const renderer = table.rowManager.renderer
  const styleRow = renderer.styleRow
  renderer.styleRow = function (row, index) {
    styleRow.call(this, row, index)
    if (row.type !== 'row' || !row.initialized) return
    const ranges = table.modules.selectRange
    if (ranges) {
      ranges.layoutRow(row)
      for (const cell of row.cells) ranges.renderCell(cell)
    }
    const el = row.getElement()
    el.classList.toggle('row-checked', checked.has(row))
    const box = el.querySelector('.row-check')
    if (box) paintBox(box, checked.has(row))
  }
}

/** A press outside the grid's rows and headers — and its menus and editors — clears the selection. */
function clickAway(e) {
  // Not a press in an editor's popup on <body>: the editor is still open, and its pick comes with the click.
  if (!table || e.target.closest?.('.tabulator-popup-container, .picker, .chip-options')) return
  if (host.value.contains(e.target)) {
    if (e.target.closest('.tabulator-row, .tabulator-header')) return
    // The empty space under the rows counts as outside; its scrollbars don't.
    if (e.offsetX >= e.target.clientWidth || e.offsetY >= e.target.clientHeight) return
  }
  // A cell being edited saves on blur, which comes after this; deselect once it has.
  if (table.modules.edit?.currentCell) setTimeout(deselect)
  else deselect()
}

/**
 * With nothing selected, an arrow key selects the first cell instead of moving from nowhere: one pressed in the
 * grid, or with nothing focused (as when the table has just loaded) while the grid is on screen and uncovered.
 */
function reselect(e) {
  const ranges = table?.modules.selectRange
  if (!e.key.startsWith('Arrow') || !ready || !ranges || ranges.getActiveCell()) return
  if (e.target === document.body) {
    const r = table.rowManager.element.getBoundingClientRect()
    if (!host.value.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) return
  } else if (!host.value.contains(e.target)) return
  e.preventDefault()
  e.stopPropagation()
  ranges.resetRanges()
  ranges.layoutElement(true)
}

/** Esc closes an open cell, row, header or summary menu (Tabulator's own Esc check never matches) and gives the keys back to the grid. */
function closeMenuKey(e) {
  const menu = table?.modules.menu
  if (e.key !== 'Escape' || !menu?.rootPopup) return
  e.preventDefault()
  e.stopPropagation()
  menu.rootPopup.hide()
  table.rowManager.element.focus({ preventScroll: true })
}

// --- Columns -------------------------------------------------------------

/**
 * A header's title: its type's icon, small and muted, the name, and on a formula column with error
 * cells a red count of them. Built as text: names are untrusted.
 */
function titleNode(field) {
  const span = document.createElement('span')
  span.className = 'title-text'
  const type = typeName(field)
  span.insertAdjacentHTML('afterbegin', icon(`type-${type}`, 'type-icon'))
  span.firstChild.title = types.describe(type === 'text' ? null : entryOf(field))
  span.append(titles.get(field))
  const errors = isFormula(field) ? formulas.get(field).errors ?? 0 : 0
  if (errors) {
    const badge = document.createElement('span')
    badge.className = 'error-badge'
    badge.title = `${errors.toLocaleString()} ${errors === 1 ? 'cell is an error' : 'cells are errors'}`
    badge.textContent = errors > 999 ? '999+' : String(errors)
    span.append(badge)
  }
  return span
}

/** Draw a header's title again: its name, type or error count changed. */
function retitleHeader(field) {
  table?.getColumn(field)?.getElement().querySelector('.title-text')?.replaceWith(titleNode(field))
}

function column(field) {
  return {
    field,
    title: titles.get(field),
    minWidth: Math.round(MIN_WIDTH * props.scale),
    maxInitialWidth: Math.round(MAX_WIDTH * props.scale),
    visible: !hidden.has(titles.get(field)),
    titleFormatter: (cell) => titleNode(cell.getColumn().getField()),
    headerContextMenu: headerMenu,
    // Rows are as tall as their wrapped text, so a resize re-measures them.
    variableHeight: true,
    // Both look the mode up on each call, so toggling it needs no new definition.
    formatter(cell, params, onRendered) {
      // A Button column's cells are its buttons.
      if (isButton(field)) return buttonNode(field, cell.getRow()._getSelf())
      const value = String(cell.getValue() ?? '')
      cell.getElement().classList.toggle('cell-invalid', !!cellProblem(field, value))
      cell.getElement().classList.toggle('cell-centered', isCheck(field) && !!markOf(field, value))
      const text = shownCell(field, value)
      // Not the outer table: the first cells are drawn before it is assigned.
      const node = valueNode(cell.getTable(), field, text, props.lines)
      // The grid's tooltip shows the path (or the Markdown file) instead.
      if (node?.classList.contains('path-chip')) node.removeAttribute('title')
      if (node) return node
      // Long text wraps at its line breaks; Text, Email and the rest flow onto one line.
      if (props.lines > 1) return linesNode(text, !isLong(field) && !isMarkdown(field))
      if (text !== value) return this.emptyToSpace(this.sanitizeHTML(text))
      return FormatModule.formatters.plaintext.call(this, cell, params, onRendered)
    },
    editor: (cell, onRendered, success, cancel) => {
      // Double-click or Enter on a link edits its text rather than open it.
      cancelLink()
      const type = typeName(field)
      const editor = typeOf(field)
        ? typedEditor
        : type === 'chips' || type === 'link'
          ? chipEditor
          : type === 'serverpath'
            ? pathEditor
            : type === 'longtext' || type === 'markdown'
              ? textEditor
              : lineEditor
      return editor(cell, onRendered, success, cancel)
    },
    // Auto-numbers are written by csvmax only (see Auto-number); a link column only in its base.
    editable: () => {
      if (isLink(field) && !pairOf(field)) emit('note', `${titles.get(field)} links to rows of ${kinds.get(titles.get(field)).table}: open the base to edit it`)
      return !isFixed(field) && !isMark(field)
    },
    cellClick: (e, cell) =>
      isUrl(field) || isEmail(field) ? openLink(e) : isLink(field) ? openLinkChip(e, field, false) : isMark(field) && markClick(e, cell._getSelf()),
    cellDblClick: cancelLink,
    // Text columns: Tabulator's, guessed from the cells. See typeChanged.
    sorter: typeOf(field) ? typedSorter : undefined,
    // Only columns with a summary have a calc; see setCalc.
    bottomCalc: summaries.has(titles.get(field)) ? summaryCalc(field) : undefined,
    bottomCalcFormatter: (cell) => summaryNode(field, cell.getValue()),
  }
}

/** A typed column by its values (types.js compare): dates by time, amounts as numbers, unreadable cells last. */
function typedSorter(a, b, aRow, bRow, col, dir) {
  const type = typeOf(col.getField())
  return type ? types.compare(a, b, type, dir) : collator.compare(a ?? '', b ?? '')
}

/** A formula column: shown and sorted by its results, never edited by hand. */
function formulaColumn(field) {
  return { ...column(field), editor: false, sorter: formulaSorter }
}

/** Numbers as numbers, dates by time, text in natural order, errors and blanks last; see formula.js compare. */
function formulaSorter(a, b, aRow, bRow, col, dir) {
  const field = col.getField()
  // A Button column by its targets (its cells' text), a formula shown as chips by its chips' text (", UI" as "UI",
  // ", " as blank); blanks last.
  if (isChipFormula(field)) [a, b] = [a, b].map((t) => joinParts(chipParts(String(t ?? ''), true)))
  if (isButton(field) || isChipFormula(field)) return !a !== !b ? (!a ? 1 : -1) * (dir === 'asc' ? 1 : -1) : collator.compare(a ?? '', b ?? '')
  const value = (row) => results.get(row._getSelf().data)?.[field] ?? null
  return formulaLib ? formulaLib.compare(value(aRow), value(bRow), dir) : collator.compare(a ?? '', b ?? '')
}

function addTitle(text) {
  const field = `c${nextField++}`
  titles.set(field, text)
  return field
}

/**
 * Without a header row the names are positional, so keep them A, B, C… after
 * an insert, delete or move. deleted are the names of columns just deleted.
 */
function relabel(deleted = []) {
  if (props.doc.header) return
  // Settings follow the column, not the letter it used to have.
  const kept = csvFields().map((field) => {
    const title = titles.get(field)
    return {
      field,
      title,
      hidden: hidden.has(title),
      dismissed: dismissed.has(title),
      kind: kinds.get(title),
      width: widths.get(title),
      summary: summaries.get(title),
    }
  })
  const frozenField = fieldsInOrder().find((f) => titles.get(f) === frozenTo)
  // Formula columns keep theirs.
  for (const title of [...kept.map((k) => k.title), ...deleted]) {
    hidden.delete(title)
    dismissed.delete(title)
    kinds.delete(title)
    widths.delete(title)
    summaries.delete(title)
  }
  if (!isFormula(frozenField)) frozenTo = null
  // And formulas follow the columns they refer to; one to a deleted column says so.
  const renames = new Map(deleted.map((title) => [title, '#REF!']))
  kept.forEach((k, i) => {
    const title = letters(i)
    if (k.title !== title) renames.set(k.title, title)
    titles.set(k.field, title)
    if (k.hidden) hidden.add(title)
    if (k.dismissed) dismissed.add(title)
    if (k.kind) kinds.set(title, k.kind)
    retitleHeader(k.field)
    if (k.width) widths.set(title, k.width)
    if (k.summary) summaries.set(title, k.summary)
    if (k.field === frozenField) frozenTo = title
  })
  renameFormulaRefs(renames, [...kept.map((k) => k.title), ...deleted])
}

/** A renamed column keeps its settings. */
function retitle(from, to) {
  if (frozenTo === from) frozenTo = to
  if (sortBy?.title === from) sortBy = { ...sortBy, title: to }
  groupBy = groupBy.map((g) => (g.title === from ? { ...g, title: to } : g))
  if (hidden.delete(from)) hidden.add(to)
  if (dismissed.delete(from)) dismissed.add(to)
  // In place, so the view keeps its order.
  for (const map of [kinds, widths, summaries]) {
    if (!map.has(from)) continue
    const entries = [...map].map(([k, v]) => [k === from ? to : k, v])
    map.clear()
    for (const [k, v] of entries) map.set(k, v)
  }
}

/**
 * Header row was toggled: the file's columns, called from, are now called to, position by position.
 * Their field types, hidden, sized and summarized columns, dismissed suggestions, the freeze, the sort,
 * formulas' references and the column each formula follows go to the new names in one pass, so names
 * that trade places (B becomes A) don't collide. Of columns that end up with the same name, the first
 * keeps its settings. Returns the names that changed, old → new.
 */
function renameByPosition(from, to) {
  const renames = new Map()
  // Old name → new name for the column that keeps its settings under it.
  const keeps = new Map()
  const taken = new Set()
  from.forEach((a, i) => {
    const b = to[i]
    if (b === undefined) return
    if (!renames.has(a)) renames.set(a, b)
    if (taken.has(b) || keeps.has(a)) return
    taken.add(b)
    keeps.set(a, b)
  })
  const old = new Set(from)
  // Rebuilt in place and in order, so the view keeps its order.
  const move = (entries) => entries.flatMap(([k, v]) => (!old.has(k) ? [[k, v]] : keeps.has(k) ? [[keeps.get(k), v]] : []))
  for (const set of [hidden, dismissed]) {
    const entries = move([...set].map((k) => [k]))
    set.clear()
    for (const [k] of entries) set.add(k)
  }
  for (const map of [kinds, widths, summaries]) {
    const entries = move([...map])
    map.clear()
    for (const [k, v] of entries) map.set(k, v)
  }
  const rename = (name) => (renames.has(name) ? renames.get(name) : name)
  if (frozenTo !== null) frozenTo = rename(frozenTo)
  if (sortBy) sortBy = { ...sortBy, title: rename(sortBy.title) }
  groupBy = groupBy.map((g) => ({ ...g, title: rename(g.title) }))
  for (const def of formulaDefs) if (def.after !== null) def.after = rename(def.after)
  const changed = new Map([...renames].filter(([a, b]) => a !== b))
  if (formulaDefs.length && changed.size) {
    const refs = () => renameFormulaRefs(changed, from)
    if (formulaLib) refs()
    // Before refreshFormulas compiles them: it waits for the same load.
    else loadFormulaLib().then(refs)
  }
  return changed
}

/** Rename a file column (from the Field settings dialog): formulas that use it follow, and its settings. */
function renameColumn(field, name) {
  const col = table.getColumn(field)
  if (!col || name === titles.get(field)) return
  const names = csvFields().map((f) => titles.get(f))
  const was = titles.get(field)
  renameFormulaRefs(new Map([[was, name]]), names)
  // Lookups and rollups here name their link column; the base's links and other tables' lookups follow too.
  for (const def of formulaDefs) if (def.kind && def.link === was) def.link = name
  props.links?.renamed(was, name)
  retitle(was, name)
  titles.set(field, name)
  retitleHeader(field)
  if (groupedBy(field)) {
    grouping = grouping.map((g) => (g.field === field ? { ...g, title: name } : g))
    applyGrouping()
  }
  // A column the user sized keeps its width.
  if (!col._column.widthFixed) refit(col)
  table.columnManager.rerenderColumns(true)
  emitColumns()
  emitView()
  emit('change')
  refreshFormulas()
}

/** Insert column left or right: an empty Text column next to this one, one step ⌘Z undoes (see columnAdd). */
async function insertColumn(col, before) {
  if (before && linked() && col.getField() === csvFields()[0]) return emit('note', FIRST_STAYS)
  const field = addTitle('')
  const at = col.getField()
  await addAt(field, null, at, before)
  table.modules.history.action('columnAdd', table.getColumn(field)._column, { field })
  // Named in the Field settings dialog; a rename there is part of the same step (see columnAdd).
  if (props.doc.header) openField(table.getColumn(field))
}

/**
 * Delete a column, as one step ⌘Z undoes: it comes back in its place with its cells and settings, and
 * formulas that used it (now #REF!) as they were. keepRefs (a conversion, whose new column takes the
 * name) leaves formulas that use it as they are.
 */
async function deleteColumn(col, record = true, keepRefs = false) {
  const field = col.getField()
  if (record && linked() && field === csvFields()[0]) return emit('note', FIRST_STAYS)
  if (!isFormula(field)) {
    const texts = formulaTexts()
    const out = await removeColumn(field)
    if (record) table.modules.history.action('columnDelete', col._column, { out, texts })
    if (record) focusGrid()
    return
  }
  const fields = fieldsInOrder()
  // Taken before the column goes, for formulas that use it and for an undo.
  const names = refNames()
  // Deleting the last frozen column leaves the ones left of it frozen.
  if (titles.get(field) === frozenTo) {
    const i = fields.indexOf(field)
    frozenTo = i > 0 ? titles.get(fields[i - 1]) : null
  }
  await col.delete()
  const title = titles.get(field)
  titles.delete(field)
  // Only the view changes; the file never had it. Formulas that used it say so, as for a file column;
  // an undo puts the column back where it was, and their formulas as they were.
  const { def } = formulas.get(field)
  const step = {
    field,
    def,
    index: fields.indexOf(field),
    width: widths.get(title),
    summary: summaries.get(title),
    hidden: hidden.has(title),
    texts: formulaTexts(),
  }
  widths.delete(title)
  summaries.delete(title)
  hidden.delete(title)
  formulaDefs = formulaDefs.filter((d) => d !== def)
  formulas.delete(field)
  if (!keepRefs) renameFormulaRefs(new Map([[title, '#REF!']]), names)
  if (record) {
    table.modules.history.action('formulaDelete', col._column, step)
    focusGrid()
  }
  report()
  emitColumns()
  emitView()
  refreshFormulas()
  return step
}

/** Put a deleted formula column back, for an undo: in its place, with its width, summary and formulas that used it. */
async function restoreFormula(step) {
  const { def } = step
  const title = def.name
  if (step.width) widths.set(title, step.width)
  if (step.summary) summaries.set(title, step.summary)
  if (step.hidden) hidden.add(title)
  putTexts(step.texts)
  const field = `f${nextField++}`
  // A redo deletes the column it is now.
  step.field = field
  formulaDefs.push(def)
  formulas.set(field, { def })
  titles.set(field, title)
  const fields = fieldsInOrder()
  const at = fields[step.index]
  await table.addColumn(formulaColumn(field), !!at, at ?? fields.at(-1))
  if (step.width) table.getColumn(field)?.setWidth(step.width * props.scale)
  applyFreeze()
  report()
  emitColumns()
  emitView()
  await refreshFormulas()
}
HistoryModule.undoers.formulaDelete = ({ data }) => restoreFormula(data)
// A new formula column: undone like a delete, redone like that delete's undo.
HistoryModule.undoers.formulaAdd = async ({ data }) => {
  const col = table.getColumn(data.field)
  if (col && isFormula(data.field)) data.step = await deleteColumn(col, false)
}
HistoryModule.redoers.formulaAdd = async ({ data }) => {
  if (!data.step) return
  await restoreFormula(data.step)
  data.field = data.step.field
}
HistoryModule.redoers.formulaDelete = ({ data }) => {
  const col = table.getColumn(data.field)
  if (col && isFormula(data.field)) deleteColumn(col, false)
}

// --- Formula columns -----------------------------------------------------

function loadFormulaLib() {
  formulaLoad ??= import('../formula.js').then(
    (lib) => {
      formulaLib = lib
      formulaReady.value = true
    },
    // Offline, say: the next try fetches it again.
    () => (formulaLoad = null)
  )
  return formulaLoad
}

/** Point formulas at renamed columns: renames maps old name → new, names are the file's column names before. */
function renameFormulaRefs(renames, names) {
  if (!renames.size || !formulaLib) return
  const rename = (text) => formulaLib.renameRefs(text, renames, names)
  for (const def of formulaDefs) {
    def.formula = rename(def.formula)
    // A Button's formulas: its label's, its URL's, its parameter's.
    const b = def.button
    if (def.kind === 'button') Object.assign(b, { labelFormula: b.labelFormula === null ? null : rename(b.labelFormula), url: rename(b.url), param: b.param.trim() ? rename(b.param) : b.param })
  }
}

/**
 * The columns a formula can name, in the order formula.js's refs count them: the file's own, then the formula
 * columns in table order. Fields line up with names.
 */
function refFields() {
  const fields = [...csvFields(), ...fieldsInOrder().filter(isFormula)]
  return { fields, names: fields.map((f) => titles.get(f)) }
}
const refNames = () => (table && ready ? refFields().names : [])

// Formula fields in the order they are worked out: each after the formula columns it uses.
let formulaOrder = []

/**
 * Order the formulas so each comes after the formula columns it uses (whatever their place in the table).
 * Formulas that use each other in a circle can't be worked out: each gets an error naming the circle, and
 * ones that use them get that error as a value.
 */
function orderFormulas() {
  const order = []
  const state = new Map()
  const visit = (field, path) => {
    if (state.get(field) === 'done') return
    if (state.get(field) === 'visiting') {
      const loop = [...path.slice(path.indexOf(field)), field]
      const error = new formulaLib.FormulaError('#CYCLE!', `Circular reference: ${loop.map((x) => titles.get(x)).join(' → ')}`)
      for (const x of loop) {
        formulas.get(x).compiled = { error }
        formulas.get(x).inputs = []
      }
      return
    }
    state.set(field, 'visiting')
    for (const dep of formulas.get(field).inputs) if (isFormula(dep)) visit(dep, [...path, field])
    state.set(field, 'done')
    order.push(field)
  }
  for (const field of fieldsInOrder().filter(isFormula)) visit(field, [])
  formulaOrder = order
}

/** Whether the formula column field uses target, itself or through other formula columns. */
function usesFormula(field, target, seen = new Set()) {
  if (seen.has(field)) return false
  seen.add(field)
  return (formulas.get(field)?.inputs ?? []).some((x) => x === target || (isFormula(x) && usesFormula(x, target, seen)))
}

/** A row's inputs for a formula: file cells as formulaInput reads them, other formula columns as their results. */
const inputsOf = (inputs, data) =>
  inputs.map((x) => (isButton(x) ? String(data[x] ?? '') : isFormula(x) ? results.get(data)?.[x] ?? null : formulaInput(x, data[x])))

/** Read every formula again against the column names, then work out every row. */
async function refreshFormulas() {
  if (!formulas.size) return
  const t = table
  await loadFormulaLib()
  if (!formulaLib || t !== table || !ready) return
  const { fields, names } = refFields()
  for (const f of formulas.values()) {
    f.compiled = f.def.kind === 'button' ? compileButton(f.def, names) : f.def.kind ? compileLinked(f.def, names) : formulaLib.compile(f.def.formula, names)
    f.format = isLinked(f.def) ? props.links?.formatOf(f.def) ?? null : null
    f.inputs = (f.compiled.refs ?? []).map((i) => fields[i])
  }
  orderFormulas()
  recompute()
  // Whether a cell is an error can change with its text unchanged. Columns were
  // sized before their results were in; one the user sized keeps its width.
  for (const field of formulas.keys()) {
    relayout(field)
    const col = table.getColumn(field)
    if (!col._column.widthFixed) refit(col)
  }
  // Taller rows were measured at the columns' old widths (chips wrapped in a narrow one).
  if (props.lines > 1) table.rowManager.normalizeHeight(true)
  // Filters and a sort on a formula column go by the new values.
  if (props.filter.trim() || props.rules.length) applyFilter()
  const sorters = table.getSorters()
  if (sorters.some((s) => isFormula(s.field))) table.setSort(sorters.map((s) => ({ column: s.field, dir: s.dir })))
}

/**
 * Work out the formula cells of some rows (Tabulator's own), or of every row.
 * The result goes into results and the text it shows into the row's data,
 * quietly: no edit, no history, no change to the file. Cells on screen whose
 * text changes are redrawn.
 */
function recompute(some = null) {
  clearTimeout(recomputeTimer)
  const rows = some ? [...some] : null
  dirty.clear()
  if (!formulaLib || !table || !ready) return
  const list = formulaOrder.filter((field) => formulas.get(field)?.compiled).map((field) => [field, formulas.get(field)])
  if (!list.length) return
  if (!rows) {
    for (const [, f] of list) {
      const e = f.compiled.error
      f.problems = new Map(e ? [[e.code, e.message]] : [])
    }
  }
  let changed = false
  for (const row of rows ?? table.rowManager.rows) {
    const data = row.data
    let res = results.get(data)
    if (!res) results.set(data, (res = {}))
    for (const [field, f] of list) {
      const value = f.compiled.error ?? f.compiled.evaluate(inputsOf(f.inputs, data), data)
      const was = res[field]
      res[field] = value
      // A Button's cell holds its target (its URL or parameter), what exports, filters and SQL see; it shows its label.
      const text = value instanceof ButtonValue ? value.target : f.format ? rollupText(value, f.format) : showResult(value, f.def.format)
      if (value instanceof Error && !f.problems.has(text)) f.problems.set(text, value.message)
      // A button whose label or state changed with its target the same is drawn again all the same.
      const redraw = value instanceof ButtonValue && !(was instanceof ButtonValue && was.label === value.label && was.why === value.why && was.href === value.href)
      if (data[field] === text) {
        const cell = redraw && row.cells.find((c) => c.column.getField() === field)
        if (cell?.loaded) cell.layoutElement()
        continue
      }
      changed = true
      const cell = row.cells.find((c) => c.column.getField() === field)
      if (cell) cell.setValueActual(text)
      else data[field] = text
    }
  }
  const all = table.rowManager.rows
  for (const [field, f] of list) {
    const values = all.map((r) => results.get(r.data)?.[field])
    f.type = formulaLib.resultType(values)
    const errors = values.filter((v) => v instanceof Error).length
    // The header's error count.
    if (errors !== (f.errors ?? 0)) {
      f.errors = errors
      retitleHeader(field)
    }
  }
  // Wrapped rows may have grown or shrunk.
  if (changed && props.lines > 1) table.rowManager.normalizeHeight(true)
  if (changed && (table.getSorters().some((s) => isFormula(s.field)) || grouping.some((g) => isFormula(g.field)))) resortSoon()
  // Quiet writes don't reach the summaries by themselves.
  table.recalc()
}

/**
 * A cell as a formula sees it, Excel-style, so $1,234.50 multiplies and a date
 * plus 1 is the next day: a Number, Currency or Percent cell as its number
 * (12.5% is 12.5), a date as a Date (in local time, as formula.js makes them),
 * a time of day as a fraction of a day (18:00 is 0.75, so Day + Time works), a
 * duration as its seconds, a checkbox as TRUE or FALSE (blank too), a rating as its number of stars. Text, and cells a
 * type can't read, go as text.
 */
function formulaInput(field, text) {
  const type = typeOf(field)
  const kind = types.kindOf(type)
  if (!kind) return text
  if (kind === 'checkbox') return types.isChecked(text, type) ?? text
  const v = types.read(text, type)
  if (v === null) return text
  if (kind === 'time') return v / 86400
  if (kind !== 'date') return v
  const d = new Date(v)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds())
}

/** A formula's result as its cell shows it: in the column's format when it has one for this kind of result. */
function showResult(value, format) {
  const v = format ? types.resultValue(value, format) : null
  return v === null ? formulaLib.display(value) : types.formatValue(v, format)
}

/** A rollup's result as its cell shows it: its number is a value of the column it rolls up, in that column's format (f.format). */
const rollupText = (value, format) => (typeof value === 'number' ? types.formatValue(value, format) : formulaLib.display(value))
/** A formula or rollup column's result in a row (its data) when it is a number, else null. */
function rollupValue(data, field) {
  const v = results.get(data)?.[field]
  return typeof v === 'number' ? v : null
}

// Rows whose cells changed (an edit, a paste, an undo) or that were added. They
// come in bursts; their formulas are worked out once after.
const dirty = new Set()
let recomputeTimer
function markDirty(row) {
  if (!formulas.size) return
  dirty.add(row)
  clearTimeout(recomputeTimer)
  recomputeTimer = setTimeout(() => recompute(dirty))
}

/** A name no column has yet: name itself, or name 2, name 3… */
function freeName(name) {
  const taken = new Set(titles.values())
  let out = name
  for (let k = 2; taken.has(out); k++) out = `${name} ${k}`
  return out
}

/** Add a formula column for def at index among the columns (the end when there is none), sized to its results. */
async function addFormulaAt(def, index) {
  const field = `f${nextField++}`
  formulaDefs.push(def)
  formulas.set(field, { def })
  titles.set(field, def.name)
  const fields = fieldsInOrder()
  const at = fields[index]
  await table.addColumn(formulaColumn(field), !!at, at ?? fields.at(-1))
  applyFreeze()
  report()
  return field
}

/** Saved from the dialog for a new formula column: it goes right of the column it was asked for from. */
async function saveNewFormula({ name, entry }) {
  const d = fieldDialog.value
  if (!table || !d) return
  const fields = fieldsInOrder()
  const anchor = fields.indexOf(d.anchor)
  const def = defOf(name, { ...entry, after: null })
  const field = await addFormulaAt(def, anchor < 0 ? fields.length : anchor + 1)
  table.modules.history.action('formulaAdd', table.getColumn(field)._column, { field })
  // Its cells have values from the start, so refreshFormulas sizes it to them (and its name), not NEW_WIDTH.
  await refreshFormulas()
  emitColumns()
  emitView()
  focusGrid()
}

/** A formula column's formula or format changed, or its name: other formulas follow the name. */
async function updateFormula(field, { name, entry }) {
  const { def } = formulas.get(field)
  if (name !== def.name) {
    renameFormulaRefs(new Map([[def.name, name]]), refNames())
    retitle(def.name, name)
    titles.set(field, name)
    def.name = name
    retitleHeader(field)
  }
  delete def.button
  if (entry.type === 'formula') Object.assign(def, { kind: undefined, formula: entry.formula, ...formulaFormat(entry.format) })
  else Object.assign(def, defOf(def.name, entry), { after: def.after })
  chipColorCache.delete(field)
  await refreshFormulas()
  const col = table.getColumn(field)
  if (col && !col._column.widthFixed) refit(col)
  emitColumns()
  emitView()
  focusGrid()
}

// --- Data ↔ Formula ------------------------------------------------------
//
// A file column can become a formula column and back, each as one step ⌘Z undoes. Data → Formula takes
// the column out of the file (its cells are kept for an undo) and puts a formula column of the same name
// in its place; Formula → data writes the results as the cells show them into a new file column in its
// place, of the type picked, and takes the formula column away.

/**
 * Take a file column out, for a delete, an undone add or a conversion: its place, name, cells, type,
 * width, summary, hidden and frozen marks and dismissed suggestion are kept in what it returns, for putColumn.
 */
async function takeOutColumn(field) {
  const fields = fieldsInOrder()
  const title = titles.get(field)
  const out = {
    field,
    title,
    index: fields.indexOf(field),
    entry: kinds.get(title) ?? null,
    cells: table.rowManager.rows.map((r) => [r, r.data[field] ?? '']),
    width: widths.get(title),
    summary: summaries.get(title),
    hidden: hidden.has(title),
    dismissed: dismissed.has(title),
    frozen: frozenTo === title,
  }
  if (out.frozen) frozenTo = fields[out.index - 1] ? titles.get(fields[out.index - 1]) : null
  // A link column leaving takes its pair out of the base (the other column keeps its text); back, it puts it in again.
  if (out.entry?.type === 'link' && pairOf(field)) out.unpaired = props.links.unpair(title)
  await table.getColumn(field)?.delete()
  titles.delete(field)
  for (const [row] of out.cells) delete row.data[field]
  for (const set of [hidden, dismissed]) set.delete(title)
  for (const map of [kinds, widths, summaries]) map.delete(title)
  return out
}

/** Put a file column taken out back, or a new one, at index with its cells: for an undo or redo, or a Formula → data. */
async function putColumn({ field, title, index, entry, cells, width, summary, hidden: wasHidden, dismissed: wasDismissed, frozen, unpaired = null }) {
  // Without a header row names are places: the columns from here on are a letter further along once it is
  // in, so its settings wait under a name of its own until relabel (columnsChanged) gives it its letter.
  const name = props.doc.header ? title : `\u0000${field}`
  titles.set(field, name)
  for (const [row, text] of cells) row.data[field] = text
  if (entry) kinds.set(name, entry)
  if (width) widths.set(name, width)
  if (summary) summaries.set(name, summary)
  if (wasHidden) hidden.add(name)
  if (wasDismissed) dismissed.add(name)
  const fields = fieldsInOrder()
  const at = fields[index]
  await table.addColumn(column(field), !!at, at ?? fields.at(-1))
  if (frozen) frozenTo = name
  if (width) table.getColumn(field)?.setWidth(width * props.scale)
  else refit(table.getColumn(field))
  if (entry && typeOf(field)) typeChanged(field)
  if (entry?.type === 'markdown') loadMarkdownLib()
  columnsChanged()
  if (unpaired) props.links?.repair(unpaired)
}

/** Take a file column out (see takeOutColumn) and let everything follow; formulas that use it get #REF!. putColumn undoes it. */
async function removeColumn(field) {
  const names = refNames()
  const out = await takeOutColumn(field)
  // Without a header row relabel does this, and moves the letters after it along.
  if (props.doc.header) renameFormulaRefs(new Map([[out.title, '#REF!']]), names)
  columnsChanged([out.title])
  return out
}

// A deleted file column comes back in its place with its cells and settings, and formulas that used it as they were.
HistoryModule.undoers.columnDelete = async ({ data }) => {
  if (titles.has(data.out.field)) return
  await putColumn(data.out)
  // After putColumn: without a header row it renames references as it gives out letters.
  putTexts(data.texts)
  emitView()
  refreshFormulas()
}
HistoryModule.redoers.columnDelete = async ({ data }) => {
  if (!titles.has(data.out.field)) return
  data.texts = formulaTexts()
  data.out = await removeColumn(data.out.field)
}

/** A file column becomes a formula column of the same name, in its place. */
async function dataToFormula(field, { name, entry }) {
  const data = await takeOutColumn(field)
  data.def = defOf(name, { ...entry, after: null })
  data.formulaField = await addFormulaAt(data.def, data.index)
  columnsChanged()
  table.modules.history.action('toFormula', table.getColumn(data.formulaField)._column, data)
  await refreshFormulas()
  emitView()
  focusGrid()
}
HistoryModule.undoers.toFormula = async ({ data }) => {
  const col = table.getColumn(data.formulaField)
  if (!col || !isFormula(data.formulaField)) return
  data.step = await deleteColumn(col, false, true)
  await putColumn(data)
}
HistoryModule.redoers.toFormula = async ({ data }) => {
  if (!titles.has(data.field)) return
  await takeOutColumn(data.field)
  await restoreFormula(data.step)
  data.formulaField = data.step.field
  columnsChanged()
}

/** A formula column becomes a file column of type entry (null for Text) holding its results as shown. */
async function formulaToData(field, { name, entry }) {
  const { def } = formulas.get(field)
  const to = types.kindOf(entry) ? entry : null
  // Results in the formula's format read into the new type's where their meaning is clear (Currency to Number…).
  const text = (shown) => (to && shown ? types.convert(shown, to, def.format) ?? shown : shown)
  const data = {
    field: addTitle(name),
    title: name,
    index: fieldsInOrder().indexOf(field),
    entry,
    cells: table.rowManager.rows.map((r) => [r, results.get(r.data)?.[field] instanceof Error ? '' : text(String(r.data[field] ?? ''))]),
  }
  titles.delete(data.field)
  data.step = await deleteColumn(table.getColumn(field), false, true)
  // Its own name is free now; formulas that used it go on using the new column.
  data.title = name
  await putColumn(data)
  table.modules.history.action('fromFormula', table.getColumn(data.field)._column, data)
  focusGrid()
}
HistoryModule.undoers.fromFormula = async ({ data }) => {
  if (!titles.has(data.field)) return
  const out = await takeOutColumn(data.field)
  data.cells = out.cells
  await restoreFormula(data.step)
  columnsChanged()
}
HistoryModule.redoers.fromFormula = async ({ data }) => {
  const col = table.getColumn(data.step.field)
  if (!col || !isFormula(data.step.field)) return
  data.step = await deleteColumn(col, false, true)
  await putColumn(data)
}

// Rows the dialog's error count works out a formula for, at most, on each change.
const ERROR_SCAN = 5000

/**
 * What a formula gives on the first rows shown, for the dialog: { error } when
 * it can't be read, else { type, sample, error } with the first few results as
 * shown in format and the first error among them, if any. Null until formula.js is loaded.
 */
function previewFormula(formula, format = null) {
  if (!formulaReady.value || !table || !ready) return null
  const self = fieldDialog.value?.field ?? null
  const { fields, names } = refFields()
  const compiled = formulaLib.compile(formula, names)
  if (compiled.error) return { error: compiled.error.message }
  const inputs = compiled.refs.map((i) => fields[i])
  if (self && inputs.includes(self)) return { error: 'A formula can’t use its own column' }
  const loop = self && inputs.find((x) => isFormula(x) && usesFormula(x, self))
  if (loop) return { error: `Circular reference: “${titles.get(loop)}” uses this column` }
  const rows = table.rowManager.getRows('active')
  const values = rows.slice(0, 200).map((r) => compiled.evaluate(inputsOf(inputs, r.data)))
  const failed = values.find((v) => v instanceof Error)
  // How many rows give an error, over every row up to ERROR_SCAN (the rest after the first 200 too).
  const scanned = table.rowManager.rows.slice(0, ERROR_SCAN)
  const errors = scanned.filter((r) => compiled.evaluate(inputsOf(inputs, r.data)) instanceof Error).length
  return {
    type: formulaLib.resultType(values),
    sample: values.slice(0, 5).map((v) => showResult(v, format)),
    error: failed ? `${failed.code} ${failed.message}` : '',
    errors,
    scanned: scanned.length,
    rows: table.rowManager.rows.length,
  }
}

/**
 * The chips a formula gives, for the dialog's Chips format: [[value, count]] for each distinct one (case aside), in
 * the order rows first give it, over every row up to ERROR_SCAN, each result split at its commas; errors left out.
 * Empty when it can't be worked out (or until formula.js is loaded).
 */
function formulaChips(formula) {
  if (!formulaReady.value || !table || !ready) return []
  const { fields, names } = refFields()
  const compiled = formulaLib.compile(formula, names)
  if (compiled.error) return []
  const inputs = compiled.refs.map((i) => fields[i])
  const counts = new Map()
  for (const r of table.rowManager.rows.slice(0, ERROR_SCAN)) {
    const v = compiled.evaluate(inputsOf(inputs, r.data))
    if (v instanceof Error) continue
    for (const part of chipParts(showResult(v, null), true)) {
      const k = chipKey(part)
      const c = counts.get(k)
      if (c) c[1]++
      else counts.set(k, [part, 1])
    }
  }
  return [...counts.values()]
}

/** A Button's first rows, for the dialog: [{ label, target, why }] for the first rows shown. Null until formula.js is loaded. */
function previewButton(entry) {
  if (!formulaReady.value || !table || !ready) return null
  const { fields, names } = refFields()
  const compiled = compileButton(buttonDef('', entry), names)
  const self = fieldDialog.value?.field ?? null
  const inputs = compiled.refs.map((i) => fields[i])
  const why = self && inputs.includes(self) ? 'A button can’t use its own column' : buttonAppProblem(entry)
  return table.rowManager.getRows('active').slice(0, 4).map((r) => {
    const v = compiled.evaluate(inputsOf(inputs, r.data), r.data)
    return { label: v.label, target: v.target, why: why || v.why }
  })
}

/**
 * Every column in table order, for a Copy prompt for AI (prompts.js): name, type or formula format,
 * whether it is a formula column and what its results are, and a few of its cells. exclude is a field to leave out.
 */
function promptColumns(exclude = null) {
  if (!table || !ready) return []
  const rows = table.rowManager.rows.slice(0, 500)
  return fieldsInOrder()
    .filter((field) => field !== exclude)
    .map((field) => {
      const f = formulas.get(field)
      const entry = f ? null : kinds.get(titles.get(field))
      return {
        name: titles.get(field),
        type: f ? (f.def.format ?? null) : typeOf(field),
        // How a column of text shows: "Chips · multi-select", "URL"…; null for plain Text and the rest.
        text: entry && !types.kindOf(entry) ? types.describe(entry) : null,
        formula: !!f,
        result: f?.type ?? null,
        samples: samplesOf(rows.map((r) => r.data[field])),
      }
    })
}

/** Whether a column's cells are numbers, to right-align them in Markdown: by type, formula results, or every filled cell. */
function isNumberColumn(field, texts) {
  if (isFormula(field)) return formulas.get(field).type === 'number'
  const type = typeOf(field)
  // A Rating shows stars, not digits.
  if (type) return types.kindOf(type) === 'number' && !isRating(field)
  if (typeName(field) !== 'text') return false
  const filled = texts.filter((t) => t.trim())
  return filled.length > 0 && filled.every((t) => typeof cellValue(t) === 'number')
}

/** Example formulas from the file's columns and first rows, for the dialog. */
function formulaExamples() {
  if (!formulaReady.value || !table || !ready) return []
  const csv = csvFields()
  const rows = table.rowManager.rows.slice(0, 100).map((r) => csv.map((f) => r.data[f]))
  return formulaLib.examples(csv.map((f) => titles.get(f)), rows)
}

/**
 * Formula columns, in order, as [name, entry] for the view's types: each with the column left of it
 * (null when first) so it comes back in its place after the file is read again.
 */
function formulaView() {
  if (table && ready) {
    const fields = fieldsInOrder()
    formulaDefs = fields.filter(isFormula).map((field) => {
      const { def } = formulas.get(field)
      const i = fields.indexOf(field)
      def.after = i ? titles.get(fields[i - 1]) : null
      return def
    })
  }
  return formulaDefs.map((def) => [def.name, defEntry(def)])
}

/** Every column in order, for the Hide columns list. */
function columnList() {
  return fieldsInOrder().map((field) => ({
    field,
    title: titles.get(field),
    visible: table.getColumn(field).isVisible(),
  }))
}

function emitColumns() {
  if (table && ready) dropGoneLevels()
  touch()
  suggestLater()
  order = table && ready ? fieldsInOrder() : []
  emit('columns', table && ready ? columnList() : [])
}

/** The column settings worth keeping for next time, by name. */
function emitView() {
  touch()
  emit('view', {
    hidden: [...hidden],
    // One entry per column that isn't Text: file columns', then formula columns' in table order.
    types: [...kinds, ...formulaView()],
    widths: [...widths],
    frozen: frozenTo,
    summaries: [...summaries],
    sort: sortBy,
    groups: groupBy,
    groupsClosed,
    toggled: [...toggled].map((key) => JSON.parse(key)),
    dismissed: [...dismissed],
  })
}

/** Give the columns the user sized their widths back, after a build. */
function restoreWidths() {
  let restored = false
  for (const field of fieldsInOrder()) {
    const width = widths.get(titles.get(field))
    if (!width) continue
    table.getColumn(field).setWidth(width * props.scale)
    restored = true
  }
  // Wrapped rows were measured at the old widths.
  if (restored && props.lines > 1) table.rowManager.normalizeHeight(true)
}

function setColumnVisible(field, visible) {
  const col = table?.getColumn(field)
  if (!col) return
  const title = titles.get(field)
  keepingSelection(() => (visible ? col.show() : col.hide()))
  if (visible) hidden.delete(title)
  else hidden.add(title)
  visibilityChanged()
}

function showAllColumns() {
  if (!table) return
  keepingSelection(() => {
    for (const field of fieldsInOrder()) table.getColumn(field).show()
  })
  hidden.clear()
  visibilityChanged()
}

/**
 * Hide or show columns (change) with the selection kept on its cells. Tabulator keeps a selection by its place
 * among the shown columns, and lays it out again when a column's width changes but not when one is hidden or
 * shown: the selection moved onto the cells that took its place, and the active cell's outline stayed where its
 * cell had been. Past the end of a narrower table, that outline kept the body scrollable further than the
 * header, so the two no longer lined up. A selection whose first or last column is hidden is cleared.
 */
function keepingSelection(change) {
  const ranges = table.modules.selectRange
  const range = ready && ranges?.getActiveCell() ? ranges.activeRange : null
  const start = range?.getStartCell()
  const end = range?.getEndCell()
  change()
  if (!ranges) return
  if (start?.column.visible && end?.column.visible) return range.setBounds(start, end)
  if (range) selectNothing(ranges)
  // With nothing selected the outline isn't laid out again: put it where it can't widen the table.
  Object.assign(ranges.activeRangeCellElement.style, { left: '0px', width: '0px' })
}

function visibilityChanged() {
  // The quick filter only looks at what's on screen.
  if (props.filter.trim()) applyFilter()
  emitColumns()
  emitView()
}

// --- Chips -----------------------------------------------------------------
//
// A Chips column shows its values as colored tags, from its ordered list of options ({ name, color }, types.js
// columnType). Each option keeps its color until the user changes it in Field settings. With "Allow new values"
// on (open), a value cells hold that isn't an option yet joins the list at the end with the next color
// (syncOptions); off, cells holding other values are flagged.

/** Draw a column again after its chips or settings changed, and keep the view. */
function chipsChanged(col) {
  chipColorCache.delete(col.getField())
  redraw(col)
  emitView()
}

/** Draw a column's cells again and size it to them (unless the user sized it); rows may change height. */
function redraw(col) {
  relayout(col.getField())
  // Chips are wider than their text, Markdown narrower; a column the user sized keeps its width.
  if (!col._column.widthFixed) refit(col)
  if (props.lines > 1) table.rowManager.normalizeHeight(true)
}

/**
 * What taking options out of a chips column, or renaming them, does to its cells: [{ row, from, to }]. remove are
 * values to take out (a single-select cell becomes empty, a multi-select one loses that part); rename is
 * [[from, to]…]. A multi-select cell left with a value twice keeps it once.
 */
function optionChanges(field, multi, { remove = [], rename = [] }) {
  const gone = new Set(remove.map(chipKey))
  const names = new Map(rename.map(([from, to]) => [chipKey(from), to]))
  const changes = []
  for (const row of table.rowManager.rows) {
    const text = String(row.data[field] ?? '')
    const parts = chipParts(text, multi)
    if (!parts.some((p) => gone.has(chipKey(p)) || names.has(chipKey(p)))) continue
    const kept = parts.flatMap((p) => (names.has(chipKey(p)) ? [names.get(chipKey(p))] : gone.has(chipKey(p)) ? [] : [p]))
    const once = kept.filter((p, i) => kept.findIndex((q) => chipKey(q) === chipKey(p)) === i)
    changes.push({ row, from: text, to: multi ? joinParts(once) : once[0] ?? '' })
  }
  return changes
}

/** For the dialog: how many cells hold any of values (or, multi-select, have one as a part). */
const optionUsage = (values, multi) => (table && fieldDialog.value ? optionChanges(fieldDialog.value.field, multi, { remove: values }).length : 0)

/** For the dialog: the column's values (or list parts) with how many cells hold each, most used first. */
const chipCounts = (multi) =>
  table && fieldDialog.value?.field ? columnValues(table, fieldDialog.value.field, multi).sort((a, b) => b[1] - a[1]) : []

/**
 * For the dialog: the options a column starts with as Chips, multi-select or not (see shownOptions): a column
 * without new values allowed has only its own; all, its own and the values cells hold, ready to add.
 */
function chipStartOptions(multi, all = false) {
  const field = fieldDialog.value?.field
  if (!table || !titles.has(field) || isFormula(field)) return []
  const own = isChips(field) ? savedOptions(table, field) : []
  if (!isChips(field) || settingsOf(field).open) return withValues(own, cellValues(table, field, multi))
  if (!all) return own
  // Values that aren't options keep the color they show as they join.
  const { colors } = shownOptions(table, field)
  return withValues(own, cellValues(table, field, multi)).map((o) => ({ ...o, color: colors.get(chipKey(o.name)) ?? o.color }))
}

/**
 * Give chips columns saved before options their options (each in the color it showed), and, with new values
 * allowed, add the values cells hold that aren't options yet, each with the color it already shows. True when
 * any column changed. Not a step in the history: an undone edit leaves its new option in the list.
 */
function syncOptions() {
  if (!table || !ready) return false
  let changed = false
  for (const field of csvFields().filter(isChips)) {
    const s = settingsOf(field)
    // From the cells as they are now: a column drawn while its cells were being rewritten saw them half done.
    chipColorCache.delete(field)
    const { options } = shownOptions(table, field)
    const next = s.open ? options : savedOptions(table, field)
    if (s.options && next.length === s.options.length) continue
    const { extra, dictionary, ...rest } = s
    kinds.set(titles.get(field), { ...rest, options: next.map((o) => ({ ...o })) })
    changed = true
  }
  return changed
}
let syncTimer
/** After cells changed: values new to their open chips columns join its options, once for a burst. */
function syncSoon() {
  clearTimeout(syncTimer)
  syncTimer = setTimeout(() => syncOptions() && emitView(), 300)
}

// --- Markdown columns ----------------------------------------------------
//
// A Markdown column renders its cells (markdown.js); the cells, the editor,
// filters, sorting and Run SQL keep the Markdown source. View-only.

function loadMarkdownLib() {
  markdownLoad ??= import('../markdown.js').then(
    (lib) => {
      markdownLib = lib
      // Shown as text until now.
      if (table && ready) for (const field of fieldsInOrder().filter(isMarkdown)) redraw(table.getColumn(field))
      touch()
    },
    // Offline, say: the next try fetches it again.
    () => (markdownLoad = null)
  )
}


// --- Auto-number -----------------------------------------------------------
//
// An Auto-number column (types.js autonumber) holds whole numbers, one per row, that csvmax writes: a
// new row gets the column's largest + 1, or 1 when it has none, whichever way it is added (blankRows).
// No counter is kept, so deleting the row with the largest or undoing an add hands its number out again.
// Its cells are never edited (isFixed): to change them, make it a Number column again. Giving a column
// the type checks every filled cell first (autoConversion) and numbers its empty ones. A cell that is no
// whole number, or whose number another row has too (an edit in the Text tab), is marked as invalid.

// Field → (cell text → how many rows hold it), for the repeats check: worked out when first needed and
// dropped whenever the data changes (recheckAuto).
const autoCounts = new Map()
// Field → the repeated numbers its cells were last drawn with, so a change redraws a column only when they change.
const autoRepeats = new Map()

/** How many rows hold each text in a column; null before the table is built. */
function countsOf(field) {
  if (!table || !ready) return null
  let counts = autoCounts.get(field)
  if (counts) return counts
  counts = new Map()
  for (const row of table.rowManager.rows) {
    const text = String(row.data[field] ?? '')
    if (text) counts.set(text, (counts.get(text) ?? 0) + 1)
  }
  autoCounts.set(field, counts)
  return counts
}

/** Why an Auto-number cell is wrong though it is a whole number: another row has it too. */
function repeatProblem(field, value) {
  const n = value ? countsOf(field)?.get(value) ?? 0 : 0
  return n > 1 ? `${value} is in ${n} rows: each row needs a number of its own` : ''
}

/** After the data changed: forget the counts, and draw an Auto-number column again when its repeats changed. */
function recheckAuto() {
  autoCounts.clear()
  if (!table || !ready) return
  for (const field of csvFields().filter(isAuto)) {
    const repeats = [...countsOf(field)].filter(([, n]) => n > 1).map(([text]) => text).sort().join('\n')
    if (repeats !== (autoRepeats.get(field) ?? '')) relayout(field)
    autoRepeats.set(field, repeats)
  }
}

/** The number a new row gets in an Auto-number column: the largest whole number in it + 1, or 1. */
function nextNumber(field) {
  const type = typeOf(field)
  let top = null
  for (const row of table.rowManager.rows) {
    const text = String(row.data[field] ?? '')
    if (text && !types.problem(text, type)) top = Math.max(top ?? -Infinity, Number(text))
  }
  return top === null ? 1 : top + 1
}

/** "rows 3 and 9", "rows 3, 9 and 12". */
const rowList = (ns) => `rows ${ns.length > 1 ? `${ns.slice(0, -1).join(', ')} and ${ns.at(-1)}` : ns[0]}`

/**
 * What making a column Auto-number does: { changes, problems, next (the number a new row gets then) }. problems say, row by row in file order
 * (rows counted from 1), which filled cells aren't whole numbers and which numbers repeat; with any, the
 * column can't be one. Else changes write each number as plain digits (1,234 → 1234) and fill the empty
 * cells, in file order, with the numbers after the largest.
 */
function autoConversion(field, to) {
  const from = typeOf(field)
  const rows = table.rowManager.rows
  const changes = []
  const problems = []
  const seen = new Map()
  const empty = []
  rows.forEach((row, i) => {
    const text = String(row.data[field] ?? '')
    if (!text.trim()) return empty.push(row)
    const next = types.convert(text, to, from)
    if (next === null) return problems.push(`Row ${i + 1}: “${text.length > 40 ? `${text.slice(0, 39)}…` : text}” isn’t a whole number`)
    if (next !== text) changes.push({ row, from: text, to: next })
    seen.set(next, [...(seen.get(next) ?? []), i + 1])
  })
  for (const [number, at] of seen) if (at.length > 1) problems.push(`${number} appears in ${rowList(at)}`)
  if (problems.length) return { changes: [], problems }
  let next = seen.size ? Math.max(...[...seen.keys()].map(Number)) + 1 : 1
  for (const row of empty) changes.push({ row, from: String(row.data[field] ?? ''), to: String(next++) })
  return { changes, problems, next }
}

// --- Field types ---------------------------------------------------------
//
// Every column has one field type (types.js TYPES): Text, Long text, Markdown, URL, Email, Chips, a value
// type (Number, Currency, Percent, Date, Date & time, Time, Duration) or Formula, set in the Field settings
// dialog. A value type says how a column's cells are written: the editor puts typed text in the format,
// cellProblem marks text that isn't, and sorting and the number-style filters go by the values. The cells
// hold the text itself; giving a column a value type rewrites the cells whose meaning is clear, as one
// undoable step, and leaves the rest marked. The text types only change how cells show and edit.

/** Open the Field settings dialog on a column (from its header's double-click or menu), or with entry picked. */
function openField(col, entry = undefined) {
  const field = col.getField()
  if (!titles.has(field)) return
  if (isFormula(field)) loadFormulaLib()
  fieldDialog.value = { field, anchor: null, name: titles.get(field), entry: entry === undefined ? entryOf(field) : entry }
}

/** The dialog for a new formula column right of col (the last column when there is none). */
function newFormula(col = table.getColumn(fieldsInOrder().at(-1)), name = 'Formula', type = 'formula') {
  loadFormulaLib()
  fieldDialog.value = { field: null, anchor: col?.getField() ?? null, name: freeName(name), entry: types.defaultEntry(type) }
}

/**
 * Saved from the dialog: { name, entry, edit }. entry is the column's type (null for Text); edit, for a
 * chips column, the options to take out of cells or rename in them, as confirmed there.
 */
async function saveField({ name, entry, edit = null }) {
  const d = fieldDialog.value
  if (!table || !ready || !d) return
  if (!d.field) return entry?.type === 'link' ? saveLinkType(null, name, entry) : saveNewFormula({ name, entry })
  const field = d.field
  if (!titles.has(field)) return
  if (!isFormula(field) && (entry?.type === 'link' || isLink(field))) return saveLinkType(field, name, entry)
  const toFormula = isComputed(entry)
  if (isFormula(field)) {
    if (toFormula) return updateFormula(field, { name, entry })
    return formulaToData(field, { name, entry })
  }
  if (props.doc.header) renameColumn(field, name)
  if (toFormula) return dataToFormula(field, { name: titles.get(field), entry })
  const from = kinds.get(titles.get(field))
  if (entry?.type === 'serverpath' && entry.public && !(from?.type === 'serverpath' && from.public)) return publishColumn(field, entry)
  applyTypes([{ field, to: entry, edit }])
  // So ⌘Z reaches the table, after a rename alone too.
  focusGrid()
}

/** The paths in a column that aren't public URLs yet, each once: what Store public URLs makes public. */
const privatePaths = (field) => [...new Set(table.rowManager.rows.flatMap((r) => pathValues(r.data[field]).filter((v) => !isUrlValue(v))))]

/**
 * Store public URLs turned on for a column: every path in it is made public on the server (server.js publicUrl)
 * and replaced by its URL, with the type change as one step ⌘Z undoes (the files stay public). When one can't
 * be made public, nothing changes and the status bar says why.
 */
async function publishColumn(field, entry) {
  const keys = privatePaths(field)
  if (!keys.length) return applyTypes([{ field, to: entry }])
  if (!connection.value) return emit('note', 'Not changed: connect to your server to make the files public')
  emit('note', `Making ${keys.length.toLocaleString()} ${keys.length === 1 ? 'file' : 'files'} public…`)
  const urls = new Map()
  let failed = null
  // A few at a time.
  const queue = [...keys]
  const worker = async () => {
    while (queue.length && !failed) {
      const key = queue.shift()
      try {
        urls.set(key, await publicUrl(key, entry.pick === 'folders'))
      } catch (e) {
        failed ??= { key, e }
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  if (failed) return emit('note', `Not changed: couldn’t make ${failed.key} public: ${failed.e.message}`)
  if (!table || !titles.has(field)) return
  const changes = []
  for (const row of table.rowManager.rows) {
    const text = String(row.data[field] ?? '')
    const values = pathValues(text)
    if (values.some((v) => urls.has(v))) changes.push({ row, from: text, to: values.map((v) => urls.get(v) ?? v).join('\n') })
  }
  applyTypes([{ field, to: entry, changes }])
  emit('note', `Made ${keys.length.toLocaleString()} ${keys.length === 1 ? 'file' : 'files'} public: the column holds their URLs (⌘Z puts the paths back)`)
}

/** What giving a column value type to (null for none) does: { changes: [{ row, from, to }], bad: [text it can't read] }. */
function conversion(field, to) {
  const from = typeOf(field)
  const changes = []
  const bad = []
  if (!to) return { changes, bad }
  if (to.type === 'autonumber' && from?.type !== 'autonumber') return { ...autoConversion(field, to), bad }
  for (const row of table.rowManager.rows) {
    const text = String(row.data[field] ?? '')
    if (!text) continue
    const next = types.convert(text, to, from)
    if (next === null) bad.push(text)
    else if (next !== text) changes.push({ row, from: text, to: next })
  }
  return { changes, bad }
}

/**
 * For the dialog: the Checkbox and Rating settings a file column's cells suggest, so making it one keeps how it is
 * written (TRUE / FALSE stays so) and the stars its ratings need (an 8 makes it 8 stars).
 */
function fieldStarts(field) {
  if (!table || !titles.has(field) || isFormula(field)) return {}
  const texts = table.rowManager.rows.map((r) => String(r.data[field] ?? ''))
  return { checkbox: { type: 'checkbox', style: types.checkStyleOf(texts) }, rating: { type: 'rating', max: types.ratingMaxOf(texts) } }
}

/** For the dialog: how many cells a value type would rewrite, a few of them, and those it can't read. */
function previewType(to) {
  const field = fieldDialog.value?.field
  if (!table || !titles.has(field) || isFormula(field) || !types.kindOf(to)) return null
  const { changes, bad, problems = [], next = null } = conversion(field, to)
  return {
    // Auto-number: why the column can't be one (the first few), how many cells it would number, and the next row's.
    problems: problems.slice(0, 6),
    next,
    more: Math.max(0, problems.length - 6),
    filled: changes.filter((c) => !c.from.trim()).length,
    first: changes.find((c) => !c.from.trim())?.to ?? null,
    changed: changes.length,
    failed: bad.length,
    samples: changes.filter((c) => c.from.trim()).slice(0, 3).map((c) => [c.from, c.to]),
    bad: [...new Set(bad)].slice(0, 3),
  }
}

/**
 * Give file columns types ([{ field, to, edit, changes }], to an entry or null for Text; edit a chips column's
 * cell changes, see optionChanges; changes the cells' changes when the caller worked them out) and rewrite
 * their cells whose meaning is clear in a value type, all as one step in the history.
 */
function applyTypes(list) {
  const steps = []
  for (const { field, to, edit = null, changes: given = null } of list) {
    const from = kinds.get(titles.get(field)) ?? null
    const { changes, problems = [] } = given
      ? { changes: given }
      : edit
        ? { changes: optionChanges(field, to.multi, edit) }
        : conversion(field, types.kindOf(to) ? to : null)
    // The dialog refuses these; the cells may have changed since.
    if (problems.length) {
      emit('note', `Not an Auto-number column: ${problems[0]}`)
      continue
    }
    if (JSON.stringify(from) === JSON.stringify(to) && !changes.length) continue
    setEntry(field, to)
    if (changes.length) writeCells(field, changes, 'to')
    steps.push({ field, from, to, changes })
  }
  if (!steps.length) return
  table.modules.history.action('fieldType', table.getColumn(steps[0].field)._column, { steps })
  if (steps.some((s) => s.changes.length)) emit('change')
  focusGrid()
}

/** Give a file column a type entry, or Text (null). */
function setEntry(field, entry) {
  const title = titles.get(field)
  if (entry) kinds.set(title, entry)
  else kinds.delete(title)
  chipColorCache.delete(field)
  // Values cells hold that a list just let in (Allow new values turned on) join it.
  if (entry?.type === 'chips') syncSoon()
  if (entry?.type === 'markdown') loadMarkdownLib()
  retitleHeader(field)
  typeChanged(field)
}

/** After a column's type changed: its sorter, its cells' marks, and filters and a sort on it. */
function typeChanged(field) {
  const col = table.getColumn(field)
  const sort = col._column.modules.sort
  // false: guessed again from the cells on the next sort, as for any text column.
  if (sort) sort.sorter = typeOf(field) ? typedSorter : false
  redraw(col)
  // Formulas read a typed column's values, so the same text can mean something new.
  if (formulas.size) {
    recompute()
    for (const f of formulas.keys()) relayout(f)
  }
  if (props.rules.some((r) => r.field === field)) applyFilter()
  const sorters = table.getSorters()
  if (sorters.some((s) => s.field === field)) table.setSort(sorters.map((s) => ({ column: s.field, dir: s.dir })))
  // A group's value shows as the column's cells do, and a multi-select column groups by its chips.
  if (groupedBy(field)) regroup()
  // Its summary reads the values anew, and may not apply any more.
  table.recalc()
  emitView()
  suggestLater()
}

/** Put the from or to text of each change into its cell, quietly (no history of its own); formulas follow. */
function writeCells(field, changes, key) {
  for (const c of changes) {
    const cell = c.row.cells.find((x) => x.column.getField() === field)
    if (cell) cell.setValueActual(c[key])
    else c.row.data[field] = c[key]
    markDirty(c.row)
  }
  // Values that aren't options yet get their colors from the cells as they are now.
  if (isChips(field) && changes.length) {
    chipColorCache.delete(field)
    relayout(field)
  }
  if (props.lines > 1) table.rowManager.normalizeHeight(true)
  table.recalc()
  if (ordersBy(field)) resortSoon()
  suggestLater()
  recheckAuto()
}

// Type changes with their rewritten cells are one step in the history: undoing
// it puts the old text and the old types back.
function replayType(data, key) {
  for (const step of key === 'from' ? [...data.steps].reverse() : data.steps) {
    // Its column may be out meanwhile (a conversion to Formula).
    if (!table || !titles.has(step.field)) continue
    setEntry(step.field, step[key])
    writeCells(step.field, step.changes, key)
  }
}
// A view setting's step (galleryApi.step): no cells change. Its component is a stand-in for the history's events.
const VIEW_STEP = { getComponent: () => null }
HistoryModule.undoers.view = ({ data }) => data.undo()
HistoryModule.redoers.view = ({ data }) => data.redo()
HistoryModule.undoers.fieldType = (action) => replayType(action.data, 'from')
HistoryModule.redoers.fieldType = (action) => replayType(action.data, 'to')
// Adding a column rebuilds every row's cells, and Tabulator drops the edit history of the cells it
// deletes, so earlier edits could no longer be undone. Only a deleted row's cells lose theirs now: a
// column taken out (deleted, an add undone) comes back with an undo or redo before its edits replay.
// An edit is replayed on its row's cell for that column, by field, as it is now.
const goneRows = new WeakSet()
const clearHistory = HistoryModule.prototype.clearComponentHistory
HistoryModule.prototype.clearComponentHistory = function (component) {
  if (component.row && component.column && !goneRows.has(component.row)) return
  clearHistory.call(this, component)
}
for (const replays of [HistoryModule.undoers, HistoryModule.redoers]) {
  const cellEdit = replays.cellEdit
  replays.cellEdit = function (action) {
    const cell = action.component
    const col = this.table.columnManager.getColumnByField(cell.column.getField())
    if (!col) return
    if (!cell.row.cells.includes(cell) || cell.column !== col) action.component = cell.row.getCell(col) || cell
    cellEdit.call(this, action)
  }
}
// A step that created rows in another table of the base (keepCreated): its undo takes them out after the step's
// own cells went back (their links went with them), and its redo makes them again before its cells link them.
if (!HistoryModule.prototype.undo.linked) {
  const undoStep = HistoryModule.prototype.undo
  HistoryModule.prototype.undo = function () {
    const step = this.history[this.index]
    const done = undoStep.call(this)
    if (done && step?.linkRows) step.links.unmake(step.linkRows)
    return done
  }
  const redoStep = HistoryModule.prototype.redo
  HistoryModule.prototype.redo = function () {
    const step = this.history[this.index + 1]
    if (step?.linkRows) step.links.remake(step.linkRows)
    return redoStep.call(this)
  }
  HistoryModule.prototype.undo.linked = true
}
// Undoing a row's delete brings it back as a new row; the type changes' cells follow it there.
const rebindRow = HistoryModule.prototype._rebindRow
HistoryModule.prototype._rebindRow = function (oldRow, newRow) {
  rebindRow.call(this, oldRow, newRow)
  for (const action of this.history) {
    if (action.type === 'rowsDelete' || action.type === 'paste') {
      for (const step of action.data.steps) if (step.component === oldRow) step.component = newRow
    }
    const lists =
      action.type === 'fieldType' ? action.data.steps.map((s) => s.changes)
      : ['cleanup', 'paste'].includes(action.type) ? [action.data.changes]
      : []
    for (const c of lists.flat()) if (c.row === oldRow) c.row = newRow
  }
}

// --- Type suggestions ----------------------------------------------------
//
// Text columns whose cells look typed are offered a type from the toolbar's Review suggestions, judged on
// a sample of the rows so it stays cheap: a value type (types.js suggest), Email or URL when nearly all
// filled cells are addresses or links, Long text when cells have line breaks or run long, Chips when a few
// values repeat. Only plain Text columns are, and never dismissed ones: those are kept by name, like hidden
// columns, in the view.

const SUGGEST_SAMPLE = 400
// Chips: at most this many different values (or list parts), each this short, and each used three times on average.
const CHIP_VALUES = 12
const CHIP_LENGTH = 40
// Long text: this share of the filled cells has a line break or is longer than LONG_LENGTH.
const LONG_SHARE = 0.2
const LONG_LENGTH = 120
let suggestions = []
let suggestTimer
// The open Review suggestions dialog: { rows } (see reviewRows), or null.
const reviewing = ref(null)

/** Work suggestions out again soon: the data or a column changed. */
function suggestLater() {
  clearTimeout(suggestTimer)
  suggestTimer = setTimeout(findSuggestions, 300)
}

// As types.js suggest asks of a type: about 90% of the filled cells.
const most = (n, of) => of >= 3 && n >= of * 0.9 - 1e-9

/** The type a Text column's filled cells (a sample) suggest, as an entry, or null. */
function suggestType(texts) {
  if (texts.length < 3) return null
  const found = types.suggest(texts)
  if (found) return found.field
  if (most(texts.filter(isEmailText).length, texts.length)) return { type: 'email' }
  if (most(texts.filter((t) => linkOf(t)).length, texts.length)) return { type: 'url' }
  if (texts.filter((t) => t.includes('\n') || t.length > LONG_LENGTH).length >= texts.length * LONG_SHARE) return { type: 'longtext' }
  const multi = looksMulti(texts)
  const values = new Map()
  for (const t of texts) for (const v of chipParts(t, multi)) values.set(chipKey(v), v)
  const short = [...values.values()].every((v) => v.length <= CHIP_LENGTH)
  if (texts.length >= 6 && short && values.size >= 1 && values.size <= CHIP_VALUES && values.size * 3 <= texts.length)
    return { type: 'chips', multi, open: true, options: [] }
  return null
}

/** Each Text column that looks typed, as { field, title, type }; the toolbar gets their count. */
function findSuggestions() {
  clearTimeout(suggestTimer)
  if (!table || !ready) return
  const rows = table.rowManager.rows
  const step = Math.max(1, rows.length / SUGGEST_SAMPLE)
  const sample = []
  for (let i = 0; i < rows.length; i += step) sample.push(rows[Math.floor(i)].data)
  suggestions = csvFields()
    .filter((f) => typeName(f) === 'text' && !dismissed.has(titles.get(f)))
    .map((field) => {
      const type = suggestType(sample.map((d) => String(d[field] ?? '')).filter((t) => t.trim()))
      return type && { field, title: titles.get(field), type }
    })
    .filter(Boolean)
  emit('suggestions', suggestions.length)
  if (reviewing.value) reviewing.value = suggestions.length ? { rows: reviewRows() } : null
}

/** For the dialog, each suggestion over every row: how many filled cells read in it, how many would be flagged, and a cell before and after. */
function reviewRows() {
  return suggestions.map(({ field, title, type }) => {
    const texts = table.rowManager.rows.map((r) => String(r.data[field] ?? '')).filter((t) => t.trim())
    const filled = texts.length
    const row = (matched, sample) => ({ field, title, type, label: types.describe(type), filled, matched, flagged: filled - matched, sample })
    if (!types.kindOf(type)) {
      // Text types leave the cells as they are; Email and URL flag what isn't an address or a link.
      const fits = type.type === 'email' ? texts.filter(isEmailText) : type.type === 'url' ? texts.filter((t) => linkOf(t)) : texts
      return row(fits.length, [fits[0] ?? '', fits[0] ?? ''])
    }
    const { changes, bad } = conversion(field, type)
    const first = texts.find((t) => types.read(t, type) !== null)
    return row(filled - bad.length, changes[0] ? [changes[0].from, changes[0].to] : [first ?? '', first ?? ''])
  })
}

function reviewSuggestions() {
  findSuggestions()
  if (suggestions.length) reviewing.value = { rows: reviewRows() }
}

/** Apply some of the suggestions (all of them as one step in the history). */
function applySuggestions(fields) {
  applyTypes(suggestions.filter((s) => fields.includes(s.field)).map((s) => ({ field: s.field, to: s.type })))
  findSuggestions()
}

function dismissSuggestions(fields) {
  for (const f of fields) dismissed.add(titles.get(f))
  emitView()
  findSuggestions()
}

/** "Change…": the Field settings dialog, with the suggestion picked. */
function changeSuggestion(field) {
  const s = suggestions.find((x) => x.field === field)
  reviewing.value = null
  if (s) openField(table.getColumn(field), s.type)
}

/**
 * How the number-style filters (greater than…) read a column's cells and a
 * rule's value: a typed column by its type, a formula column with a format by
 * its results, a rollup in a format by its numbers. Null for text, which filter.js compares itself.
 */
function filterValues(field) {
  if (isFormula(field)) {
    const f = formulas.get(field)
    // A rollup by its numbers, values of the column it rolls up.
    if (f?.format) return { cell: (data) => rollupValue(data, field), value: (text) => types.read(text, f.format) }
    const format = f?.def.format
    if (!format) return null
    return { cell: (data) => types.resultValue(results.get(data)?.[field], format), value: (text) => types.read(text, format) }
  }
  const type = typeOf(field)
  if (isCheck(field)) {
    const check = (text) => ({ true: 1, false: 0 })[types.isChecked(text, type)] ?? null
    return { check: true, cell: (data) => check(data[field]), value: check }
  }
  return type && { cell: (data) => types.read(data[field], type), value: (text) => types.read(text, type) }
}

// --- Summary row ---------------------------------------------------------
//
// The footer under the table: Tabulator's bottom calc row, one cell per column.
// A column's cell is empty until a function is picked from its menu (summary.js);
// only columns with one get a calc, so the rest cost nothing. Tabulator works it
// out again over the rows shown whenever they change (filters, sorting, moves,
// edits, rows added or deleted); quiet writes (recompute, writeCells) and type
// changes ask for it. View-only: the footer is never part of the file.

const DATE_FORMAT = types.defaultsOf('date')

/**
 * How a column's summary reads it: { kind, format, value(data) → number | null }.
 * Typed columns by their type, with cells not in their format skipped; formula
 * columns by their results in their format (unformatted: numbers as they are,
 * dates as YYYY-MM-DD). Kind is undefined for an untyped column: its
 * number-like text (csv.js typed) is a number, as formulas and Run SQL see it.
 */
function summarySource(field) {
  if (isFormula(field)) {
    const f = formulas.get(field)
    const raw = (data) => results.get(data)?.[field]
    const number = (v) => (typeof v === 'number' ? v : null)
    // A rollup's numbers are values of the column it rolls up, in its format.
    if (f.format) return { kind: types.kindOf(f.format), format: f.format, value: (data) => number(raw(data)) }
    const format = f.def.format ?? (f.type === 'date' ? DATE_FORMAT : null)
    if (format) return { kind: types.kindOf(format), format, value: (data) => types.resultValue(raw(data), format) }
    return { kind: f.type === 'number' ? 'number' : null, format: null, value: (data) => number(raw(data)) }
  }
  const type = typeOf(field)
  if (type) {
    const value = (data) => (types.problem(data[field], type) ? null : types.read(data[field], type))
    return { kind: types.kindOf(type), format: type, value }
  }
  const value = (data) => {
    const v = typed(String(data[field] ?? ''))
    return typeof v === 'number' ? v : null
  }
  return { kind: undefined, format: null, value }
}

/** A column's function, when it still applies to the column: a type change can take Sum away. */
function summaryFn(field) {
  const fn = summaries.get(titles.get(field))
  if (!fn || !titles.has(field)) return null
  const { kind } = summarySource(field)
  return kind === undefined || summary.summariesFor(kind).some((s) => s.value === fn) ? fn : null
}

/** The calc for a column: its summary over the rows shown (rows are their data), as text. */
const summaryCalc = (field) => (values, rows) => {
  const fn = summaryFn(field)
  if (!fn) return ''
  const { value, format } = summarySource(field)
  return summary.summarize(fn, values.map((v) => String(v ?? '')), (i) => value(rows[i]), format)
}

/**
 * A summary cell: the function's name, muted, then the result. Built as text.
 * The result comes first in the DOM: in a narrow column the name wraps out of
 * sight (see .summary), leaving the result, and the title still has both.
 */
function summaryNode(field, text) {
  const fn = summaryFn(field)
  if (!fn || text === '' || text == null) return ''
  const label = document.createElement('span')
  label.className = 'summary-label'
  label.textContent = summary.summaryOf(fn).short
  const value = document.createElement('span')
  value.className = 'summary-value'
  value.textContent = text
  const node = document.createElement('span')
  node.className = 'summary'
  node.title = `${summary.summaryOf(fn).label}: ${text}`
  node.append(value, label)
  return node
}

/** Give a column (Tabulator's own) a calc when it has a summary, or take it away. */
function setCalc(col) {
  const calcs = table.modules.columnCalcs
  calcs.botCalcs = calcs.botCalcs.filter((c) => c !== col)
  delete col.modules.columnCalcs
  const field = col.getField()
  col.definition.bottomCalc = summaries.has(titles.get(field)) ? summaryCalc(field) : undefined
  if (col.definition.bottomCalc) calcs.initializeColumn(col)
}

function setSummary(field, fn) {
  const col = table?.getColumn(field)
  if (!col) return
  const title = titles.get(field)
  if (fn) summaries.set(title, fn)
  else summaries.delete(title)
  setCalc(col._column)
  table.recalc()
  // Grouped, each group's summary row comes and goes with the groups' rows.
  regroup()
  // Room for the result, as for the cells; a column the user sized keeps its width.
  if (!col._column.widthFixed) refit(col)
  emitView()
}

/** The menu a summary cell opens: None, the counts, and for columns of values the rest. */
function summaryMenu(field) {
  const src = summarySource(field)
  // An untyped column offers Sum and the rest once any cell is number-like.
  const kind = src.kind !== undefined ? src.kind : table.rowManager.rows.some((r) => src.value(r.data) !== null) ? 'number' : null
  const current = summaryFn(field)
  const item = (label, fn) => ({ label: checkLabel(label, current === fn), action: () => setSummary(field, fn) })
  const items = [item('None', null), { separator: true }]
  // The counts, then the functions over values.
  const list = summary.summariesFor(kind)
  for (const s of list) {
    if (s === list.find((x) => x.kinds)) items.push({ separator: true })
    items.push(item(s.label, s.value))
  }
  return items
}

/** A click on a column's summary cell opens its menu. */
function onSummaryClick(e) {
  const el = e.target.closest?.('.tabulator-cell')
  const cell = el && table?.modules.columnCalcs.botRow?.cells.find((c) => c.element === el)
  const field = cell?.column.getField()
  if (!titles.has(field)) return
  table.modules.menu.loadMenu(e, cell.column, summaryMenu(field))
}

// --- Column cleanup ------------------------------------------------------
//
// One-shot actions from a file column's Clean up menu (cleanup.js), and Remove
// duplicate rows. Each rewrites the file's cells in every row, filtered out or
// not, as one step in the history; the CSV follows through toRows. Typed and
// chip checks, chip colors and formulas follow the new text.

// Most columns one split may add.
const SPLIT_LIMIT = 50

/** Focus the grid, so ⌘Z reaches it straight after an action; after the dialog that asked for it has closed and put focus back. */
const focusGrid = () => setTimeout(() => table?.rowManager.element.focus({ preventScroll: true }))

/** After a column's cells were rewritten (or put back): chip colors, and its width fitted to the new text. */
function cleaned(field) {
  chipColorCache.delete(field)
  redraw(table.getColumn(field))
}

/** Rewrite each cell of a column with fn(text), top to bottom in file order, as one undoable step. */
function rewrite(field, fn) {
  const col = table?.getColumn(field)
  if (!col) return
  const changes = []
  for (const row of table.rowManager.rows) {
    const from = String(row.data[field] ?? '')
    const to = fn(from)
    if (to !== from) changes.push({ row, from, to })
  }
  focusGrid()
  if (!changes.length) return
  writeCells(field, changes, 'to')
  cleaned(field)
  table.modules.history.action('cleanup', col._column, { field, changes })
  emit('change')
}

/** Empty (or blank) cells take the text of the nearest filled cell above, in file order. */
function fillDown(field) {
  let above = ''
  rewrite(field, (text) => (text.trim() ? (above = text) : above || text))
}

/**
 * Reorder the file's rows (all of them, filtered out or not) by a column, as one undoable step (rowOrder). By the
 * view sort's comparators: a typed column's by value with marked cells after, text in its collation; empty cells
 * last either way, and ties keep their order. A view sort would hide the new order, so it is cleared.
 */
function sortFile(field, dir) {
  const type = typeOf(field)
  const sign = dir === 'desc' ? -1 : 1
  const text = (row) => String(row.data[field] ?? '')
  // As Tabulator applies dir to a sorter: types.compare keeps unreadable and empty cells last in both directions.
  const by = type
    ? (a, b) => sign * types.compare(text(a), text(b), type, dir)
    : (a, b) => (!text(a) || !text(b) ? !text(a) - !text(b) : sign * collator.compare(text(a), text(b)))
  const rows = table.rowManager.rows
  const next = [...rows].sort(by)
  const changed = next.some((r, i) => r !== rows[i])
  const viewSorted = table.getSorters().length > 0
  focusGrid()
  if (changed) reorder(next, true)
  if (viewSorted) table.clearSort()
  const how = `${titles.get(field)}, ${dir === 'desc' ? 'descending' : 'ascending'}`
  emit('note', changed
    ? `Sorted the file by ${how}${viewSorted ? '; the table’s sort was cleared to show it' : ''}`
    : `The file is already sorted by ${how}${viewSorted ? '; the table’s sort was cleared' : ''}`)
}

function replayCleanup(data, key) {
  // Its column may be out meanwhile (a conversion to Formula).
  if (!table || !titles.has(data.field)) return
  writeCells(data.field, data.changes, key)
  cleaned(data.field)
}
HistoryModule.undoers.cleanup = (action) => replayCleanup(action.data, 'from')
HistoryModule.redoers.cleanup = (action) => replayCleanup(action.data, 'to')

/** The Clean up submenu of a file column. */
function cleanupMenu(field) {
  const rows = table.getDataCount()
  const hiddenRows = rows - table.getDataCount('active')
  const note = document.createElement('span')
  note.className = 'menu-scope'
  note.textContent = hiddenRows
    ? `Applies to all ${rows.toLocaleString()} rows, ${hiddenRows.toLocaleString()} filtered out`
    : `Applies to all ${rows.toLocaleString()} rows`
  const recase = (fn) => () => rewrite(field, fn)
  return [
    { label: note, disabled: true },
    { separator: true },
    { label: 'Trim spaces', action: () => rewrite(field, (t) => cleanup.trim(t)) },
    { label: 'Trim and collapse inner spaces', action: () => rewrite(field, (t) => cleanup.trim(t, true)) },
    {
      label: 'Change case',
      menu: [
        { label: 'UPPER CASE', action: recase(cleanup.CASES.upper) },
        { label: 'lower case', action: recase(cleanup.CASES.lower) },
        { label: 'Title Case', action: recase(cleanup.CASES.title) },
      ],
    },
    { label: 'Find and replace…', action: () => openCleanup(replacing, field) },
    { separator: true },
    { label: 'Split column…', action: () => openCleanup(splitting, field) },
    { label: 'Fill empty cells from above', action: () => fillDown(field) },
    { separator: true },
    {
      label: 'Sort CSV by this column',
      menu: [
        { label: 'Ascending', action: () => sortFile(field, 'asc') },
        { label: 'Descending', action: () => sortFile(field, 'desc') },
      ],
    },
  ]
}

function openCleanup(dialog, field) {
  dialog.value = { field, title: titles.get(field), rows: table.getDataCount() }
}

/** For the dialog: what a find and replace would do. */
function previewReplace({ find, replace, matchCase, regex }) {
  const field = replacing.value?.field
  if (!table || !titles.has(field)) return null
  const r = cleanup.replacer(find, replace, { matchCase, regex })
  if (r.error) return { error: r.error }
  let matches = 0
  let cells = 0
  const samples = []
  for (const row of table.rowManager.rows) {
    const text = String(row.data[field] ?? '')
    const n = r.count(text)
    if (!n) continue
    matches += n
    cells++
    if (samples.length < 3 && !samples.some(([t]) => t === text)) samples.push([text, r.replace(text)])
  }
  return { matches, cells, samples }
}

function saveReplace({ find, replace, matchCase, regex }) {
  const r = cleanup.replacer(find, replace, { matchCase, regex })
  if (!r.error) rewrite(replacing.value.field, r.replace)
}

/** Names the parts of a split get: "Name 1", "Name 2"…, or without a header row the letters they will have. */
function splitNames(field, count) {
  if (props.doc.header) return cleanup.partNames(titles.get(field), count, titles.values())
  const at = csvFields().indexOf(field)
  return Array.from({ length: count }, (_, i) => letters(at + 1 + i))
}

/** For the dialog: how many columns a split makes, their names and a few cells split. */
function previewSplit({ separator, trim }) {
  const field = splitting.value?.field
  if (!table || !titles.has(field)) return null
  let count = 0
  const samples = []
  for (const row of table.rowManager.rows) {
    const text = String(row.data[field] ?? '')
    const parts = cleanup.splitParts(text, separator, trim)
    count = Math.max(count, parts.length)
    if (parts.length > 1 && samples.length < 3 && !samples.some(([t]) => t === text)) samples.push([text, parts])
  }
  return { count, names: count > 1 && count <= SPLIT_LIMIT ? splitNames(field, count) : [], samples }
}

/** Put each row's parts of field's cells into the new columns' fields, then add the columns right of it. */
async function addSplit(field, fields, { separator, trim }) {
  for (const row of table.rowManager.rows) {
    const parts = cleanup.splitParts(String(row.data[field] ?? ''), separator, trim)
    fields.forEach((f, i) => (row.data[f] = parts[i] ?? ''))
  }
  let anchor = table.getColumn(field)
  for (const f of fields) anchor = await table.addColumn(column(f), false, anchor)
  columnsChanged()
  // Without a header row they were named just now, after they were sized.
  if (!props.doc.header) for (const f of fields) refit(table.getColumn(f))
}

/** Take a split's columns out again. */
async function removeSplit(field, fields) {
  const gone = fields.map((f) => titles.get(f))
  if (gone.includes(frozenTo)) frozenTo = titles.get(field)
  for (const f of fields) {
    await table.getColumn(f)?.delete()
    titles.delete(f)
    for (const row of table.rowManager.rows) delete row.data[f]
  }
  if (props.doc.header) {
    for (const title of gone) {
      for (const set of [hidden, dismissed]) set.delete(title)
      for (const map of [kinds, widths, summaries]) map.delete(title)
    }
  }
  columnsChanged(gone)
}

/** After file columns were added or removed: names, freezing, counts, the view, the file and formulas. */
function columnsChanged(deleted = []) {
  relabel(deleted)
  applyFreeze()
  report()
  emitColumns()
  emitView()
  emit('change')
  refreshFormulas()
}

async function saveSplit(options) {
  const field = splitting.value?.field
  const { count } = previewSplit(options)
  if (count < 2 || count > SPLIT_LIMIT) return
  const names = splitNames(field, count)
  // Without a header row, relabel gives them their letters.
  const fields = names.map((name) => addTitle(props.doc.header ? name : ''))
  await addSplit(field, fields, options)
  table.modules.history.action('split', table.getColumn(field)._column, { field, fields, names, options })
  focusGrid()
}

// Undoing a split takes its columns out; redoing adds them back, under the same fields and names.
HistoryModule.undoers.split = ({ data }) => titles.has(data.field) && removeSplit(data.field, data.fields)
HistoryModule.redoers.split = ({ data }) => {
  if (!titles.has(data.field)) return
  data.fields.forEach((f, i) => titles.set(f, data.names[i]))
  addSplit(data.field, data.fields, data.options)
}

/** Rows that repeat an earlier row exactly in every file column, in file order. */
function duplicateRows() {
  const fields = csvFields()
  const rows = table.rowManager.rows
  return cleanup.duplicates(rows.map((r) => fields.map((f) => String(r.data[f] ?? '')))).map((i) => rows[i])
}

function openDedupe() {
  deduping.value = { count: duplicateRows().length, rows: table.getDataCount() }
}

/**
 * Give the table this set of rows and redraw. Rows taken out are kept whole
 * (cells, history), so an undo puts the same rows back, check marks aside.
 */
function setRows(next) {
  const rm = table.rowManager
  const kept = new Set(next)
  const removed = rm.rows.filter((row) => !kept.has(row))
  for (const row of removed) checked.delete(row)
  if (removed.includes(lastChecked)) lastChecked = null
  // Their check marks are drawn on them, and they keep their elements for an undo.
  paintChecked(removed)
  // A selection is kept by position, so it would land on other rows.
  deselect()
  rm.rows = next
  rm.refreshActiveData(undefined, false, true)
  fitRowHeader()
  report()
  syncChecked()
  recolorChips()
  emit('change')
}

function removeDuplicates() {
  const rows = table.rowManager.rows
  const dups = duplicateRows()
  if (!dups.length) return
  const gone = new Set(dups)
  // Where each was, in file order, for an undo.
  const removed = dups.map((row) => ({ row, index: rows.indexOf(row) }))
  table.modules.history.action('dedupe', table.getColumn(csvFields()[0])._column, { removed })
  setRows(rows.filter((r) => !gone.has(r)))
  focusGrid()
}

HistoryModule.undoers.dedupe = ({ data }) => {
  const next = [...table.rowManager.rows]
  for (const { row, index } of data.removed) next.splice(index, 0, row)
  setRows(next)
}
HistoryModule.redoers.dedupe = ({ data }) => {
  const gone = new Set(data.removed.map((r) => r.row))
  setRows(table.rowManager.rows.filter((r) => !gone.has(r)))
}

// --- Freezing and moving -------------------------------------------------

/** Undo a frozen column's sticky placement; Tabulator only ever adds it. */
function unstick(el) {
  if (!el) return
  el.style.position = ''
  el.style.left = ''
  el.classList.remove('tabulator-frozen', 'tabulator-frozen-left')
}

/**
 * Freeze the columns up to frozenTo and unfreeze the rest. Done in place on the
 * built columns: rebuilding them would lose the undo history, and a column that
 * is frozen when it is built can never be dragged.
 */
function applyFreeze() {
  const fields = fieldsInOrder()
  const last = fields.findIndex((f) => titles.get(f) === frozenTo)
  fields.forEach((field, i) => {
    const c = table.getColumn(field)._column
    c.definition.frozen = i <= last
    if (i > last && c.modules.frozen) {
      delete c.modules.frozen
      unstick(c.getElement())
      for (const cell of c.cells) unstick(cell.element)
    }
  })
  table.modules.frozenColumns.reinitializeColumns()
  // Resize handles are made sticky only when created for a frozen column, but Tabulator still
  // gives frozen ones their sticky offset (on any resize or add), which pushed a handle that was
  // never made sticky that far off its edge: frozen columns couldn't be resized again.
  // A column added among the frozen ones is unfrozen until here, and Tabulator freezes those after
  // it to the right meanwhile; their `right` stays behind. Nothing here freezes to the right.
  const resize = table.modules.resizeColumns
  for (const c of table.columnManager.columns) {
    const parts = [c, ...c.cells]
    for (const x of parts) if (x.element) x.element.style.right = ''
    if (!c.visible) continue
    for (const el of parts.map((x) => x.modules.resize?.handleEl).filter(Boolean)) {
      el.style.position = c.modules.frozen ? 'sticky' : ''
      el.style.right = ''
      if (!c.modules.frozen) el.style.left = el.style.zIndex = ''
    }
    if (c.modules.frozen) resize.reinitializeColumn(c)
  }
}

function setFreeze(title) {
  frozenTo = title
  applyFreeze()
  emitView()
}

/** Move a column so it ends up at index among the data columns. */
function moveTo(col, index) {
  const others = table.columnManager.columnsByIndex.filter((c) => c !== col && titles.has(c.getField()))
  if (others[index]) table.columnManager.moveColumn(col, others[index], false)
  else if (others.length) table.columnManager.moveColumn(col, others.at(-1), true)
}

// A move is undone like an edit: by moving the column back to where it was. By field: a column deleted
// and put back since is a new one.
let replaying = false
function replayMove(field, index) {
  const col = table.columnManager.getColumnByField(field)
  if (!col || !titles.has(field)) return
  replaying = true
  moveTo(col, index)
  replaying = false
}
HistoryModule.undoers.columnMove = (action) => replayMove(action.component.getField(), action.data.from)
HistoryModule.redoers.columnMove = (action) => replayMove(action.component.getField(), action.data.to)

/** After a column was dragged, or its move undone or redone. The CSV follows the new order. */
function columnMoved(col) {
  const field = col.getField()
  const from = order.indexOf(field)
  const to = fieldsInOrder().indexOf(field)
  // Dropped back where it started.
  if (from === to) return
  // In a linked table the first file column stays first: a move that changes it goes back.
  if (!replaying && linked() && csvFields()[0] !== order.find((f) => !isFormula(f))) {
    replaying = true
    moveTo(col, from)
    replaying = false
    return emit('note', FIRST_STAYS)
  }
  if (!replaying) table.modules.history.action('columnMove', col._column, { from, to })
  // Moves stay on their side of the freeze line, but the last frozen column may have changed.
  if (frozenTo !== null) {
    const last = fieldsInOrder().findLast((f) => table.getColumn(f)._column.modules.frozen)
    frozenTo = last ? titles.get(last) : null
  }
  // Formula columns aren't in the file: moving one, or a column past one, leaves it as it was.
  const before = order.filter((f) => !isFormula(f))
  const csvMoved = csvFields().some((f, i) => f !== before[i])
  if (csvMoved) relabel()
  applyFreeze()
  emitColumns()
  emitView()
  if (!csvMoved) return
  emit('change')
  if (!props.doc.header) refreshFormulas()
}

/** A menu label with a checkbox, for on/off items. */
function checkLabel(text, on) {
  const label = document.createElement('span')
  label.className = 'menu-check'
  const box = document.createElement('span')
  box.className = on ? 'box on' : 'box'
  if (on) box.innerHTML = icon('check')
  label.append(box, text)
  return label
}

/** Items with a submenu get a chevron on the right, centered like the rest of the row (Tabulator's own arrow is hidden). */
function withArrows(items) {
  return items.map((item) => {
    if (!item.menu) return item
    const label = document.createElement('span')
    label.className = 'menu-sub'
    const text = document.createElement('span')
    text.append(item.label)
    label.append(text)
    label.insertAdjacentHTML('beforeend', icon('chevron-right', 'menu-arrow'))
    return { ...item, label, menu: withArrows(item.menu) }
  })
}

/**
 * Group by this column: a level after the others (the only one when not grouped), or, checked when it is one
 * already, that level taken out. Off when all the levels are used.
 */
function groupItem(field) {
  const levels = grouping.map(({ field: f, dir }) => ({ field: f, dir }))
  const on = levels.some((g) => g.field === field)
  return {
    label: checkLabel('Group by this column', on),
    disabled: !on && levels.length >= GROUP_LEVELS,
    action: () => setGroups(on ? levels.filter((g) => g.field !== field) : [...levels, { field, dir: 'asc' }]),
  }
}

/**
 * A column's header menu: Edit field… (the Field settings dialog, with the type on the right), Hide,
 * Clean up (file columns), Group by, Freeze, Insert and Delete.
 */
function headerMenu(e, col) {
  const field = col.getField()
  const title = titles.get(field)
  const type = typeName(field)
  const edit = document.createElement('span')
  edit.className = 'menu-note'
  const note = document.createElement('span')
  note.className = 'note'
  note.insertAdjacentHTML('afterbegin', icon(`type-${type}`))
  note.append(types.typeLabel(type))
  edit.append('Edit field…', note)
  return withArrows([
    { label: edit, action: () => openField(col) },
    { label: 'Hide column', action: () => setColumnVisible(field, false) },
    ...(isFixed(field) ? [] : [{ separator: true }, { label: 'Clean up', menu: cleanupMenu(field) }]),
    { separator: true },
    groupItem(field),
    {
      label: checkLabel('Freeze up to here', title === frozenTo),
      action: () => setFreeze(title === frozenTo ? null : title),
    },
    ...(frozenTo !== null && title !== frozenTo ? [{ label: 'Unfreeze columns', action: () => setFreeze(null) }] : []),
    { separator: true },
    {
      label: 'Insert',
      menu: [
        { label: 'Column left', action: () => insertColumn(col, true) },
        { label: 'Column right', action: () => insertColumn(col, false) },
        { label: 'Formula column…', action: () => newFormula(col) },
        { label: 'Button column…', action: () => newFormula(col, 'Button', 'button') },
      ],
    },
    { separator: true },
    { label: isButton(field) ? 'Delete button column' : isFormula(field) ? 'Delete formula column' : 'Delete column', action: () => deleteColumn(col) },
  ])
}

// --- Rows ----------------------------------------------------------------

/**
 * The rows a right-click acts on: the checked ones if it landed on one of them,
 * else the selected ones if it landed inside the selection.
 */
function targetRows(row) {
  if (checked.has(row._getSelf())) return viewRows().filter((r) => checked.has(r)).map((r) => r.getComponent())
  const selected = table.getRanges().flatMap((r) => r.getRows())
  return selected.includes(row) ? [...new Set(selected)] : [row]
}

const multiChips = (field) => isChips(field) && settingsOf(field).multi

/**
 * The filters that keep rows whose cell reads as this one, as filter.js compares them: its text exactly
 * ('is' ignores case; typed cells and formula results are compared as the text they show, and a single-select
 * chips cell as its one chip), 'is empty' for a blank cell, and for a multi-select chips cell one 'has' per
 * chip (rows that have all of them, each as a whole chip).
 */
function cellFilters(cell) {
  const field = cell.column.getField()
  const text = String(cell.getValue() ?? '')
  const check = isCheck(field) ? types.isChecked(text, typeOf(field)) : null
  if (check !== null) return [{ field, op: check ? 'checked' : 'unchecked', value: '' }]
  if (!text.trim()) return [{ field, op: 'empty', value: '' }]
  if (multiChips(field)) return chipParts(text, true).map((value) => ({ field, op: 'has', value }))
  return [{ field, op: 'is', value: text }]
}

function rowMenu(e, row) {
  const n = targetRows(row).length
  // Only for one cell, the one right-clicked: not a range, nor the gutter.
  const cells = selectedCells()?.flat() ?? []
  const cell = cells.length === 1 && cells[0].getElement().contains(e.target) ? cells[0] : null
  return [
    { label: 'Expand row', action: () => emit('open', row._getSelf()) },
    ...(cell ? [{ label: 'Filter this value', action: () => emit('filter', cellFilters(cell)) }] : []),
    { separator: true },
    ...clipboardItems(),
    { label: 'Insert row above', action: () => insertRow(row, true) },
    { label: 'Insert row below', action: () => insertRow(row, false) },
    { label: 'Add row', action: addRow },
    { separator: true },
    { label: n > 1 ? `Delete ${n} rows` : 'Delete row', action: () => deleteRows(targetRows(row)) },
    { separator: true },
    { label: 'Remove duplicate rows…', action: openDedupe },
  ]
}

/** n empty rows to add, each Auto-number column numbered on from its largest (see Auto-number). */
function blankRows(n = 1) {
  const fields = csvFields()
  const next = new Map(fields.filter(isAuto).map((f) => [f, nextNumber(f)]))
  return Array.from({ length: n }, (_, i) => Object.fromEntries(fields.map((f) => [f, next.has(f) ? String(next.get(f) + i) : ''])))
}
const blankRow = () => blankRows()[0]

/** Sorted, the row opens in the row popup to fill in: its first edit in the grid would sort it away. A filter doesn't hide it (it isn't pinned, and edits don't re-run filters). */
async function insertRow(row, above) {
  // Grouped, with its neighbor's group values: it stays next to it.
  const added = await table.addRow({ ...blankRow(), ...groupValuesOf(row._getSelf()) }, above, row)
  if (sorted) emit('open', added._getSelf())
}

/** Tabulator records one history step per deleted row; several go back as one ⌘Z. */
async function deleteRows(rows) {
  const history = table.modules.history
  // Picked out by identity: a deleted row's earlier cell edits leave the history too.
  const before = new Set(history.history)
  await table.deleteRow(rows)
  const steps = history.history.filter((action) => !before.has(action))
  if (steps.length < 2) return
  history.history = history.history.filter((action) => before.has(action))
  history.index = history.history.length - 1
  history.action('rowsDelete', steps[0].component, { steps })
}

// Undone last row first, so each goes back next to the row that was before it.
HistoryModule.undoers.rowsDelete = function (action) {
  for (const step of [...action.data.steps].reverse()) HistoryModule.undoers.rowDelete.call(this, step)
}
HistoryModule.redoers.rowsDelete = function (action) {
  for (const step of action.data.steps) HistoryModule.redoers.rowDelete.call(this, step)
}

// --- Clipboard -----------------------------------------------------------
//
// Copy, cut and paste work on the selected range as a tab-separated block, the way Excel and Sheets
// write and read the clipboard (csv.js tsvField, parseTsv); Tabulator's own clipboard is off. A paste
// bigger than the table asks to add the columns and rows it needs (PasteDialog), and leaves the rest
// out when told not to; one value pasted onto several selected cells fills them all. Pasted text is
// read as typing it would be (pastedText). Formula and hidden columns are skipped: a block lands on
// the visible file columns. Each paste, fill, cut or clear is one 'paste' step ⌘Z undoes, the rows and
// columns it added with it.

// The open "Wider paste" or "Taller paste" question: { kind, count, resolve }, or null.
const pasteAsk = ref(null)
let pasting = false
// The text the copy event being raised puts on the clipboard (see writeClipboard), else null.
let clipText = null

const visibleFields = () => table.columnManager.getVisibleColumnsByIndex().map((c) => c.getField()).filter((f) => titles.has(f))
const displayRows = () => table.rowManager.getDisplayRows().filter((r) => r.type === 'row')
const writable = (field) => titles.has(field) && !isFixed(field)
const cellsText = (n) => `${n.toLocaleString()} ${n === 1 ? 'cell' : 'cells'}`

/** The selected cells (Tabulator's own), row by row in the order shown; null with nothing selected. */
function selectedCells() {
  const ranges = table?.modules.selectRange
  if (!ready || !ranges?.getActiveCell()) return null
  return ranges.activeRange.getCells(true).map((cells) => cells.filter((c) => titles.has(c.column.getField())))
}

/** Put text on the clipboard. In a key press or menu click; execCommand raises a copy event, which onCopyEvent fills. */
function writeClipboard(text) {
  clipText = text
  // Chrome raises no copy event with nothing selected.
  const sel = window.getSelection()
  const range = document.createRange()
  range.selectNodeContents(table.rowManager.element)
  sel.removeAllRanges()
  sel.addRange(range)
  try {
    document.execCommand('copy')
  } catch {}
  sel.removeAllRanges()
  // No copy event came.
  if (clipText !== null) navigator.clipboard?.writeText(text).catch(() => {})
  clipText = null
}

function onCopyEvent(e) {
  if (clipText === null) return
  e.preventDefault()
  e.clipboardData.setData('text/plain', clipText)
  clipText = null
}

/**
 * The rows a copy takes instead of the selected cells, as a right-click takes them (see targetRows): the checked
 * rows shown, in the order shown, when the active cell is in one of them or nothing is selected; else null.
 */
function checkedToCopy() {
  if (!checked.size || !ready) return null
  const active = table.modules.selectRange?.getActiveCell()
  if (active && !checked.has(active.row)) return null
  const rows = viewRows().filter((r) => checked.has(r))
  return rows.length ? rows : null
}

/**
 * Copy the selection as a tab-separated block; with cut, then clear it (one ⌘Z). A copy with rows checked
 * takes those rows whole (see checkedToCopy): every visible column, as the cells show them. Cut stays with the cells.
 */
function copySelection(cut = false) {
  const rows = cut ? null : checkedToCopy()
  if (rows) {
    const fields = visibleFields()
    writeClipboard(rows.map((r) => fields.map((f) => tsvField(r.data[f])).join('\t')).join('\n'))
    return emit('note', `Copied ${rows.length.toLocaleString()} ${rows.length === 1 ? 'row' : 'rows'}`)
  }
  const cells = selectedCells()
  if (!cells?.length) return
  writeClipboard(cells.map((row) => row.map((c) => tsvField(c.getValue())).join('\t')).join('\n'))
  const n = cells.flat().length
  if (!cut) return emit('note', `Copied ${cellsText(n)}`)
  const cleared = clearSelection(true)
  // Formula and Auto-number cells are copied but stay.
  emit('note', cleared ? `Cut ${cellsText(cleared)}` : `Copied ${cellsText(n)}: these cells can’t be cut`)
}

/**
 * Write texts into cells, [{ row, field, text }], quietly (no history of their own); formulas, sorting
 * and summaries follow. Returns the rows changed as [{ row, from, to }], each a field → text map.
 */
function writeRows(writes) {
  const byRow = new Map()
  for (const { row, field, text } of writes) {
    const was = String(row.data[field] ?? '')
    if (was === text) continue
    if (!byRow.has(row)) byRow.set(row, { row, from: {}, to: {} })
    byRow.get(row).from[field] = was
    byRow.get(row).to[field] = text
  }
  const changes = [...byRow.values()]
  for (const c of changes) c.row.updateData(c.to)
  if (changes.length && props.lines > 1) table.rowManager.normalizeHeight(true)
  return changes
}

/** Keep cell changes, rows added (their rowAdd steps) and columns added as one 'paste' step. */
function recordPaste(component, changes, steps = [], columns = []) {
  if (changes.length || steps.length || columns.length) table.modules.history.action('paste', component, { changes, steps, columns })
}

/** Empty the selected file cells (Delete, Clear cells, a cut), one ⌘Z; how many were in the selection. */
function clearSelection(quiet = false) {
  const cells = (selectedCells() ?? []).flat().filter((c) => writable(c.column.getField()))
  const changes = writeRows(cells.map((c) => ({ row: c.row, field: c.column.getField(), text: '' })))
  if (cells.length) recordPaste(cells[0].column, changes)
  const n = changes.reduce((sum, c) => sum + Object.keys(c.to).length, 0)
  if (!quiet && n > 1) emit('note', `Cleared ${cellsText(n)}`)
  return cells.length
}

/**
 * Pasted text as typing it into the column would leave it: a typed column's in its format (text it
 * can't read is kept, and flagged), a chips column's values tidied, an option in its spelling.
 * Null when the column refuses it, as its editor does: a value that isn't an option, new values not allowed.
 */
function pastedText(field, text) {
  const link = pairOf(field)
  if (link) return joinLinks(linkParts(link, text))
  const type = typeOf(field)
  if (type) {
    const r = types.normalize(text, type)
    return r.error ? text : r.text
  }
  if (!isChips(field)) return text
  const { multi, open } = settingsOf(field)
  const parts = chipParts(text, multi)
  if (open) return multi ? joinParts(parts) : text
  const known = new Map(savedOptions(table, field).map((o) => [chipKey(o.name), o.name]))
  const resolved = parts.map((p) => known.get(chipKey(p)))
  if (resolved.includes(undefined)) return null
  return multi ? joinParts(resolved) : (resolved[0] ?? '')
}

/**
 * Pasted text as a link cell's values: one per line, in the other table's spelling where it has the name in another
 * case. A single line of commas ("Dune, Emma", as a lookup or a chips cell copies) is several values when every part
 * names a row; else it is one name.
 */
function linkParts(link, text) {
  const ids = new Map(props.links.ids(link.table).map((v) => [chipKey(v), v]))
  let values = linkValues(text)
  const parts = values.length === 1 ? chipParts(values[0], true) : []
  if (parts.length > 1 && parts.every((p) => ids.has(chipKey(p)))) values = parts
  return [...new Set(values.map((v) => ids.get(chipKey(v)) ?? v))]
}
/** Rows a paste of link cells (writes: [{ field, text }]) names that the other tables don't have yet, made now. */
function makeLinked(writes) {
  const out = []
  for (const { field, text } of writes) {
    const link = pairOf(field)
    if (link) out.push(...props.links.ensure(link.table, linkValues(text)))
  }
  return out
}

/** Ask about a paste bigger than the table: 'add', 'skip', or null (Escape: no paste). */
const askPaste = (kind, count) => new Promise((resolve) => (pasteAsk.value = { kind, count, resolve }))
function answerPaste(answer) {
  const ask = pasteAsk.value
  pasteAsk.value = null
  ask?.resolve(answer)
}

/** A paste with the grid focused, not into an editor. */
function onPaste(e) {
  if (!table || !ready || e.target.closest?.('input, textarea, [contenteditable="true"]')) return
  const text = e.clipboardData?.getData('text/plain')
  if (!text) return
  e.preventDefault()
  pasteText(text)
}

async function pasteFromMenu() {
  let text
  try {
    text = await navigator.clipboard.readText()
  } catch {
    return emit('note', 'Can’t read the clipboard from the menu here: press ⌘V instead')
  }
  if (text) pasteText(text)
}

/** Paste a tab-separated block at the selection's top-left cell; see Clipboard. */
async function pasteText(text) {
  if (!table || !ready || pasting) return
  const data = parseTsv(text)
  if (!data?.length) return
  const ranges = table.modules.selectRange
  const rows = displayRows()
  const range = ranges?.activeRange
  // The "nothing selected" range has no column. An empty table takes a paste at its first column.
  const selected = !!range && range.start.col !== undefined && (!rows.length || !!ranges.getActiveCell())
  if (!selected && rows.length) return
  if (selected && data.length === 1 && data[0].length === 1) {
    const cells = selectedCells()?.flat() ?? []
    if (cells.length > 1) return fill(cells, data[0][0])
  }
  const shown = visibleFields()
  const start = (selected ? range.getColumns().map((c) => c.getField()).find((f) => titles.has(f)) : null) ?? shown[0]
  if (!start) return
  const fields = shown.slice(shown.indexOf(start)).filter(writable)
  const below = rows.slice(selected && rows.length ? range.rect.top : 0)
  const width = Math.max(...data.map((r) => r.length))
  const wider = width - fields.length
  const taller = data.length - below.length
  pasting = true
  try {
    const addColumns = wider > 0 ? await askPaste('columns', wider) : 'skip'
    if (!addColumns) return
    const addRows = taller > 0 ? await askPaste('rows', taller) : 'skip'
    if (!addRows || !table) return
    const history = table.modules.history
    const before = new Set(history.history)
    // New Text columns at the right end, named as "+" names them; their cells come in with them.
    const added = []
    if (addColumns === 'add') {
      for (let i = 0; i < wider; i++) added.push(addTitle(props.doc.header ? nextColumnName() : ''))
      for (const row of table.rowManager.rows) for (const f of added) row.data[f] = ''
    }
    const targets = [...fields, ...added]
    let count = 0
    let refused = 0
    const writes = []
    const fresh = []
    data.forEach((line, i) => {
      const row = below[i]
      if (!row && addRows !== 'add') return
      const cells = {}
      line.slice(0, targets.length).forEach((raw, j) => {
        const text = pastedText(targets[j], raw)
        if (text === null) return refused++
        count++
        if (row && added.includes(targets[j])) row.data[targets[j]] = text
        else if (row) writes.push({ row, field: targets[j], text })
        else cells[targets[j]] = text
      })
      if (!row) fresh.push(cells)
    })
    let last = fieldsInOrder().at(-1)
    for (const f of added) {
      await table.addColumn(column(f), false, last)
      last = f
    }
    if (added.length) {
      columnsChanged()
      for (const f of added) {
        refit(table.getColumn(f))
        startWide(table.getColumn(f))
      }
    }
    // At the end of the file, as + Add row adds them.
    const blanks = blankRows(fresh.length)
    const created = makeLinked([...writes, ...fresh.flatMap((cells) => Object.entries(cells).map(([field, text]) => ({ field, text })))])
    const freshRows = fresh.length ? (await table.addData(fresh.map((cells, i) => ({ ...blanks[i], ...cells })), false)).map((r) => r._getSelf()) : []
    const changes = writeRows(writes)
    // The rows just added are in the history one step each: they go into the paste's.
    const steps = history.history.filter((a) => !before.has(a))
    history.history = history.history.filter((a) => before.has(a))
    history.index = history.history.length - 1
    const prior = lastStep()
    recordPaste(table.getColumn(start)._column, changes, steps, added.map((field) => ({ field, out: null })))
    keepCreated(created, prior)
    if (fresh.length) {
      fitRowHeader()
      resortSoon()
    }
    // The block selected, where it landed (adding columns resets the selection).
    const used = [...below.slice(0, data.length), ...freshRows]
    const end = targets[Math.min(width, targets.length) - 1]
    if (used.length) selectCells(used[0].getCell(targets[0]), used.at(-1).getCell(end))
    emit('note', `Pasted ${cellsText(count)}${refusedNote(refused)}`)
  } finally {
    pasting = false
    focusGrid()
  }
}

/** One value into every selected file cell, one ⌘Z. */
function fill(cells, raw) {
  const writes = []
  let refused = 0
  for (const c of cells) {
    const field = c.column.getField()
    if (!writable(field)) continue
    const text = pastedText(field, raw)
    if (text === null) refused++
    else writes.push({ row: c.row, field, text })
  }
  const created = makeLinked(writes)
  const before = lastStep()
  recordPaste(cells[0].column, writeRows(writes))
  keepCreated(created, before)
  emit('note', `Filled ${cellsText(writes.length)}${refusedNote(refused)}`)
}

// Cells a column without new values refused keep their text, as when typing.
const refusedNote = (n) => (n ? ` · ${n.toLocaleString()} not an option, skipped` : '')

// --- Checkbox and Rating cells ----------------------------------------------
//
// No editor: a click on a box toggles it, a click on a star sets the rating (the same star again clears it).
// With the grid focused, Space or Enter toggles the selected checkboxes (all on, or all off when they all are) and
// 0–9 rate the selected Rating cells (0 clears them). Delete, paste and fill work as for any cell.

/** Write cells from a click or a key, textOf(cell) → text (null to leave it): one cell as an edit, several as one step. */
function writeMarks(cells, textOf) {
  const writes = []
  for (const c of cells) {
    const field = c.column.getField()
    if (!writable(field)) continue
    const text = textOf(c)
    if (text !== null && text !== String(c.getValue() ?? '')) writes.push({ row: c.row, field, text })
  }
  if (writes.length === 1) writes[0].row.getCell(writes[0].field).getComponent().setValue(writes[0].text)
  else if (writes.length) recordPaste(cells[0].column, writeRows(writes))
}

/** Toggle the Checkbox cells among cells: all checked, or all unchecked when every one is checked already. */
function toggleChecks(cells) {
  const boxes = cells.filter((c) => isCheck(c.column.getField()))
  const on = boxes.every((c) => types.isChecked(c.getValue(), typeOf(c.column.getField())) === true)
  writeMarks(boxes, (c) => types.formatValue(on ? 0 : 1, typeOf(c.column.getField())))
}

/** Rate the Rating cells among cells n stars (0: none); with again, a cell that has n already is cleared. */
function rate(cells, n, again = false) {
  const stars = cells.filter((c) => isRating(c.column.getField()))
  const over = stars.filter((c) => n > typeOf(c.column.getField()).max)
  if (over.length) emit('note', `${titles.get(over[0].column.getField())} goes up to ${typeOf(over[0].column.getField()).max} stars`)
  writeMarks(stars, (c) => {
    const type = typeOf(c.column.getField())
    if (n > type.max) return null
    return !n || (again && types.read(c.getValue(), type) === n) ? '' : String(n)
  })
}

/** A click in a Checkbox or Rating cell: on its box, or on a star. Not with a modifier key, which extends the selection. */
function markClick(e, cell) {
  if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || !table || !ready) return
  if (isCheck(cell.column.getField()) && e.target.closest('.cell-check')) toggleChecks([cell])
  const star = e.target.closest('.star')
  if (star && isRating(cell.column.getField())) rate([cell], Number(star.dataset.star), true)
}

/** Space, Enter and digits on Checkbox and Rating cells, before Tabulator takes Enter to edit and typeToEdit the rest. */
function markKeys(e) {
  if (!table || !ready || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || table.modules.edit?.currentCell) return
  if (!e.target.closest?.('.tabulator-tableholder') || e.target.closest('input, textarea, select, [contenteditable="true"]')) return
  const active = table.modules.selectRange?.getActiveCell()
  if (!active) return
  const field = active.column.getField()
  const cells = selectedCells()?.flat() ?? []
  if (isCheck(field) && (e.key === ' ' || e.key === 'Enter') && !e.shiftKey) toggleChecks(cells)
  else if (isRating(field) && /^[0-9]$/.test(e.key)) rate(cells, Number(e.key))
  else return
  e.preventDefault()
  e.stopPropagation()
}

// Undone in reverse: the cells' text, then the rows it added, then its columns (kept for a redo).
HistoryModule.undoers.paste = async function ({ data }) {
  for (const c of data.changes) c.row.updateData(c.from)
  for (const step of [...data.steps].reverse()) HistoryModule.undoers.rowAdd.call(this, step)
  for (const col of [...data.columns].reverse()) if (titles.has(col.field)) col.out = await removeColumn(col.field)
}
HistoryModule.redoers.paste = async function ({ data }) {
  for (const col of data.columns) {
    if (!col.out || titles.has(col.field)) continue
    await putColumn(col.out)
    startWide(table.getColumn(col.field))
  }
  for (const step of data.steps) HistoryModule.redoers.rowAdd.call(this, step)
  for (const c of data.changes) c.row.updateData(c.to)
}

/** ⌘C and ⌘X with the grid focused, not in an editor. Pastes come as paste events (onPaste). */
function clipKeys(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || !table || !ready) return
  const key = e.key.toLowerCase()
  if ((key !== 'c' && key !== 'x') || table.modules.edit?.currentCell) return
  if (e.target.closest?.('input, textarea, [contenteditable="true"]')) return
  if (!selectedCells() && !(key === 'c' && checkedToCopy())) return
  e.preventDefault()
  e.stopPropagation()
  copySelection(key === 'x')
}

/**
 * Delete or Backspace clear the selected cells, as one step (see clearSelection): formula cells keep their results.
 * With the keys in the rows or, whole columns selected, in the header; not in an input or a button there, nor while
 * a cell is edited. Tabulator's own clearing is off: it calls its ranges' clearValues, one method shared by every
 * table on the page, so each table listens here instead.
 */
function clearKeys(e) {
  if ((e.key !== 'Delete' && e.key !== 'Backspace') || e.metaKey || e.ctrlKey || e.altKey || !table) return
  if (!e.target.closest?.('.tabulator-header, .tabulator-tableholder')) return
  if (e.target.closest('input, textarea, select, button, [contenteditable="true"]')) return
  if (table.modules.edit?.currentCell || !selectedCells()) return
  e.preventDefault()
  clearSelection()
}

/** A menu label with its shortcut on the right. */
function keyLabel(text, keys) {
  const label = document.createElement('span')
  label.className = 'menu-note'
  const note = document.createElement('span')
  note.className = 'note'
  note.textContent = keys
  label.append(text, note)
  return label
}

/** Copy, Cut, Paste and Clear cells, for the selection, at the top of the cell menu. */
function clipboardItems() {
  const cells = selectedCells()?.flat() ?? []
  if (!cells.length) return []
  const files = cells.filter((c) => writable(c.column.getField()))
  const rows = checkedToCopy()?.length
  return [
    { label: keyLabel(rows ? `Copy ${rows.toLocaleString()} ${rows === 1 ? 'row' : 'rows'}` : 'Copy', '⌘C'), action: () => copySelection() },
    { label: keyLabel('Cut', '⌘X'), disabled: !files.length, action: () => copySelection(true) },
    { label: keyLabel('Paste', '⌘V'), disabled: !navigator.clipboard?.readText, action: pasteFromMenu },
    {
      label: keyLabel('Clear cells', '⌫'),
      disabled: !files.some((c) => String(c.getValue() ?? '') !== ''),
      action: () => clearSelection(),
    },
    { separator: true },
  ]
}

// --- Moving on from an edit ------------------------------------------------
//
// Enter saves the cell being edited and selects the one below, Shift+Enter the one above (in Long text
// and Markdown cells Shift+Enter and Alt+Enter add a line break instead), Tab and Shift+Tab the ones
// right and left. The editors save as before; this moves the selection once they have. When an editor
// keeps the edit open (text it refuses, a chip picked from the list) nothing moves. The cell below is
// the row that was below when the key was pressed, wherever an edit to a sorted column sends the row.

function editKeys(e) {
  const cell = table?.modules.edit?.currentCell
  // Not the Enter a Tab sends the editor (below).
  if (!cell || !e.isTrusted || (e.key !== 'Enter' && e.key !== 'Tab') || e.isComposing) return
  if (!e.target.closest?.('.cell-editor')) return
  const field = cell.column.getField()
  const tab = e.key === 'Tab'
  if (!tab && (e.shiftKey || e.altKey) && (isLong(field) || isMarkdown(field))) return
  moveAfterEdit(cell, tab ? 0 : e.shiftKey ? -1 : 1, tab ? (e.shiftKey ? -1 : 1) : 0)
  if (tab) {
    // Kept from Tabulator, which would edit the next cell; the editor saves it as on Enter, so typed text is checked the same way.
    e.preventDefault()
    e.stopPropagation()
    e.target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  }
}

/**
 * Once the edit of cell is over, select the cell dRow rows and dCol columns from it, as they are when this is
 * called; nothing moves while the edit stays open. The chips editor, whose keys are in a popup, calls it too.
 */
function moveAfterEdit(cell, dRow, dCol) {
  const field = cell.column.getField()
  const rows = displayRows()
  const fields = visibleFields()
  const row = rows[rows.indexOf(cell.row) + dRow] ?? cell.row
  const to = fields[fields.indexOf(field) + dCol] ?? field
  // After the editor has handled the key.
  setTimeout(() => {
    if (!table || table.modules.edit.currentCell || !table.rowManager.rows.includes(row)) return
    selectCells(row.getCell(to))
  })
}

/** Select one cell (Tabulator's own), or the cells from it to end, and scroll it into view. */
function selectCells(cell, end = undefined) {
  const ranges = table.modules.selectRange
  if (!cell || !ranges) return
  ranges.selecting = 'cell'
  ranges.resetRanges().setBounds(cell, end, true)
  table.rowManager.scrollToRow(cell.row, 'nearest', false).then(() => {
    if (table && cell.row.getElement().isConnected) ranges.autoScroll(ranges.activeRange, cell.row.getElement(), cell.column.getElement())
  })
}

// --- Adding at the end ----------------------------------------------------
//
// A "+" right of the last header adds a column at the end (AddColumnPopover);
// a "+ Add row" bar above the summary row adds a row at the end of the file
// and starts editing it. Each is one step ⌘Z undoes.

// The open "+" popover: { anchor, name }, or null.
const adding = ref(null)
// The data of a row "+ Add row" (or "+ New card") just added: filters pass it and sorting keeps it
// last, or first when it was added to the top, until its first edit is done, so it doesn't vanish
// while it is typed into.
let pinned = null
let pinnedFirst = false

/** An empty row first or last in the file (one ⌘Z), shown first or last whatever the filters and sort until its first edit. */
async function addBlank(top = false, values = null, after = null) {
  const data = { ...blankRow(), ...values }
  pinned = data
  pinnedFirst = top
  const row = await table.addRow(data, top, after?.getComponent())
  // Sorted: sort again, so it goes where it is pinned.
  if (sorted) table.setSort(table.getSorters().map((s) => ({ column: s.field, dir: s.dir })))
  return row
}

/**
 * "+ Add row": an empty row at the end of the file, or with Shift as its first row, editing its first visible cell.
 * Sorted or filtered, it opens in the row popup instead, as "+ New card" does: its first edit unpins it, so the
 * sort would move it away or the filters hide it before the rest is filled in.
 */
async function addRow(top = false) {
  if (!table || !ready) return
  const row = await addBlank(top)
  // Grouped, it lands in the (Empty) groups: filling in a grouped column there would send it to another group.
  if (grouping.length) return emit('open', row._getSelf())
  await editAdded(row, top)
}

/** An added row's first visible cell edited in the grid (a grouped column's last); sorted or filtered, the row popup instead. */
async function editAdded(row, top) {
  // A rule still waiting for its value (Name contains, empty) filters nothing, so it doesn't count.
  if (sorted || props.filter.trim() || props.rules.some(isActive)) return emit('open', row._getSelf())
  const fields = row.getCells().map((c) => c.getField()).filter((f) => writable(f) && table.getColumn(f).isVisible())
  const field = fields.find((f) => !groupedBy(f)) ?? fields[0]
  if (!field) return (pinned = null)
  await table.scrollToRow(row, top ? 'top' : 'bottom', false)
  // Looked up now: a wider row number column rebuilds the rows' cells as the row comes in.
  const cell = row.getCell(field)
  const ranges = table.modules.selectRange
  if (ranges) {
    ranges.selecting = 'cell'
    ranges.resetRanges().setBounds(cell._getSelf(), undefined, true)
  }
  cell.edit()
}

/** The added row's first edit is done, or it is gone: filters and sorting treat it like any row again. */
function unpin() {
  if (!pinned) return
  pinned = null
  if (props.filter.trim() || props.rules.length) applyFilter()
  resortSoon()
}

/** The name a new column at the end gets: "Column 5" (the first free one from the column count up), or its letter without a header row. */
function nextColumnName() {
  const n = csvFields().length
  if (!props.doc.header) return letters(n)
  const taken = new Set(titles.values())
  let k = n + 1
  while (taken.has(`Column ${k}`)) k++
  return `Column ${k}`
}

function openAddColumn(e) {
  if (!table || !ready || adding.value) return (adding.value = null)
  adding.value = { anchor: e.currentTarget, name: nextColumnName() }
}

/** From the popover: a column of a type at the end with its default settings, or the Field settings dialog for a formula one. */
async function addColumnEnd({ name, kind }) {
  adding.value = null
  if (!table || !ready) return
  if (kind === 'formula' || kind === 'button' || types.LINK_TYPES.includes(kind)) return newFormula(undefined, name, kind)
  const field = addTitle(props.doc.header ? name : '')
  const type = types.defaultEntry(kind)
  await addAt(field, type)
  // Numbered from 1 in file order, as part of the add.
  if (kind === 'autonumber') {
    writeCells(field, table.rowManager.rows.map((row, i) => ({ row, to: String(i + 1) })), 'to')
    emit('change')
  }
  table.modules.history.action('columnAdd', table.getColumn(field)._column, { field })
  // Its header selected, ready to rename, move or fill.
  const ranges = table.modules.selectRange
  if (ranges) {
    ranges.selecting = 'column'
    ranges.resetRanges().setBounds(table.getColumn(field)._column)
  }
  table.scrollToColumn(field, 'right', false)
  focusGrid()
}

/** Add a file column with a type entry (null for Text): next to the column at, or at the right end. */
async function addAt(field, type, at = null, before = false) {
  const next = at && table.getColumn(at) ? at : fieldsInOrder().at(-1)
  await (next ? table.addColumn(column(field), next === at && before, next) : table.addColumn(column(field)))
  columnsChanged()
  if (type) setEntry(field, type)
  refit(table.getColumn(field))
  startWide(table.getColumn(field))
}

// An added column ("+", Insert column left or right) goes out on undo and comes back in its place on
// redo, as it was then: its name (a header rename after Insert column is part of the same step), type,
// width and cells.
HistoryModule.undoers.columnAdd = async ({ data }) => {
  if (titles.has(data.field)) data.out = await removeColumn(data.field)
}
HistoryModule.redoers.columnAdd = async ({ data }) => {
  if (!data.out || titles.has(data.field)) return
  await putColumn(data.out)
  startWide(table.getColumn(data.field))
}

/** The "+" right of the headers and the "+ Add row" bar, once the table is built. */
function addControls() {
  const plus = document.createElement('button')
  plus.type = 'button'
  plus.className = 'add-column-button'
  plus.title = 'Add a column'
  plus.setAttribute('aria-label', 'Add a column')
  plus.innerHTML = icon('plus')
  plus.addEventListener('click', openAddColumn)
  table.columnManager.headersElement.append(plus)
  const bar = document.createElement('button')
  bar.type = 'button'
  bar.className = 'add-row-bar'
  bar.innerHTML = `${icon('plus')}<span class="add-row-label">Add row</span>`
  bar.title = 'Add a row at the end; with Shift, as the first row'
  // Holding Shift turns it into "Add row to top" (shift.js); touch has Insert above for that.
  const label = bar.querySelector('.add-row-label')
  stopShift = watch(shiftHeld, (on) => (label.textContent = on ? 'Add row to top' : 'Add row'), { immediate: true })
  bar.addEventListener('click', (e) => addRow(e.shiftKey))
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    addRow(e.shiftKey)
  })
  table.footerManager.prepend(bar)
  // The added row stays last (or first) whatever the sort, until its first edit is done.
  const sorter = table.modules.sort
  const sortItems = sorter._sortItems
  sorter._sortItems = function (rows, list) {
    sortItems.call(this, rows, list)
    const i = pinned ? rows.findIndex((r) => r.data === pinned) : -1
    if (i < 0) return
    const [row] = rows.splice(i, 1)
    if (pinnedFirst) rows.unshift(row)
    else rows.push(row)
  }
}

// --- Checking and dragging rows ------------------------------------------
//
// The gutter holds a drag grip, a checkbox, the row number and an icon that
// opens the row in the card popup (shown on hover). Neither is
// Tabulator's: selectableRows fights selectableRange, and movableRows makes the
// whole gutter cell the handle. Check marks are kept here, by Tabulator's internal
// row, and a drag reorders its rows directly; the CSV follows through toRows.

// Checked rows. Rows are virtual, so a row drawn later reads its check mark from here.
const checked = new Set()
let lastChecked = null
// Gutter row element → its row, for the grip and the drop target.
const rowOfElement = new WeakMap()
let selectAll = null
// A manual order can't show through a sort, so dragging is off while sorted.
let sorted = false
// The drag in progress: { row, rows, order, shown, startY, y, grab, ghost, line, target, raf }, or null.
let drag = null

function gutterNode(cell) {
  const row = cell.getRow()._getSelf()
  rowOfElement.set(row.getElement(), row)
  const grip = document.createElement('span')
  grip.className = 'row-grip'
  grip.title = 'Drag to move'
  const box = document.createElement('span')
  box.className = 'row-check'
  box.setAttribute('role', 'checkbox')
  paintBox(box, checked.has(row))
  const num = document.createElement('span')
  num.className = 'row-num'
  row.watchPosition((position) => (num.textContent = position))
  const open = document.createElement('span')
  open.className = 'row-open'
  open.title = 'Expand row (⇧Space)'
  open.innerHTML = icon('expand')
  const frag = document.createDocumentFragment()
  frag.append(grip, box, num, open)
  return frag
}

function paintBox(box, on, mixed = false) {
  box.classList.toggle('on', on)
  box.classList.toggle('mixed', mixed)
  box.setAttribute('aria-checked', mixed ? 'mixed' : String(on))
}

/** Draw check marks onto rows already rendered; the others pick theirs up when they are. */
function paintChecked(rows) {
  for (const row of rows) {
    const el = row.getElement()
    el.classList.toggle('row-checked', checked.has(row))
    const box = el.querySelector('.row-check')
    if (box) paintBox(box, checked.has(row))
  }
  syncChecked()
}

/** The header's box (all, some or none of the shown rows checked), and every box shown while any is. */
function syncChecked(shown = table?.rowManager.getRows('active')) {
  if (!table) return
  host.value.classList.toggle('has-checked', checked.size > 0)
  if (!selectAll || !ready) return
  const n = shown.filter((r) => checked.has(r)).length
  paintBox(selectAll, n > 0 && n === shown.length, n > 0 && n < shown.length)
}

/** Shift-click checks or unchecks every shown row from the last one clicked to this one, the way this one goes. */
function toggleRow(row, extend) {
  let rows = [row]
  if (extend && lastChecked && lastChecked !== row) {
    const order = viewRows()
    const a = order.indexOf(lastChecked)
    const b = order.indexOf(row)
    if (a > -1 && b > -1) rows = order.slice(Math.min(a, b), Math.max(a, b) + 1)
  }
  const on = !checked.has(row)
  for (const r of rows) on ? checked.add(r) : checked.delete(r)
  lastChecked = row
  paintChecked(rows)
}

/** Check every shown row, or, when they all are already, uncheck everything. */
function toggleAll() {
  const shown = table.rowManager.getRows('active')
  const all = shown.length > 0 && shown.every((r) => checked.has(r))
  const changed = all ? [...checked] : shown
  if (all) checked.clear()
  else for (const r of shown) checked.add(r)
  lastChecked = null
  paintChecked(changed)
}

/** The gutter's grip and boxes are ours: a press on them never starts a range selection or a column drag. */
function onGutterPress(e) {
  const control = e.target.closest?.('.row-check, .row-grip, .row-open')
  if (!control || !table) return
  e.stopPropagation()
  // The drag starts from the pointer event, so a finger on the grip drags too (it has touch-action: none).
  if (e.type === 'pointerdown' && e.button === 0 && control.classList.contains('row-grip')) {
    startDrag(e, rowOfElement.get(control.closest('.tabulator-row')))
  }
  // No text selection while dragging, and no focus change.
  if (e.type === 'mousedown' && e.button === 0) e.preventDefault()
}

function onGutterClick(e) {
  const opener = e.target.closest?.('.row-open')
  if (opener && table) {
    e.stopPropagation()
    const row = rowOfElement.get(opener.closest('.tabulator-row'))
    if (row) emit('open', row)
    return
  }
  const box = e.target.closest?.('.row-check')
  if (!box || !table) return
  e.stopPropagation()
  // The press took no focus (onGutterPress): the keys come to the grid, so ⌘C copies the checked rows.
  if (!host.value.contains(document.activeElement)) table.rowManager.element.focus({ preventScroll: true })
  if (box === selectAll) return toggleAll()
  const row = rowOfElement.get(box.closest('.tabulator-row'))
  if (row) toggleRow(row, e.shiftKey)
}

/**
 * Dragging a checked row carries every shown checked row with it. Nothing moves
 * until the pointer has gone a few pixels; src/drag.js does the pointer
 * handling (mouse, pen and touch alike) and the edge scrolling.
 */
function startDrag(e, row) {
  // Grouped, a drop gives rows another group's values, sorted or not.
  if (!row || (sorted && !grouping.length) || drag) return
  const order = viewRows()
  const rows = checked.has(row) ? order.filter((r) => checked.has(r)) : [row]
  const d = { row, rows, order, shown: new Set(order), startY: e.clientY, y: e.clientY, active: false, target: null }
  drag = d
  d.handle = pointerDrag(e, {
    scroller: () => table?.rowManager.element,
    start: () => drag === d && beginDrag(),
    move: (x, y) => {
      if (drag !== d) return
      d.y = y
      trackDrag()
    },
    end: () => {
      endDrag()
      if (!d.target) return
      if (grouping.length) dropInGroup(d.rows, d.order, d.target)
      else moveRows(d.rows, d.order, d.target)
      // So ⌘Z reaches the table.
      table.rowManager.element.focus({ preventScroll: true })
    },
    cancel: () => endDrag(),
  })
}

function beginDrag() {
  const d = drag
  d.active = true
  // A selection is kept by position, so it would land on other rows.
  deselect()
  const holder = table.rowManager.element
  const source = d.row.getElement()
  d.grab = d.startY - source.getBoundingClientRect().top
  // The lifted row follows the pointer; several show as a count.
  d.ghost = document.createElement('div')
  d.ghost.className = 'row-drag-ghost'
  d.ghost.style.setProperty('--gs', String(props.scale))
  d.ghost.style.setProperty('--row-lines', String(props.lines))
  d.ghost.style.width = `${Math.min(holder.clientWidth, source.offsetWidth)}px`
  d.ghost.style.left = `${holder.getBoundingClientRect().left}px`
  d.ghost.append(source.cloneNode(true))
  if (d.rows.length > 1) {
    const count = document.createElement('span')
    count.className = 'row-drag-count'
    count.textContent = `${d.rows.length} rows`
    d.ghost.append(count)
  }
  // Where the rows will land. Drawn over the ghost, which sits right where the pointer, and so the line, is.
  d.line = document.createElement('div')
  d.line.className = 'row-drop-line'
  document.body.append(d.ghost, d.line)
  for (const r of d.rows) r.getElement().classList.add('row-drag-source')
  document.body.classList.add('row-dragging')
}

/** Find the row under the pointer (probed in the frozen gutter) and whether the drop goes above or below it. */
function trackDrag() {
  const d = drag
  const holder = table.rowManager.element
  const box = holder.getBoundingClientRect()
  d.ghost.style.top = `${d.y - d.grab}px`
  const y = Math.min(Math.max(d.y, box.top + 1), box.bottom - 1)
  const hit = document.elementFromPoint(box.left + 4, y)?.closest('.tabulator-row')
  let row = hit && holder.contains(hit) ? rowOfElement.get(hit) : null
  // Over a group's summary row: the end of that group (its last row, or its header when it is collapsed).
  let over = hit
  if (!row && hit?.classList.contains('tabulator-calcs') && holder.contains(hit)) {
    const shown = table.rowManager.getDisplayRows()
    const above = shown.slice(0, shown.findIndex((r) => r.element === hit)).findLast((r) => r.type !== 'calc')
    if (above?.type === 'row') row = above
    else if (above?.type === 'group') over = above.element
  }
  // Over a group's header: into that group, its levels down to it (the rows' places in the file stay).
  const group = over && !row && holder.contains(over) ? groupOfElement.get(over) : null
  if (group) {
    d.target = { group }
    const rect = hit.getBoundingClientRect()
    d.line.style.display = ''
    d.line.style.top = `${rect.bottom - 1}px`
    d.line.style.left = `${box.left}px`
    d.line.style.width = `${Math.min(hit.offsetWidth, holder.clientWidth)}px`
    return
  }
  let after
  if (row && d.shown.has(row)) {
    const rect = hit.getBoundingClientRect()
    after = hit !== row.getElement() || y > rect.top + rect.height / 2
  } else {
    // Below the last row.
    row = d.order.at(-1)
    after = true
  }
  d.target = { row, after }
  const el = row.getElement()
  if (!el.isConnected) return (d.line.style.display = 'none')
  const rect = el.getBoundingClientRect()
  d.line.style.display = ''
  d.line.style.top = `${Math.min(Math.max(after ? rect.bottom : rect.top, box.top), box.bottom) - 1}px`
  d.line.style.left = `${box.left}px`
  d.line.style.width = `${Math.min(el.offsetWidth, holder.clientWidth)}px`
}

/** Stop the drag in progress (dropped, canceled, or the table going away) and clear what it drew. */
function endDrag() {
  const d = drag
  if (!d) return
  drag = null
  d.handle?.cancel()
  if (!d.active) return
  d.ghost.remove()
  d.line.remove()
  for (const r of d.rows) r.getElement().classList.remove('row-drag-source')
  document.body.classList.remove('row-dragging')
}

/**
 * Put rows (in shown order) above or below the target row. They go next to a
 * row that isn't moving, so rows a filter hides keep their places.
 */
function moveRows(rows, order, target) {
  const next = movedOrder(rows, order, target)
  if (next) reorder(next, true)
}

/** The file's rows with rows moved above or below the target row, as moveRows does; null when nothing moves. */
function movedOrder(rows, order, { row, after }) {
  const moving = new Set(rows)
  const rest = order.filter((r) => !moving.has(r))
  if (!rest.length) return null
  const dropAt = order.indexOf(row) + (after ? 1 : 0)
  const at = order.slice(0, dropAt).filter((r) => !moving.has(r)).length
  const shown = [...rest.slice(0, at), ...rows, ...rest.slice(at)]
  if (shown.every((r, i) => r === order[i])) return null
  const all = table.rowManager.rows.filter((r) => !moving.has(r))
  const i = at > 0 ? all.indexOf(rest[at - 1]) + 1 : all.indexOf(rest[0])
  return [...all.slice(0, i), ...rows, ...all.slice(i)]
}

/**
 * Give the table's rows a new order and redraw; the row numbers follow. An
 * undoable one is kept as the permutation from the old order, not the rows
 * themselves: undoing a delete brings a row back as a new one.
 */
function reorder(next, record = false) {
  const rm = table.rowManager
  if (record) {
    const was = new Map(rm.rows.map((r, i) => [r, i]))
    table.modules.history.action('rowOrder', next[0], { from: next.map((r) => was.get(r)) })
  }
  rm.rows = next
  // From the start of the pipeline, so filters apply to the new order, keeping the scroll position.
  rm.refreshActiveData(undefined, false, true)
  touch()
  emit('change')
}

HistoryModule.undoers.rowOrder = function (action) {
  const rows = this.table.rowManager.rows
  const next = new Array(rows.length)
  action.data.from.forEach((was, i) => (next[was] = rows[i]))
  reorder(next)
}
HistoryModule.redoers.rowOrder = function (action) {
  const rows = this.table.rowManager.rows
  reorder(action.data.from.map((was) => rows[was]))
}

// --- Link fields -------------------------------------------------------------
//
// In a base, a link column holds rows of another of its tables by their first-column values, one per line, and
// that table's paired column holds this one's rows back (linkhub.js keeps the two in step). The base file says
// which columns are links; each also gets a link entry ({ type: 'link', table, field }) in this file's types, so the
// table opened alone shows them (read-only). linkApi is how the hub reads and writes this table, quietly: no step
// in this table's history (the edit that caused it has the step, in the table where it was made).

// Column name → field, read again with each pass over the rows.
let byName = new Map()
let idField = null
const linkApi = {
  ready: () => !!table && ready,
  rows() {
    if (!table || !ready) return []
    byName = new Map([...titles].map(([f, t]) => [t, f]))
    idField = csvFields()[0] ?? null
    return table.rowManager.rows
  },
  idOf: (row) => (idField ? String(row.data[idField] ?? '').trim() : ''),
  /** The column names, in order (the file's and computed ones), for Field settings' lookups elsewhere. */
  names: () => (table && ready ? fieldsInOrder().map((f) => titles.get(f)) : []),
  has: (name) => !!table && ready && [...titles.values()].includes(name),
  text: (row, name) => String(row.data[byName.get(name)] ?? ''),
  /**
   * A cell's value for a rollup: a typed column's; a formula's result as a value of its format (a date's time), or
   * its number; a rollup's number; else a number written plainly.
   */
  value(row, name) {
    const field = byName.get(name)
    if (isFormula(field)) {
      const f = formulas.get(field)
      if (!f.format && f.def.format) return types.resultValue(results.get(row.data)?.[field], f.def.format)
      return rollupValue(row.data, field)
    }
    const text = String(row.data[field] ?? '')
    const type = typeOf(field)
    if (type) return types.read(text, type)
    const v = cellValue(text)
    return typeof v === 'number' ? v : null
  },
  typeOf: (name) => {
    const field = [...titles].find(([, t]) => t === name)?.[0]
    return field ? (isFormula(field) ? formulas.get(field).format ?? formulas.get(field).def.format ?? null : typeOf(field)) : null
  },
  write(row, name, text) {
    const field = byName.get(name)
    const cell = row.cells.find((c) => c.column.getField() === field)
    if (cell) cell.setValueActual(text)
    else row.data[field] = text
    markDirty(row)
  },
  /** A row at the end named id (its first column), Auto-numbers numbered on. */
  add(id) {
    return quietly(() => table.addRow({ ...blankRow(), [csvFields()[0]]: id }, false))
  },
  remove(row) {
    quietly(() => table.deleteRow(row.getComponent()))
  },
  /** After quiet writes: rows measured again, summaries and sort, and the file saves. */
  done() {
    if (!table || !ready) return
    if (props.lines > 1) table.rowManager.normalizeHeight(true)
    for (const field of fieldsInOrder().filter(isLink)) relayout(field)
    table.recalc()
    resortSoon()
    touch()
    report()
    // 'link': the hub wrote here, so the other tables needn't hear of it again.
    emit('change', 'link')
  },
  /** The base's link columns here ([{ field, table, other }]): their entries follow it, and a column it doesn't name stops being one. */
  setLinks(list) {
    if (!table || !ready) return
    let changed = false
    for (const field of csvFields()) {
      const title = titles.get(field)
      const l = list.find((x) => x.field === title)
      const want = l ? { type: 'link', table: l.table, field: l.other } : null
      const have = kinds.get(title) ?? null
      if (want ? JSON.stringify(want) === JSON.stringify(have) : have?.type !== 'link') {
        if (want) relayout(field)
        continue
      }
      setEntry(field, want)
      changed = true
    }
    if (changed) emitView()
    else for (const field of fieldsInOrder().filter(isLink)) relayout(field)
  },
  /** Lookups and rollups worked out again: the tables they read changed. */
  recompute() {
    if (![...formulas.values()].some((f) => f.def.kind)) return
    clearTimeout(lookupTimer)
    lookupTimer = setTimeout(() => {
      if (!table || !ready || !formulaLib) return
      for (const [field, f] of formulas) if (f.def.kind) f.format = props.links?.formatOf(f.def) ?? null
      recompute()
      for (const [field, f] of formulas) if (f.def.kind) relayout(field)
      touch()
    })
  },
  /** A column of the other table a lookup or rollup here reads was renamed. */
  renameLookups(link, from, to) {
    let changed = false
    for (const f of formulas.values()) if (f.def.kind && f.def.link === link && f.def.field === from) (f.def.field = to), (changed = true)
    if (changed) emitView()
  },
  /** A file column at the end, empty: the paired column a new link makes. Quiet; dropColumn takes it out. */
  async addColumn(name) {
    const field = addTitle(name)
    for (const row of table.rowManager.rows) row.data[field] = ''
    await table.addColumn(column(field), false, fieldsInOrder().at(-1))
    columnsChanged()
    refit(table.getColumn(field))
    startWide(table.getColumn(field))
  },
  async dropColumn(name) {
    const field = [...titles].find(([, t]) => t === name)?.[0]
    return field ? removeColumn(field) : null
  },
  async putColumn(out) {
    if (out && !titles.has(out.field)) await putColumn(out)
  },
}
let lookupTimer

/**
 * What Field settings needs for the Link, Lookup and Rollup types, in a base's CSVY table (else null): the other
 * CSVY tables and their columns, this table's link columns, and what making the column a link to a table would
 * create there ({ count, samples }).
 */
function linkInfo() {
  const links = props.links
  const d = fieldDialog.value
  if (!links || !d) return null
  const field = d.field && !isFormula(d.field) ? d.field : null
  return {
    me: links.name,
    tables: links.tables(),
    columnsOf: (t) => links.columnsOf(t),
    prepare: (t) => links.prepare(t),
    links: links.linksOf().map(({ field: f, table: t }) => ({ field: f, table: t })),
    // The base's apps a Button can open: [{ name, place: 'header' | 'view' | 'demand' }].
    apps: links.apps(),
    first: field === csvFields()[0],
    preview(t) {
      if (!field) return { count: 0, samples: [] }
      const multi = isChips(field) && settingsOf(field).multi
      const have = new Set(links.ids(t))
      const missing = [...new Set(table.rowManager.rows.flatMap((r) => (multi ? chipParts(String(r.data[field] ?? ''), true) : linkValues(r.data[field]))))].filter((v) => !have.has(v))
      return { count: missing.length, samples: missing.slice(0, 3) }
    },
  }
}

/** fn, without the steps it leaves in this table's history (a row the hub adds or takes out). */
function quietly(fn) {
  const history = table.modules.history
  const before = new Set(history.history)
  // Tabulator adds and deletes rows synchronously; only its promise resolves later. An added row is the last.
  fn()
  history.history = history.history.filter((a) => before.has(a))
  history.index = history.history.length - 1
  return table.rowManager.rows.at(-1)
}

/**
 * A lookup's or rollup's compiled form, as formula columns have theirs: refs (the link column's place among
 * fields) and evaluate([link cell text]), which the base's hub works out. Outside the base there is nothing to read.
 */
function compileLinked(def, names) {
  const at = names.indexOf(def.link)
  const error = (code, message) => ({ error: new formulaLib.FormulaError(code, message) })
  if (!props.links) return error('#BASE!', 'A lookup or rollup reads another table of its base: open the base to see it')
  if (at < 0) return error('#REF!', `No column “${def.link}”`)
  return {
    refs: [at],
    evaluate: ([text]) => {
      const v = props.links.compute(def, String(text ?? ''))
      return v && typeof v === 'object' ? new formulaLib.FormulaError(v.error, v.message) : v
    },
  }
}

// --- Buttons ---------------------------------------------------------------
//
// A Button column (types.js columnType's button) is worked out per row as formula columns are, and like them it isn't
// in the file. Each row's ButtonValue: its label (the column's fixed text, or a formula's result) and its target,
// what a click acts on: the URL an Open URL button opens in a new tab (a formula's result, as a URL column reads it),
// or the parameter an Open app button gives its app (a formula's result; by default the table's name and the row's
// first cell, "Orders: 1042"). The cell's text is the target, so filters, sorting, Current view, SQL and apps see it;
// it shows as a button (buttonNode), grayed out with why when there is nothing to act on.
class ButtonValue {
  constructor(label, target, href, why) {
    Object.assign(this, { label, target, href, why })
  }
}
const OPEN = 'Open'
/** A Button column's work per row: { refs, evaluate(inputs, data) → ButtonValue }, as formula.js compile gives one. */
function compileButton(def, names) {
  const b = def.button
  const refs = []
  const add = (source) => {
    const c = formulaLib.compile(source, names)
    for (const r of c.refs ?? []) if (!refs.includes(r)) refs.push(r)
    return c
  }
  const label = b.labelFormula !== null ? add(b.labelFormula) : null
  const app = b.action === 'app'
  // An Open app button without a parameter formula gives its table's name and the row's first cell.
  const target = app && !b.param.trim() ? null : add(app ? b.param : b.url)
  const first = csvFields()[0] ?? null
  const run = (c, inputs) => c.error ?? c.evaluate(c.refs.map((r) => inputs[refs.indexOf(r)]))
  const what = app ? 'parameter' : 'URL'
  return {
    refs,
    evaluate(inputs, data) {
      let text = b.label.trim() || OPEN
      let why = ''
      if (label) {
        const v = run(label, inputs)
        if (v instanceof Error) why = `Its label formula gives ${formulaLib.display(v)}: ${v.message}`
        else text = formulaLib.display(v).trim() || text
      }
      let out = ''
      if (target) {
        const v = run(target, inputs)
        if (v instanceof Error) why ||= `Its ${what} formula gives ${formulaLib.display(v)}: ${v.message}`
        else out = formulaLib.display(v).trim()
        if (!out && !why) why = `Its ${what} formula gives nothing for this row`
      } else {
        const cell = first && data ? String(data[first] ?? '').trim() : ''
        out = cell ? `${props.links?.name || 'Table'}: ${cell}` : ''
        if (!out) why = 'The row’s first cell is empty, so there is no parameter for the app'
      }
      const href = app || !out ? '' : linkOf(out) ?? ''
      if (!app && out && !href) why ||= `Not a link: “${out}”`
      return new ButtonValue(text, out, href, why)
    },
  }
}
/** Why a Button column's app can't open, whatever the row: outside its base, or no such app there; else ''. */
function buttonAppProblem(b) {
  if (b.action !== 'app') return ''
  if (!props.links) return 'Open app works in this table’s base: open the base to use it'
  if (!b.app) return 'No app picked (Field settings)'
  if (!props.links.apps().some((a) => a.name === b.app)) return `This base has no app “${b.app}” (Edit details → Apps)`
  return ''
}
/**
 * A Button cell: a button with the row's label that opens its URL or app (pressButton), or grayed out with why in its
 * title. In the grid, a card and the row popup alike. Built as text: labels are untrusted.
 */
function buttonNode(field, row) {
  const v = results.get(row.data)?.[field]
  const b = formulas.get(field)?.def.button
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'cell-button'
  if (!b) return el
  const why = !v ? 'Working it out…' : v instanceof Error ? v.message : v.why || buttonAppProblem(b)
  el.textContent = v instanceof ButtonValue ? v.label : b.label.trim() || OPEN
  if (why) {
    el.classList.add('off')
    el.setAttribute('aria-disabled', 'true')
    el.title = why
  } else el.title = b.action === 'app' ? `Open ${b.app} for ${v.target}` : `Open ${v.href} in a new tab`
  // Not the cell's own click: no card opens or starts a drag (whose pointer capture would take the click), no field
  // starts editing, no range is selected.
  for (const type of ['pointerdown', 'mousedown']) el.addEventListener(type, (e) => e.stopPropagation())
  el.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (!why) pressButton(field, row)
  })
  return el
}
/** A Button cell's label (its row's data), for Copy as SVG and Markdown. */
function buttonLabel(field, data) {
  const v = results.get(data)?.[field]
  return v instanceof ButtonValue ? v.label : formulas.get(field)?.def.button.label.trim() || OPEN
}
/** A Button cell in Copy as Markdown: an Open URL button as [label](URL), an Open app one (or one grayed out) as its label. */
function buttonMarkdown(field, data) {
  const v = results.get(data)?.[field]
  const label = buttonLabel(field, data)
  if (!(v instanceof ButtonValue) || !v.href || v.why) return label
  const href = /[()<>\s]/.test(v.href) ? `<${v.href.replace(/[<>]/g, encodeURIComponent)}>` : v.href
  return `[${label.replace(/[\\[\]]/g, '\\$&')}](${href})`
}
/** A Button pressed: its URL in a new tab, or its app in a popup (a window on a desktop) for the row. */
function pressButton(field, row) {
  const v = results.get(row.data)?.[field]
  const b = formulas.get(field)?.def.button
  if (!(v instanceof ButtonValue) || v.why || !b || buttonAppProblem(b)) return
  if (b.action !== 'app') return void window.open(v.href, '_blank', 'noopener,noreferrer')
  props.links.openApp({ app: b.app, param: v.target, row, id: table.rowManager.rows.indexOf(row), column: titles.get(field) })
}

/**
 * Field settings' Save for a link column, or one becoming or stopping being one: entry is the column's new type.
 * Becoming a link to table (entry { type: 'link', table, field: the paired column there }): rows its values name
 * that table doesn't have are created, the paired column is added there and filled, its cells are written one
 * value per line, and the base file gets the pair. Stopping: the pair leaves the base file, both columns keep
 * their text. Either is one step ⌘Z undoes on both tables. field is null for a new column ("+").
 */
async function saveLinkType(field, name, entry) {
  const links = props.links
  if (!links || !table || !ready) return
  // The other table's grid, built if it wasn't (a table not linked yet, hidden).
  if (entry?.type === 'link' && !(await links.prepare(entry.table))) {
    emit('note', `${entry.table} isn’t open as a table yet: show it once, then try again`)
    return
  }
  let added = false
  if (!field) {
    field = addTitle(props.doc.header ? name : '')
    await addAt(field, null)
    added = true
  } else if (props.doc.header) renameColumn(field, name)
  const title = titles.get(field)
  const from = kinds.get(title) ?? null
  // The same link: a rename alone (done above).
  if (from?.type === 'link' && entry?.type === 'link' && from.table === entry.table && from.field === entry.field) return focusGrid()
  // The paired column's name, made unique there.
  if (entry?.type === 'link') {
    const taken = links.columnsOf(entry.table)
    let other = entry.field
    for (let i = 2; taken.includes(other); i++) other = `${entry.field} ${i}`
    entry = { ...entry, field: other }
  }
  const step = { field, from, to: entry, added, changes: [], created: [], pair: null, unpaired: null, other: null }
  if (from?.type === 'link') step.unpaired = links.unpair(title)
  if (entry?.type === 'link') {
    // Each cell's values: a multi-select chips column's parts, else its lines.
    const multi = isChips(field) && settingsOf(field).multi
    for (const row of table.rowManager.rows) {
      const text = String(row.data[field] ?? '')
      const values = multi ? chipParts(text, true) : linkValues(text)
      const next = joinLinks(values)
      if (next !== text) step.changes.push({ row, from: text, to: next })
    }
    step.created = links.ensure(entry.table, [...new Set(table.rowManager.rows.flatMap((r) => (multi ? chipParts(String(r.data[field] ?? ''), true) : linkValues(r.data[field]))))])
    await links.addColumn(entry.table, entry.field)
    step.other = { table: entry.table, field: entry.field }
    writeCells(field, step.changes, 'to')
    setEntry(field, entry)
    step.pair = links.pair(title, entry.table, entry.field)
  } else {
    const { changes } = conversion(field, types.kindOf(entry) ? entry : null)
    step.changes = changes
    writeCells(field, changes, 'to')
    setEntry(field, entry)
  }
  table.modules.history.action('linkType', table.getColumn(field)._column, step)
  emit('change')
  links.changed()
  focusGrid()
}
HistoryModule.undoers.linkType = async ({ data }) => {
  const links = props.links
  if (!table || !titles.has(data.field) || !links) return
  const title = titles.get(data.field)
  if (data.pair) links.unpair(title)
  writeCells(data.field, data.changes, 'from')
  setEntry(data.field, data.from)
  if (data.other) data.other.out = await links.dropColumn(data.other.table, data.other.field)
  links.unmake(data.created)
  if (data.unpaired) links.repair(data.unpaired)
  if (data.added) data.out = await removeColumn(data.field)
  emit('change')
}
HistoryModule.redoers.linkType = async ({ data }) => {
  const links = props.links
  if (!table || !links) return
  if (data.added && data.out && !titles.has(data.field)) await putColumn(data.out)
  if (!titles.has(data.field)) return
  if (data.unpaired) links.unpair(titles.get(data.field))
  links.remake(data.created)
  if (data.other?.out) await links.putColumn(data.other.table, data.other.out)
  writeCells(data.field, data.changes, 'to')
  setEntry(data.field, data.to)
  if (data.pair) links.repair(data.pair)
  emit('change')
  links.changed()
}

// --- Gallery -------------------------------------------------------------
//
// App's Gallery tab shows the rows as cards and edits them in a popup; this is
// its way in. The table stays built under it: its filters and sort, history,
// formulas and the CSV it writes are the gallery's too. Rows are Tabulator's
// internal ones; cards read their cells' text and show it as the grid does.

let galleryTimer
/** Tell the gallery to read the rows again, once for a burst of changes. */
function touch() {
  clearTimeout(galleryTimer)
  galleryTimer = setTimeout(() => emit('rows'))
}

/**
 * How a field is edited: 'formula', 'lookup', 'rollup' and 'autonumber' (never), 'checkbox' and 'rating' (a click),
 * 'typed', or its type: 'chips', 'link', 'markdown', 'url', 'email', 'longtext', 'serverpath' or 'text'.
 */
const kindOf = (field) => (isAuto(field) ? 'autonumber' : isMark(field) ? typeName(field) : typeOf(field) ? 'typed' : typeName(field))

const galleryApi = {
  /**
   * Every column in table order: { field, title, kind, visible, multi, pick } (multi: chips or Server paths that
   * take several values; pick: what a Server path column's picker offers, types.js PATH_PICKS).
   */
  columns: () =>
    table && ready
      ? fieldsInOrder().map((field) => ({
          field,
          title: titles.get(field),
          kind: kindOf(field),
          visible: table.getColumn(field).isVisible(),
          multi: (isChips(field) && settingsOf(field).multi) || (isServerPath(field) && kinds.get(titles.get(field)).multi),
          pick: isServerPath(field) ? kinds.get(titles.get(field)).pick : null,
          // Written by csvmax, or (a link column outside its base) not here: shown, never edited.
          fixed: isFixed(field),
        }))
      : [],
  /** The rows the filters pass, in the order shown (sorted, else file order; grouped, group by group). */
  rows: () => (table && ready ? viewRows().slice() : []),
  undo: () => table?.undo(),
  redo: () => table?.redo(),
  /** A change to how the gallery and popup show (App's setCard) as one step in the history: undo() and redo() replay it. */
  step(undo, redo) {
    if (table && ready) table.modules.history.action('view', VIEW_STEP, { undo, redo })
  },
  /** Whether a row is still in the table (an undo can take an added one away). */
  has: (row) => !!table && table.rowManager.rows.includes(row),
  text: (row, field) => String(row.data[field] ?? ''),
  /** Whether a field has something to show for a row: text, a Button (grayed out ones too), or a box or stars (empty ones too). */
  shows: (row, field) => isButton(field) || isMark(field) || String(row.data[field] ?? '') !== '',
  /**
   * A Checkbox or Rating field changed from the popup, as a click or a key in the grid does it: stars null toggles the
   * box; else the rating it gets, the same one again (again) clearing it, 0 none.
   */
  mark(row, field, stars, again = true) {
    if (!table || !ready || !table.rowManager.rows.includes(row)) return
    const cell = row.getCell(field)
    if (cell) stars === null ? toggleChecks([cell]) : rate([cell], stars, again)
  },
  /** The number a row shows in the row-number column. */
  position: (row) => row.position,
  /** Scroll a row into view in the table and give the table the keys back (the card popup closed on it). */
  reveal(row) {
    if (!table || !ready || !row.isDisplayed()) return
    table.rowManager.scrollToRow(row, 'nearest', false).catch(() => {})
    table.rowManager.element.focus({ preventScroll: true })
  },
  /** Whether the shown rows are sorted or grouped: cards can't be dragged then (their order is the sort's or the groups'). */
  sorted: () => sorted || grouping.length > 0,
  /**
   * A cell as the grid shows it: chips, typed text, rendered Markdown, a link, a formula's result, in a
   * .card-value box marked .cell-invalid with the reason as its title. lines is the room it has. In a popup
   * (popup), a multi-select or link field's chips each have a × that takes the value out at once (one ⌘Z), and a
   * click on a link chip opens its row on top (open-link).
   */
  value(row, field, lines = Infinity, popup = false) {
    const text = String(row.data[field] ?? '')
    const box = document.createElement('div')
    box.className = 'card-value'
    const problem = cellProblem(field, text)
    if (problem) {
      box.classList.add('cell-invalid')
      box.title = problem
    }
    const editable = popup && !isFixed(field)
    const without = (parts, join) => (v) => galleryApi.edit(row, field, join(parts(String(row.data[field] ?? '')).filter((x) => x !== v)))
    let node
    if (popup && text && isLink(field)) {
      node = linksNode(field, text, lines, editable ? without(linkValues, joinLinks) : null)
      node.addEventListener('click', (e) => openLinkChip(e, field, true))
    } else if (isButton(field)) node = buttonNode(field, row)
    else if (editable && text && multiChips(field)) node = chipsNode(table, field, text, lines, without((t) => chipParts(t, true), joinParts))
    else node = valueNode(table, field, shownCell(field, text), lines)
    if (node) box.append(node)
    else box.textContent = shownCell(field, text)
    return box
  },
  /**
   * The grid's own editor for a typed or chips field, as plain DOM ({ input, focus }), under anchor; null
   * for the others (and for text with line breaks), which edit as text. save(text) or cancel() ends it.
   */
  editor(row, field, { anchor, bounds = null, save, cancel }) {
    const value = String(row.data[field] ?? '')
    if (pairOf(field)) return chipField(field, { value, anchor, bounds, save, cancel })
    if (value.includes('\n')) return null
    const kind = kindOf(field)
    if (kind === 'typed') return typedField({ value, type: typeOf(field), anchor, bounds, save, cancel })
    if (kind === 'chips') return chipField(field, { value, anchor, bounds, save, cancel })
    return null
  },
  /** A Server path column's picker settings, for server.js pickPath. */
  pathOptions: (field) => pathOptions(field),
  /** Write a cell as an edit in the grid would: one step in the history, formulas and sort following. */
  edit(row, field, text) {
    if (!table || !writable(field) || !table.rowManager.rows.includes(row)) return
    row.getCell(field)?.getComponent().setValue(text)
  },
  /** Move a row before or after another shown one, as a row drag does; hidden rows keep their places. */
  move(row, target) {
    if (!table || sorted || grouping.length) return
    moveRows([row], viewRows(), target)
  },
  /** Delete a card's row: one ⌘Z puts it back in its place. */
  delete(row) {
    if (table && table.rowManager.rows.includes(row)) table.deleteRow(row.getComponent())
  },
  /** A copy of a row's cells just below it in the file (one ⌘Z), with the next Auto-numbers; the copy's row. */
  async duplicate(row) {
    if (!table || !ready || !table.rowManager.rows.includes(row)) return null
    const blank = blankRow()
    const data = Object.fromEntries(csvFields().map((f) => [f, isAuto(f) ? blank[f] : (row.data[f] ?? '')]))
    const copy = await table.addRow(data, false, row.getComponent())
    resortSoon()
    return copy._getSelf()
  },
  /** "+ New card": an empty row at the end of the file, or top first (one ⌘Z), kept shown there until its first edit. */
  async add(top = false) {
    if (!table || !ready) return null
    return (await addBlank(top))._getSelf()
  },
}

// --- Grouping ------------------------------------------------------------
//
// Group by up to GROUP_LEVELS columns, one inside another, with Tabulator's GroupRows: a group per distinct cell
// text (trimmed; a multi-select chips cell by its exact combination of chips, "A, B", as Airtable does), empty
// cells in an "(Empty)" group, always last. Groups are sorted by their values the way the column sorts, A→Z or
// Z→A per level; rows inside keep the table's sort (or file order), and the filters apply before grouping. A
// header shows the column's name, the value as its cells show it and the row count, and (when every level can be
// written) a + that adds a row with the group's values. A click on a header collapses or expands it; the view
// keeps the default (groupsClosed: Collapse all) and the groups that are the other way (toggled). Summaries show
// under each group too. Dragging rows into another group writes its values into them (one step), refused for a
// level that can't be written (a formula, lookup or rollup, an auto-number, a link).

// The levels as fields now: [{ field, title, dir }].
let grouping = []
// A group header's element → its group (Tabulator's), for clicks and drops on it.
let groupOfElement = new WeakMap()

const groupedBy = (field) => grouping.some((g) => g.field === field)
/** Whether a change to a column's cells can move rows: it is sorted or grouped by. */
const ordersBy = (field) => groupedBy(field) || (!!table && table.getSorters().some((s) => s.field === field))

/**
 * The group a row's cell puts it in: its text trimmed, a multi-select chips cell's chips as they show, '' for empty;
 * a Checkbox or Rating cell as the column writes its value (a blank checkbox in the unchecked group).
 */
function groupKey(field, data) {
  const text = String(data[field] ?? '')
  if (!text.trim()) return isCheck(field) ? types.formatValue(0, typeOf(field)) : ''
  if (multiChips(field)) return joinParts(chipParts(text, true))
  if (isLink(field)) return joinLinks(linkValues(text))
  // Checkboxes and ratings by what they read as, written the column's way: TRUE and true in one group.
  if (isMark(field)) {
    const v = types.read(text, typeOf(field))
    if (v !== null) return types.formatValue(v, typeOf(field))
  }
  return text.trim()
}

/** Why rows can't be given a value of this column by moving them into its group, or ''. */
function fixedWhy(field) {
  if (isButton(field)) return `${titles.get(field)} is a button, worked out per row`
  if (isFormula(field)) return `${titles.get(field)} is worked out`
  if (isAuto(field)) return `${titles.get(field)} is numbered by CSVmax`
  if (isLink(field)) return `${titles.get(field)} is a link: pick its rows in the cell`
  return ''
}

const firstRowOf = (group) => (group.groupList.length ? firstRowOf(group.groupList[0]) : group.rows[0])

/** A level's groups in its order, (Empty) last whichever way; then the levels inside each. */
function sortGroups(list, level) {
  const g = grouping[level]
  if (!g) return
  const sign = g.dir === 'desc' ? -1 : 1
  const type = typeOf(g.field)
  // A Button column by its cells' text (the button's target), as it sorts; a formula shown as chips as a chips column.
  const formula = isFormula(g.field) && !isButton(g.field) && !isChipFormula(g.field) && formulaLib
  const value = (group) => results.get(firstRowOf(group)?.data)?.[g.field] ?? null
  // A chips column's groups in its options' order (a combination by its chips' places, one by one), as Airtable's
  // single and multiple selects; values that aren't options after them, A→Z.
  const place = isChips(g.field) ? new Map(shownOptions(table, g.field).options.map((o, i) => [chipKey(o.name), i])) : null
  const places = (key) => chipParts(key, multiChips(g.field)).map((v) => place.get(chipKey(v)) ?? Infinity)
  const byPlace = (a, b) => {
    const x = places(a.key)
    const y = places(b.key)
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] === Infinity ? 1 : y[i] === Infinity ? -1 : x[i] - y[i]
    return x.length - y.length || collator.compare(a.key, b.key)
  }
  const compare = (a, b) =>
    formula ? formulaLib.compare(value(a), value(b), 'asc')
    : place ? byPlace(a, b)
    : type ? types.compare(a.key, b.key, type)
    : collator.compare(a.key, b.key)
  // A Checkbox column's unchecked group can be blank: it sorts as unchecked, not last.
  const last = (x) => x.key === '' && !isCheck(g.field)
  list.sort((a, b) => last(a) - last(b) || sign * compare(a, b))
  for (const x of list) if (x.groupList.length) sortGroups(x.groupList, level + 1)
}

/** A group header: the column's name, the value as its cells show it (or "(Empty)"), the count and a +. Built as text. */
const groupHeader = (level) => (value, count, data, component) => {
  const group = component._getSelf()
  groupOfElement.set(group.element, group)
  // Tabulator's own look for group rows (red spans, a gray band) is dropped for the app's (table.css .csv-group).
  group.element.classList.replace('tabulator-group', 'csv-group')
  const { field, title } = grouping[level] ?? {}
  const head = document.createElement('span')
  head.className = 'group-head'
  const name = document.createElement('span')
  name.className = 'group-name'
  name.textContent = title ?? ''
  const shown = document.createElement('span')
  shown.className = 'group-value'
  const check = field !== undefined && isCheck(field) ? types.isChecked(value, typeOf(field)) : null
  if (check !== null) {
    // A box and what it means: the box alone says little in a header.
    shown.classList.add('group-check')
    shown.append(checkNode(check), check ? 'Checked' : 'Unchecked')
  } else if (value === '' || field === undefined) {
    shown.classList.add('group-empty')
    shown.textContent = '(Empty)'
  } else {
    const text = shownCell(field, value)
    const node = valueNode(table, field, text, 1)
    if (node) shown.append(node)
    else shown.textContent = text
  }
  const n = document.createElement('span')
  n.className = 'group-count'
  n.textContent = `${count.toLocaleString()} ${count === 1 ? 'row' : 'rows'}`
  head.append(name, shown, n)
  if (grouping.every((g) => !fixedWhy(g.field))) {
    const add = document.createElement('button')
    add.type = 'button'
    add.className = 'group-add'
    add.title = 'Add a row to this group'
    add.setAttribute('aria-label', 'Add a row to this group')
    add.innerHTML = icon('plus')
    head.append(add)
  }
  return head
}

/** Whether a group shows its rows: the default, unless it was toggled the other way. */
const groupOpen = (value, count, data, component) => toggled.has(JSON.stringify(component._getSelf().getPath())) === groupsClosed

/** The rows the filters pass, in the order the view shows them: group by group when grouped (collapsed ones too). */
function viewRows() {
  if (!grouping.length || !table.options.groupBy) return table.rowManager.getRows('active')
  const out = []
  const walk = (list) => {
    for (const g of list) {
      if (g.groupList.length) walk(g.groupList)
      else for (const r of g.rows) out.push(r)
    }
  }
  walk(table.modules.groupRows.groupList)
  return out
}

/** Run a change to which rows show (grouping, collapsing), keeping the selected cell on its row if it still shows. */
function keepingRows(change) {
  const ranges = table.modules.selectRange
  const active = ready ? ranges?.getActiveCell() : null
  change()
  if (!active) return
  if (table.rowManager.getDisplayRows().includes(active.row)) ranges.resetRanges().setBounds(active, undefined, true)
  else selectNothing(ranges)
}

/** Group by grouping as it is now (or not at all), and tell App. */
function applyGrouping() {
  if (!table || !ready) return
  const o = table.options
  o.groupHeader = grouping.map((_, i) => groupHeader(i))
  o.groupStartOpen = grouping.map(() => groupOpen)
  keepingRows(() => table.setGroupBy(grouping.length ? grouping.map((g) => (data) => groupKey(g.field, data)) : false))
  remeasure()
  host.value.classList.toggle('grouped', grouping.length > 0)
  host.value.classList.toggle('rows-movable', !sorted || grouping.length > 0)
  emit('group', grouping.map(({ field, title, dir }) => ({ field, title, dir })))
}

/** Group again from the rows as they are: a grouped column's cells changed, or what a header shows. */
function regroup() {
  if (!table || !ready || !grouping.length) return
  keepingRows(() => table.modules.groupRows.refreshData(true))
  remeasure()
}

/** The levels from the Group panel, [{ field, dir }]: another column, order or set of them starts every group open. */
function setGroups(list) {
  if (!table || !ready) return
  const next = list
    .filter((g) => titles.has(g.field))
    .slice(0, GROUP_LEVELS)
    .map((g) => ({ field: g.field, title: titles.get(g.field), dir: g.dir === 'desc' ? 'desc' : 'asc' }))
  if (next.map((g) => g.field).join() !== grouping.map((g) => g.field).join()) {
    groupsClosed = false
    toggled.clear()
  }
  grouping = next
  groupBy = grouping.map(({ title, dir }) => ({ title, dir }))
  applyGrouping()
  emitView()
}

/** The view's levels as fields of this build, once it is built; ones whose column is gone are left out. */
function restoreGrouping() {
  const byTitle = new Map(fieldsInOrder().map((f) => [titles.get(f), f]))
  grouping = groupBy.filter((g) => byTitle.has(g.title)).map((g) => ({ field: byTitle.get(g.title), title: g.title, dir: g.dir === 'desc' ? 'desc' : 'asc' }))
  if (grouping.length) applyGrouping()
  else emit('group', [])
}

/** A column grouped by is gone (deleted, an add undone): its level goes with it. */
function dropGoneLevels() {
  if (grouping.some((g) => !titles.has(g.field))) setGroups(grouping)
}

/**
 * Taller rows measure their height again after grouping changes which rows show (grouping on or off, a group
 * opened): rows sized while off the page, as in a collapsed group, kept a one-line height in their short cells.
 * Rows on screen measure now, the rest when they scroll into view.
 */
function remeasure() {
  if (props.lines > 1) for (const r of table.rowManager.rows) r.reinitializeHeight()
}

/** Collapse or expand a group from its header. */
function toggleGroup(group) {
  keepingRows(() => group.toggleVisibility())
  if (group.visible) remeasure()
  const key = JSON.stringify(group.getPath())
  if (group.visible === groupsClosed) toggled.add(key)
  else toggled.delete(key)
  emitView()
}

/** Collapse all or Expand all, at every level. */
function setAllGroups(open) {
  if (!table || !ready || !grouping.length) return
  groupsClosed = !open
  toggled.clear()
  const walk = (list) => {
    for (const g of list) {
      g.visible = open
      walk(g.groupList)
    }
  }
  walk(table.modules.groupRows.groupList)
  regroup()
  emitView()
}

/** A click on a group header: its + adds a row to it, anywhere else collapses or expands it. */
function onGroupClick(e) {
  const el = e.target.closest?.('.csv-group')
  const group = el && host.value.contains(el) ? groupOfElement.get(el) : null
  if (!group) return
  e.stopPropagation()
  if (e.target.closest('.group-add')) addToGroup(group)
  else toggleGroup(group)
}

/** A group's values by field, [field, value] for each level down to it. */
const levelValues = (group) => group.getPath().map((value, i) => [grouping[i].field, value])

/** The values to give a row inserted next to row so it stays in row's group (the levels that can be written). */
function groupValuesOf(row) {
  const group = grouping.length ? row.modules.group : null
  return group ? Object.fromEntries(levelValues(group).filter(([f]) => writable(f))) : null
}

/** A group's +: a row with its values (after its last row in the file), its parents opened, edited as + Add row does. */
async function addToGroup(group) {
  if (!table || !ready) return
  for (let g = group; g; g = g.parent || null) {
    if (g.visible === true) continue
    g.visible = true
    const key = JSON.stringify(g.getPath())
    if (groupsClosed) toggled.add(key)
    else toggled.delete(key)
  }
  emitView()
  remeasure()
  const rows = group.getRows(false, true)
  const row = await addBlank(false, Object.fromEntries(levelValues(group)), rows.at(-1) ?? null)
  await editAdded(row, false)
}

/**
 * Rows dropped into another group (on one of its rows, or its header): its values go into their cells, and unless
 * sorted they move there in the file as a drag in an ungrouped table does, all as one step. Refused, with a note,
 * when a level that differs can't be written.
 */
function dropInGroup(rows, order, target) {
  const group = target.group ?? target.row?.modules.group
  if (!group) return
  const writes = []
  for (const [field, value] of levelValues(group)) {
    for (const row of rows) if (groupKey(field, row.data) !== value) writes.push({ row, field, text: value })
  }
  const fixed = writes.find((w) => fixedWhy(w.field))
  if (fixed) return emit('note', `Can’t move ${rows.length > 1 ? 'these rows' : 'this row'} there: ${fixedWhy(fixed.field)}`)
  const was = new Map(table.rowManager.rows.map((r, i) => [r, i]))
  const next = !sorted && target.row ? movedOrder(rows, order, target) : null
  const changes = writeRows(writes)
  if (next) reorder(next)
  if (!changes.length && !next) return
  table.modules.history.action('groupMove', rows[0], { changes, from: next ? next.map((r) => was.get(r)) : null })
  regroup()
  const n = changes.length
  if (n) emit('note', `Moved ${n === 1 ? 'a row' : `${n.toLocaleString()} rows`} to ${group.getPath().map((v) => v || '(Empty)').join(' › ')}`)
}

HistoryModule.undoers.groupMove = function (action) {
  for (const c of action.data.changes) c.row.updateData(c.from)
  if (action.data.from) HistoryModule.undoers.rowOrder.call(this, action)
  regroup()
}
HistoryModule.redoers.groupMove = function (action) {
  if (action.data.from) HistoryModule.redoers.rowOrder.call(this, action)
  for (const c of action.data.changes) c.row.updateData(c.to)
  regroup()
}

// --- Table ---------------------------------------------------------------

// Tabulator sorts only when asked, so a sorted view would keep an edited row
// where it was. Edits, pastes, undo and redo, cleanups and formula results that
// change a sorted column sort it again (by the column's own sorter, typed or
// not); the selected cell goes with its row and scrolls into view. File order,
// and so the CSV, never changes.
let resortTimer
function resortSoon() {
  if (!sorted && !grouping.length) return
  clearTimeout(resortTimer)
  resortTimer = setTimeout(resort)
}

function resort() {
  if (!table || !ready) return
  // An editor would be torn down by the redraw; wait for it to close.
  if (table.modules.edit?.currentCell) return (resortTimer = setTimeout(resort, 200))
  const sorters = table.getSorters()
  if (!sorters.length && !grouping.length) return
  const ranges = table.modules.selectRange
  const active = ranges?.getActiveCell()
  const before = table.rowManager.getDisplayRows()
  if (sorters.length) table.setSort(sorters.map((s) => ({ column: s.field, dir: s.dir })))
  else table.modules.groupRows.refreshData(true)
  const after = table.rowManager.getDisplayRows()
  if (!active || after.every((row, i) => row === before[i])) return
  // A selection is kept by position; move it to where its cell's row went.
  ranges.resetRanges().setBounds(active, undefined, true)
  // Rows off screen aren't drawn, so autoScroll can't measure them; scroll to the row first.
  table.rowManager.scrollToRow(active.row, 'nearest', false).then(() => {
    if (table && active.row.getElement().isConnected) ranges.autoScroll(ranges.activeRange, active.row.getElement(), active.column.getElement())
  })
}

function report(shown) {
  if (!table || !ready) return
  emit('count', {
    rows: table.getDataCount(),
    shown: shown ?? table.getDataCount('active'),
    columns: titles.size,
  })
}

/** The quick filter and the column filters together: a row has to pass both. */
function applyFilter() {
  if (!table || !ready) return
  const q = props.filter.trim().toLowerCase()
  const fields = fieldsInOrder().filter((f) => table.getColumn(f).isVisible())
  const quick = q && ((data) => fields.some((f) => String(data[f] ?? '').toLowerCase().includes(q)))
  const rules = compile(props.rules, filterValues)
  if (!quick && !rules) return table.clearFilter()
  table.setFilter((data) => data === pinned || ((!quick || quick(data)) && (!rules || rules(data))))
}

/** Room for the longest row number; Copy as SVG draws just that. */
const numberWidth = (n) => Math.round(Math.max(44, String(n).length * 8 + 24) * props.scale)
/** The gutter: the grip and the checkbox, then the number. */
const rowHeaderWidth = (n) => numberWidth(n) + Math.round(GUTTER_CONTROLS * props.scale)

/**
 * Room for the longest row number. That column isn't in getColumns(), so this
 * reaches in; the definition is updated too, or the next redraw resets it.
 */
function fitRowHeader() {
  const col = table.columnManager.rowHeader
  if (!col) return
  col.definition.width = rowHeaderWidth(table.getDataCount())
  col.setWidth(col.definition.width)
}

/**
 * Size a column to its content again, capped at MAX_WIDTH. Tabulator's public
 * setWidth(true) skips the cap and pins the width, so this goes through the
 * internal column the way the initial layout does. A column the user dragged
 * keeps its width.
 */
function refit(col) {
  const c = col._column
  // Hidden, it is measured once shown (see Hidden and shown again).
  if (!host.value.offsetWidth) unmeasured.add(c.getField())
  c.maxInitialWidth = Math.round(MAX_WIDTH * props.scale)
  c.reinitializeWidth()
}

/**
 * After every automatic sizing (a build, show, refit or add; Tabulator's column-width-fit-after):
 * no narrower than AUTO_MIN_WIDTH, or NEW_WIDTH for a fresh column still empty. Not a column the user
 * sized (a drag or a double-click on the edge), nor one never measured: hidden since the build, its
 * width stays null so showing it measures it.
 */
function fitFloor(c) {
  const field = c.getField()
  if (!titles.has(field) || c.widthFixed || c.width == null) return
  // Measured while hidden: Tabulator found nothing to measure, took the header's width away and left the cells
  // theirs. Both get the width back (see Hidden and shown again).
  if (!host.value.offsetWidth) return c.setWidthActual(c.width)
  if (fresh.has(field) && table.rowManager.rows.some((r) => (r.data[field] ?? '') !== '')) fresh.delete(field)
  const floor = Math.round((fresh.has(field) ? NEW_WIDTH : AUTO_MIN_WIDTH) * props.scale)
  if (c.width < floor) c.setWidthActual(floor)
}

/**
 * A column just added empty ("+", Insert column, a wider paste, or its redo): NEW_WIDTH to
 * start with, wider when its name or cells need it, up to the cap. Not a dragged width: the next
 * measuring once it has cells sizes it to them, as does a reload.
 */
function startWide(col) {
  const c = col?._column
  if (!c || c.widthFixed) return
  fresh.add(c.getField())
  const start = Math.round(NEW_WIDTH * props.scale)
  if (c.width < start) c.setWidthActual(start)
}

// --- Hidden and shown again ------------------------------------------------
//
// The grid is hidden (display: none, active false) under the Text tab and, in a base, while another table shows.
// Tabulator still redraws it then (its resize observer sees it shrink to nothing): the virtual renderer takes every
// row out and can't draw any, keeping the padding above them, and the browser forgets how far it was scrolled. Shown
// again it started blank, with rows drawn under a gap or at another place once scrolled. So the row at the top is
// kept when it hides, and the grid is drawn from there when it shows. A column sized while hidden (refit) has its
// header and cells keep the width they had, and is sized again once shown.

// { row, past (pixels scrolled past its top), left (scrolled sideways) } while hidden, else null.
let place = null
// Fields of the columns to size once shown (refit).
const unmeasured = new Set()

function keepPlace() {
  place = null
  if (!table || !ready || !host.value.offsetWidth) return
  const holder = table.rowManager.element
  const row = table.rowManager.renderer.visibleRows()[0]
  if (row) place = { row, past: holder.scrollTop - row.getElement().offsetTop, left: holder.scrollLeft }
}

function backInPlace() {
  if (!table || !ready || !host.value.offsetWidth) return
  const rows = table.rowManager
  if (place) {
    const holder = rows.element
    const { row, past, left } = place
    place = null
    // The window it draws is worked out from the height it has now, not the nothing it had while hidden.
    rows.adjustTableSize()
    if (rows.getDisplayRows().includes(row)) {
      rows.renderer.scrollToRow(row)
      holder.scrollTop += past
    } else rows.redraw(true)
    holder.scrollLeft = left
  }
  if (!unmeasured.size) return
  // Once its rows are drawn: they are what it is measured by.
  for (const field of unmeasured) {
    const col = table.getColumn(field)
    if (col && !col._column.widthFixed) refit(col)
  }
  unmeasured.clear()
  // Wrapped rows were measured at the old widths.
  if (props.lines > 1) {
    rows.normalizeHeight(true)
    rows.reRenderInPosition()
  }
}

watch(
  () => props.active,
  // Before the grid is hidden; shown, once it is laid out again.
  (on) => (on ? nextTick(backInPlace) : keepPlace()),
  { flush: 'sync' }
)

/**
 * Re-zoom in place. Text and padding scale linearly, so every column's width is
 * scaled by the same ratio rather than re-measured: Tabulator can only measure
 * the rows on screen, and after a sort or scroll those may not be the widest.
 */
function applyScale(scale, previous) {
  host.value.style.setProperty('--grid-scale', String(scale))
  if (!table || !ready) return
  const ratio = scale / previous
  fitRowHeader()
  for (const col of table.getColumns()) {
    const c = col._column
    if (!titles.has(col.getField())) continue
    c.setMinWidth(Math.round(MIN_WIDTH * scale))
    c.maxInitialWidth = Math.round(MAX_WIDTH * scale)
    // Hidden since the build, so never measured: scaling no width gave it the minimum, and
    // showing it only measures a column with none.
    if (c.width == null) continue
    // Not rounded: rounding at every step would shrink tight columns until they clip.
    const width = c.getWidth() * ratio
    // setWidthActual leaves a column auto-sized, so a rename can still refit it.
    c.widthFixed ? c.setWidth(width) : c.setWidthActual(width)
  }
  // Re-measure row heights; a forced redraw would re-measure column widths too.
  table.rowManager.reinitialize()
  table.redraw()
}

/** Change how many lines a cell shows. Column widths stay; rows are redrawn to their new height. */
function applyLines(lines) {
  host.value.style.setProperty('--row-lines', String(lines))
  if (!table || !ready) return
  // Rebuilds each row's cells, so the formatter picks plain or wrapped text again.
  table.rowManager.reinitialize()
  table.redraw()
}

// --- SVG -----------------------------------------------------------------

/** Font and box of the first rendered element matching selector. */
function styleOf(selector) {
  const el = host.value.querySelector(selector)
  return el && getComputedStyle(el)
}
const fontOf = (s) => ({ family: s.fontFamily, size: parseFloat(s.fontSize), weight: s.fontWeight })

/**
 * Chip padding, corners and spacing, and paint(color) → { fill, ink }, read off
 * probe chips in the grid so zoom and theme apply.
 */
function chipLook() {
  const holder = host.value.querySelector('.tabulator-tableholder')
  const list = document.createElement('span')
  list.className = 'chip-list'
  const probe = chipNode('', COLORS.orange)
  list.append(probe)
  holder.append(list)
  const s = getComputedStyle(probe)
  const look = {
    padX: parseFloat(s.paddingLeft),
    radius: parseFloat(s.borderTopLeftRadius),
    gap: parseFloat(getComputedStyle(list).columnGap) || 0,
  }
  list.remove()
  const paints = new Map()
  look.paint = (color) => {
    const key = `${color.hue}/${color.sat}`
    if (!paints.has(key)) {
      const chip = chipNode('', color)
      holder.append(chip)
      const cs = getComputedStyle(chip)
      paints.set(key, { fill: cs.backgroundColor, ink: cs.color })
      chip.remove()
    }
    return paints.get(key)
  }
  return look
}

/** A checked box's fill and tick color as the theme draws them (table.css .cell-check.on), read off a probe. */
function checkPaint() {
  const probe = checkNode(true)
  host.value.querySelector('.tabulator-tableholder').append(probe)
  const s = getComputedStyle(probe)
  const paint = { check: s.backgroundColor, checkInk: s.color }
  probe.remove()
  return paint
}

/**
 * The grid as an SVG picture, as it is shown: filtered rows in sorted order,
 * columns in their order and at their widths, at the current zoom and theme.
 * Sizes and fonts are read off the rendered grid so the picture matches it.
 */
function toSvg() {
  if (!table || !ready) return null
  const sorter = table.getSorters()[0]
  const cols = table.getColumns().filter((c) => titles.has(c.getField()) && c.isVisible())
  if (!cols.length) return null
  const fields = cols.map((c) => c.getField())
  const all = viewRows().map((r) => r.data)
  // Markdown cells as the text they show, the syntax gone, <sup> and <sub> marked (svg.js draws them).
  const shown = fields.map((f) => (markdownLib && isMarkdown(f) ? (value) => markdownLib.plain(value, true) : null))
  const raw = all.slice(0, SVG_ROWS)
  // As cells show them: Markdown without its syntax, numbers rounded to Show decimals.
  // A Button as its label.
  const rows = raw.map((d) => fields.map((f, i) => (isButton(f) ? buttonLabel(f, d) : shown[i] ? shown[i](d[f] ?? '') : shownCell(f, d[f] ?? ''))))

  const root = getComputedStyle(document.documentElement)
  const color = (name) => root.getPropertyValue(`--${name}`).trim()
  const head = styleOf('.tabulator-header')
  const title = styleOf('.tabulator-col.tabulator-sortable .tabulator-col-title')
  const content = styleOf('.tabulator-col.tabulator-sortable .tabulator-col-content')
  const sort = styleOf('.tabulator-col.tabulator-sortable .tabulator-col-sorter')
  const look = {
    colors: {
      surface: color('surface'),
      bg: color('bg'),
      ink: color('ink'),
      muted: color('muted'),
      line: color('line'),
      lineSoft: color('line-soft'),
      edge: color('edge'),
      blue: color('blue'),
      red: color('red'),
      invalid: color('invalid'),
      link: color('link'),
      star: color('star'),
      ...checkPaint(),
    },
    header: {
      font: fontOf(title),
      height: host.value.querySelector('.tabulator-header').offsetHeight,
      rule: parseFloat(head.borderBottomWidth),
      padLeft: parseFloat(content.paddingLeft),
      padRight: parseFloat(content.paddingRight) + parseFloat(title.paddingRight),
      sorterRight: parseFloat(sort.right),
    },
  }
  const rowEl = host.value.querySelector('.tabulator-row')
  if (rows.length && rowEl) {
    const cell = styleOf('.tabulator-row .tabulator-cell:not(.tabulator-row-header):not(.tabulator-editing)')
    const number = styleOf('.tabulator-row .tabulator-row-header')
    const rule = parseFloat(getComputedStyle(rowEl).borderBottomWidth)
    look.cell = {
      font: fontOf(cell),
      // A one-line row's; rows on screen may be taller, wrapped.
      height: parseFloat(cell.paddingTop) + parseFloat(cell.lineHeight) + parseFloat(cell.paddingBottom) + rule,
      rule,
      padLeft: parseFloat(cell.paddingLeft),
      padRight: parseFloat(cell.paddingRight),
      padTop: parseFloat(cell.paddingTop),
      lineHeight: parseFloat(cell.lineHeight),
      lines: props.lines,
    }
    look.number = { font: fontOf(number), padRight: parseFloat(number.paddingRight) }
    if (fields.some(isChips)) look.chip = chipLook()
  }
  // The summary row as the footer shows it, read off its first summary.
  const calcs = table.modules.columnCalcs.botRow?.getData() ?? {}
  const summaryOf = (field) => {
    const fn = summaryFn(field)
    return fn && calcs[field] ? { label: summary.summaryOf(fn).short, text: calcs[field] } : null
  }
  const foot = host.value.querySelector('.tabulator-calcs-bottom')
  const shownSummary = foot?.querySelector('.summary')
  if (shownSummary) {
    const cell = getComputedStyle(shownSummary.parentElement)
    look.footer = {
      label: fontOf(getComputedStyle(shownSummary.querySelector('.summary-label'))),
      value: fontOf(getComputedStyle(shownSummary.querySelector('.summary-value'))),
      rule: parseFloat(styleOf('.tabulator-footer').borderTopWidth),
      height: foot.offsetHeight + parseFloat(styleOf('.tabulator-footer').borderTopWidth),
      padLeft: parseFloat(cell.paddingLeft),
      padRight: parseFloat(cell.paddingRight),
      gap: parseFloat(getComputedStyle(shownSummary).columnGap) || 0,
    }
  }

  const svg = tableToSvg({
    columns: cols.map((c, i) => ({
      title: titles.get(fields[i]),
      width: c.getWidth(),
      sort: sorter?.field === fields[i] ? sorter.dir : null,
      chip: isChips(fields[i])
        ? (value) =>
            !String(value ?? '') || (isFormula(fields[i]) && cellProblem(fields[i], String(value)))
              ? null
              : chipParts(String(value), settingsOf(fields[i]).multi).map((part) => ({
                  text: part,
                  ...look.chip.paint(chipColor(table, fields[i], part)),
                }))
        : null,
      // By the cell's own text: a rounded number isn't in its column's format.
      invalid: (value, r) => !!cellProblem(fields[i], String(raw[r][fields[i]] ?? '')),
      link: isUrl(fields[i]) ? (value) => !!linkOf(value) : isEmail(fields[i]) ? (value) => isEmailText(value) : null,
      mark: isMark(fields[i]) ? (value) => markOf(fields[i], value) : null,
      summary: summaryOf(fields[i]),
    })),
    rows: look.cell ? rows : [],
    numberWidth: numberWidth(table.getDataCount()),
    look,
  })
  return { svg, rows: look.cell ? rows.length : 0, total: all.length }
}

function build() {
  // Header row turned on or off: the same columns under new names (A, B… or the first row's).
  // Their settings follow them by position (see renameByPosition); formula columns keep theirs.
  const toggled = table && ready && props.doc && builtHeader !== null && builtHeader !== props.doc.header
  const before = toggled ? csvFields().map((f) => titles.get(f)) : null
  // The column each formula column follows, as it is now.
  if (toggled) formulaView()
  stopShift?.()
  stopShift = null
  table?.destroy()
  table = null
  ready = false
  pending = false
  titles = new Map()
  nextField = 0
  fresh.clear()
  place = null
  unmeasured.clear()
  chipColorCache.clear()
  autoCounts.clear()
  autoRepeats.clear()
  fieldDialog.value = null
  replacing.value = null
  splitting.value = null
  deduping.value = null
  reviewing.value = null
  suggestions = []
  clearTimeout(suggestTimer)
  formulas.clear()
  results = new WeakMap()
  dirty.clear()
  clearTimeout(recomputeTimer)
  clearTimeout(resortTimer)
  endDrag()
  checked.clear()
  lastChecked = null
  selectAll = null
  sorted = false
  pinned = null
  grouping = []
  groupOfElement = new WeakMap()
  adding.value = null
  answerPaste(null)
  host.value.classList.remove('has-checked')
  host.value.classList.add('rows-movable')
  const doc = props.doc
  if (!doc) {
    emit('group', [])
    emit('suggestions', 0)
    emit('count', null)
    emit('sort', null)
    emit('columns', [])
    return
  }

  const fields = doc.columns.map(addTitle)
  builtHeader = doc.header
  const renamed = before ? renameByPosition(before, fields.map((f) => titles.get(f))) : null
  const columns = fields.map(column)
  // Formula columns go back where they were: right of the column they followed.
  for (const def of formulaDefs) {
    const field = `f${nextField++}`
    titles.set(field, def.name)
    formulas.set(field, { def })
    const at = def.after === null ? 0 : columns.findIndex((c) => c.title === def.after) + 1 || columns.length
    columns.splice(at, 0, formulaColumn(field))
  }
  const data = doc.rows.map((r) => {
    const row = {}
    fields.forEach((f, i) => (row[f] = r[i] ?? ''))
    return row
  })

  host.value.style.setProperty('--grid-scale', String(props.scale))
  host.value.style.setProperty('--row-lines', String(props.lines))
  table = new Tabulator(host.value, {
    data,
    columns,
    layout: 'fitData',
    height: '100%',
    placeholder: 'No rows',
    // Grip, checkbox and number; see Checking and dragging rows.
    rowHeader: {
      formatter: gutterNode,
      titleFormatter: () => {
        selectAll = document.createElement('span')
        selectAll.className = 'row-check'
        selectAll.setAttribute('role', 'checkbox')
        selectAll.title = 'Check all rows'
        paintBox(selectAll, false)
        return selectAll
      },
      headerSort: false,
      resizable: false,
      frozen: true,
      editor: false,
      tooltip: false,
      width: rowHeaderWidth(data.length),
      cssClass: 'row-gutter',
      // Blank, but always there: it keeps the summary row up while no column has a summary.
      bottomCalc: () => '',
    },
    // Rows are drawn as they scroll into view; check marks come from the checked set.
    rowFormatter: (row) => row.getElement().classList.toggle('row-checked', checked.has(row._getSelf())),
    columnDefaults: {
      editor: textEditor,
      // Third click on the sort arrow goes back to file order.
      headerSortTristate: true,
      tooltip: overflowTip,
    },
    // Clicking a header selects the column; only its arrow sorts.
    headerSortClickElement: 'icon',
    rowContextMenu: rowMenu,
    // Spreadsheet behavior: click selects, Enter or double-click edits; Delete or Backspace clears (clearKeys).
    selectableRange: 1,
    selectableRangeColumns: true,
    selectableRangeRows: true,
    editTriggerEvent: 'dblclick',
    // Copy, cut and paste are ours; see Clipboard.
    history: true,
    // Select a column by its header, then drag it.
    movableColumns: true,
    // Grouping (see Grouping): off until a view asks for it. Summaries under each group as well as the table's,
    // collapsed groups' too; a click anywhere on a header toggles it (onGroupClick), so Tabulator's arrow doesn't.
    groupBy: false,
    columnCalcs: 'both',
    groupClosedShowCalcs: true,
    groupToggleElement: false,
  })
  replaysOf.set(table, replays)

  // Groups come in their levels' order, not that of their first rows; and the rows shown are put together with
  // one array (Tabulator concatenated each group's onto all before it, slow for thousands of groups).
  const groupRows = table.modules.groupRows
  const generateGroups = groupRows.generateGroups
  groupRows.generateGroups = function (rows) {
    generateGroups.call(this, rows)
    sortGroups(this.groupList, 0)
  }
  groupRows.updateGroupRows = function (force) {
    const output = []
    if (this.blockRedraw) return output
    for (const group of this.groupList) for (const row of group.getHeadersAndRows()) output.push(row)
    if (force) this.refreshData(true)
    return output
  }
  // A group's summary row only when some column has a summary: the gutter's blank calc is the table's only.
  const calcs = table.modules.columnCalcs
  calcs.hasBottomCalcs = () => calcs.botCalcs.some((c) => titles.has(c.getField()))

  // Rows and columns being deleted: their cells' edits leave the history (see clearComponentHistory).
  table.eventBus.subscribe('row-deleting', (row) => goneRows.add(row))
  // The automatic size's floor, whichever way a column was measured.
  table.eventBus.subscribe('column-width-fit-after', fitFloor)

  // Adding a column makes Tabulator re-measure every column (a forced fitData redraw) from its
  // definition, which never has the width the user dragged: every add (the "+" column, Insert
  // column, a formula or split column, an undo or redo) snapped them all to their auto sizes.
  // The columns already there keep their widths; only the new one is measured.
  const addColumn = table.columnManager.addColumn
  table.columnManager.addColumn = async function (...args) {
    const kept = this.columns.filter((c) => c.width).map((c) => [c, c.width, c.widthFixed])
    const added = await addColumn.apply(this, args)
    for (const [c, width, fixed] of kept) {
      if (this.columns.includes(c)) fixed ? c.setWidth(width) : c.setWidthActual(width)
    }
    // Wrapped rows were measured at the re-measured widths.
    if (props.lines > 1) table.rowManager.normalizeHeight(true)
    // Added to the right of a column, Tabulator puts the header between that column and its resize
    // handle, so the new header's left edge had no handle and the old one sat on its right edge,
    // resizing the neighbor. Each handle goes back right after its own header, as after a move.
    table.modules.resizeColumns.columnLayoutUpdated(added)
    return added
  }

  // While a column is dragged, only those on its side of the freeze line take the drop.
  const mover = table.modules.moveColumn
  mover._bindMouseMove = function () {
    const frozen = !!this.moving.modules.frozen
    const holder = this.table.columnManager.contentsElement
    for (const c of this.table.columnManager.columnsByIndex) {
      const config = c.modules.moveColumn
      if (!config?.mousemove || !!c.modules.frozen !== frozen) continue
      // Tabulator adds the scroll offset to where the pointer is, which is wrong over columns that don't scroll.
      config.bound = frozen ? (e) => config.mousemove({ pageX: e.pageX - holder.scrollLeft }) : config.mousemove
      c.getElement().addEventListener('mousemove', config.bound)
    }
  }
  mover._unbindMouseMove = function () {
    for (const c of this.table.columnManager.columnsByIndex) {
      c.getElement().removeEventListener('mousemove', c.modules.moveColumn?.bound)
    }
  }

  const changed = () => emit('change')
  // A press on the summary row opens its menu; it never selects cells.
  const footer = table.modules.columnCalcs.botElement
  footer.addEventListener('mousedown', (e) => e.stopPropagation())
  footer.addEventListener('click', onSummaryClick)
  table.on('tableBuilt', () => {
    ready = true
    // The rows' container as wide as the columns, also when only group headers show (all collapsed): Tabulator's
    // virtual renderer, unlike its basic one, doesn't size it then, so it shrank to the widest header's text and
    // the headers with it (table.css). Kept by the headers' size, which any column width or visibility change moves.
    const { rowManager, columnManager } = table
    new ResizeObserver(() => rowManager.tableElement.style.setProperty('--columns-width', `${columnManager.getWidth()}px`)).observe(
      columnManager.headersElement
    )
    watchRowsShown()
    addControls()
    // Nothing selected to start with: Tabulator selects the first cell (an arrow key does that; see reselect), and
    // puts the page's text selection on it. The keys stay with the rows.
    selectNothing(table.modules.selectRange)
    if (host.value.contains(window.getSelection()?.anchorNode)) window.getSelection().removeAllRanges()
    restoreWidths()
    // Columns were sized before their summaries were in.
    for (const field of fieldsInOrder()) {
      const col = table.getColumn(field)
      if (summaries.has(titles.get(field)) && !col._column.widthFixed) refit(col)
    }
    applyFreeze()
    // The sort from last time, if its column is still there.
    const sortField = sortBy && fieldsInOrder().find((f) => titles.get(f) === sortBy.title)
    if (sortField) table.setSort(sortField, sortBy.dir)
    applyFilter()
    restoreGrouping()
    report()
    emitColumns()
    syncChecked()
    refreshFormulas()
    findSuggestions()
    recheckAuto()
    if (fieldsInOrder().some(isMarkdown)) loadMarkdownLib()
    // Chips columns saved before options get theirs; values new to open ones join them.
    if (syncOptions() || renamed) emitView()
    if (renamed?.size) emit('renamed', [...renamed])
    setTimeout(() => loadFieldDialog().catch(() => {}), 1000)
    emit('built')
  })
  table.on('dataChanged', () => {
    recolorChips()
    recheckAuto()
    changed()
    suggestLater()
    syncSoon()
  })
  // Every way a cell of the file changes, and every way a row arrives, including undo.
  table.eventBus.subscribe('cell-value-changed', (cell) => {
    if (!isFormula(cell.column.getField())) markDirty(cell.row)
    if (ordersBy(cell.column.getField())) resortSoon()
  })
  table.eventBus.subscribe('row-added', markDirty)
  // Any cell's text, edited or worked out, and any change to which rows show and in what order.
  table.eventBus.subscribe('cell-value-save-after', touch)
  for (const event of ['dataFiltered', 'dataSorted', 'rowAdded', 'rowDeleted', 'historyUndo', 'historyRedo', 'tableBuilt']) table.on(event, touch)
  // Undoing a delete puts the row back without renumbering the rows.
  const replayed = (type) => {
    // A view setting's step changes nothing in the file.
    if (type === 'view') return
    // An undo took the added row away.
    if (pinned && !table.rowManager.rows.some((r) => r.data === pinned)) pinned = null
    table.rowManager.regenerateRowPositions()
    // Rows a replay puts back or takes out reach the summary row only once they are shown.
    table.recalc()
    changed()
    resortSoon()
    suggestLater()
  }
  table.on('historyUndo', replayed)
  table.on('historyRedo', replayed)
  table.on('dataFiltered', (filters, rows) => {
    report(rows.length)
    // Fired before the table takes the rows as its shown ones.
    syncChecked(rows.map((r) => r._getSelf()))
  })
  table.on('dataSorted', (sorters) => {
    const s = sorters[0]
    sorted = !!s
    host.value.classList.toggle('rows-movable', !sorted || grouping.length > 0)
    const next = s ? { title: titles.get(s.field) ?? '', dir: s.dir } : null
    emit('sort', next)
    // Until built, a sort is the one being restored.
    if (!ready || (next?.title === sortBy?.title && next?.dir === sortBy?.dir)) return
    sortBy = next
    emitView()
  })
  table.on('rowAdded', () => {
    fitRowHeader()
    report()
    syncChecked()
  })
  // The added row's first edit is done (or given up): see addRow.
  const edited = (cell) => cell.getRow().getData() === pinned && unpin()
  table.on('cellEdited', edited)
  table.on('cellEditCancelled', edited)
  table.on('rowDeleted', (row) => {
    if (row.getData() === pinned) pinned = null
    checked.delete(row._getSelf())
    if (lastChecked === row._getSelf()) lastChecked = null
    fitRowHeader()
    report()
    syncChecked()
  })
  table.on('columnMoved', columnMoved)
  // Not the gutter's header: it has no title, and a fast double click lands here too.
  table.on('headerDblClick', (e, col) => titles.has(col.getField()) && openField(col))
  // Dragged, or double-clicked on the edge to fit.
  table.on('columnResized', (col) => {
    const field = col.getField()
    if (!titles.has(field)) return
    widths.set(titles.get(field), col.getWidth() / props.scale)
    emitView()
  })
}

function rebuild() {
  if (props.active) build()
  else pending = true
}

watch(() => props.doc, rebuild)
watch(() => props.filter, applyFilter)
watch(() => props.rules, applyFilter, { deep: true })
watch(() => props.scale, applyScale)
watch(() => props.lines, applyLines)
watch(
  () => props.active,
  (on) => on && pending && build()
)

onMounted(() => {
  document.addEventListener('keydown', closeMenuKey, true)
  document.addEventListener('keydown', reselect, true)
  host.value.addEventListener('keydown', editKeys, true)
  host.value.addEventListener('keydown', markKeys, true)
  host.value.addEventListener('keydown', clipKeys)
  host.value.addEventListener('keydown', clearKeys)
  host.value.addEventListener('keydown', typeToEdit)
  host.value.addEventListener('paste', onPaste)
  document.addEventListener('copy', onCopyEvent, true)
  for (const type of ['pointerdown', 'mousedown', 'touchstart']) host.value.addEventListener(type, onGutterPress, true)
  host.value.addEventListener('click', onGutterClick, true)
  host.value.addEventListener('click', onGroupClick)
  // A double-click on a link chip in a cell is two clicks on it (its row opens), not an edit under the popup.
  host.value.addEventListener('dblclick', (e) => e.target.closest?.('.tabulator-cell .link-chip[data-link]') && e.stopPropagation(), true)
  document.addEventListener('pointerdown', clickAway)
  rebuild()
})
onUnmounted(() => {
  clearTimeout(galleryTimer)
  clearTimeout(recomputeTimer)
  clearTimeout(resortTimer)
  clearTimeout(suggestTimer)
  clearTimeout(syncTimer)
  document.removeEventListener('pointerdown', clickAway)
  document.removeEventListener('keydown', closeMenuKey, true)
  document.removeEventListener('keydown', reselect, true)
  document.removeEventListener('copy', onCopyEvent, true)
  endDrag()
  stopShift?.()
  table?.destroy()
})

// --- Edits from a base's apps (appbridge.js) -----------------------------------
//
// An app with edits: true changes cells, adds rows and deletes rows, each call one step in this table's history,
// through the paths the grid's own edits take (a paste's cells, + Add row's row, Delete row's), so formulas, links,
// sorting, saving and the change events follow. A row is named by its place in the file and its key: a hash of its
// file cells when the app read it, so an edit never lands on another row (one moved there, or this one edited
// since). A value is checked as its column's editor checks typing: one that doesn't fit is refused, nothing changes.

/** A row's key: a hash (cyrb53) of its file cells' text, as base 36. fields: csvFields(). */
function rowKey(row, fields) {
  const s = fields.map((f) => String(row.data[f] ?? '')).join('\u0001')
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

const STALE = 'that row changed or is gone since the app read it: read the rows again (csvmax.rows) and use the new row'

/** The row an app names (its place id and key from appRows): there, or the one row with that key elsewhere. */
function appRow(id, key) {
  if (typeof key !== 'string') throw new Error('that row was read before the table was laid out: read the rows again')
  const all = table.rowManager.rows
  const fields = csvFields()
  if (Number.isInteger(id) && all[id] && rowKey(all[id], fields) === key) return all[id]
  const same = all.filter((r) => rowKey(r, fields) === key)
  if (same.length === 1) return same[0]
  throw new Error(STALE)
}

const quoted = (v) => (typeof v === 'string' ? `“${v}”` : String(v))

/** What an app writes into a cell, as its text in the file; a throw saying why the column refuses it. */
function appText(field, name, value) {
  if (value === null || value === undefined || value === '') return ''
  const link = pairOf(field)
  if (Array.isArray(value)) {
    if (!link && !multiChips(field)) throw new Error(`${name} takes one value, not a list`)
    if (value.some((v) => typeof v !== 'string' && typeof v !== 'number')) throw new Error(`${name}: a list holds text values`)
    value = link ? joinLinks(value.map(String)) : joinParts(value.map((v) => String(v).trim()).filter(Boolean))
  } else if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${name}: ${value} isn’t a number a cell can hold`)
  else if (!['string', 'number', 'boolean'].includes(typeof value))
    throw new Error(`${name}: a value is text, a number, null, or a list for a multi-select Chips or Link column`)
  const text = String(value)
  if (link) return joinLinks(linkParts(link, text))
  const type = typeOf(field)
  const label = types.typeLabel(typeName(field))
  if (type) {
    let r = types.normalize(text, type)
    // A duration as rows() gives it: a number of seconds.
    if (typeof value === 'number' && type.type === 'duration') {
      const out = types.formatValue(value, type)
      r = types.read(out, type) === value ? { text: out } : { error: 'this column has no seconds, or the number isn’t whole seconds' }
    }
    if (r.error) throw new Error(`${name} is a ${label} column: ${quoted(value)} doesn’t fit (${r.error})`)
    return r.text
  }
  if (isChips(field)) {
    const { multi, open } = settingsOf(field)
    const parts = multi ? chipParts(text, true) : [text.trim()]
    if (open) return multi ? joinParts(parts) : parts[0]
    const known = new Map(savedOptions(table, field).map((o) => [chipKey(o.name), o.name]))
    const bad = parts.filter((p) => !known.has(chipKey(p)))
    if (bad.length)
      throw new Error(`${name} takes only its options: ${bad.map(quoted).join(', ')} ${bad.length > 1 ? 'aren’t options' : 'isn’t one'} (options: ${[...known.values()].join(', ') || 'none'})`)
    return joinParts(parts.map((p) => known.get(chipKey(p))))
  }
  const problem = cellProblem(field, text)
  if (problem) throw new Error(`${name} is a${/^[AEIOU]/.test(label) ? 'n' : ''} ${label} column: ${quoted(value)} doesn’t fit (${problem})`)
  return text
}

/** An app's values ({ column name: value }) as writes, [{ field, text }], every one checked first. */
function appWrites(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('give the values as an object by column name, as { Status: "Done" }')
  const fields = fieldsInOrder()
  // As appRows names them for the apps (the bridge's columnNames): trimmed, blanks by place, repeats numbered.
  const names = columnNames(fields.map((f) => titles.get(f)))
  return Object.entries(values).map(([name, value]) => {
    const i = names.indexOf(name)
    if (i < 0) throw new Error(`there is no column ${quoted(name)} (columns: ${names.join(', ')})`)
    const field = fields[i]
    if (!writable(field)) {
      const label = types.typeLabel(typeName(field))
      throw new Error(`${name} is a${/^[AEIOU]/.test(label) ? 'n' : ''} ${label} column: CSVmax fills it in, an app can’t write it`)
    }
    return { field, text: appText(field, name, value) }
  })
}

/**
 * An app's edit, op: { kind: 'update' (values into the row id, key), 'add' (a row at the end of the file with
 * values), 'delete' (the row id, key) }. One step in the history. Resolves to the row's place in the file afterwards
 * (null for a delete); throws saying why nothing changed.
 */
async function appEdit({ kind, id, key, values }) {
  if (!table || !ready) throw new Error('it is still opening')
  if (kind === 'delete') {
    await table.deleteRow(appRow(id, key).getComponent())
    return null
  }
  const row = kind === 'update' ? appRow(id, key) : null
  const writes = values === undefined && kind === 'add' ? [] : appWrites(values)
  const prior = lastStep()
  const created = makeLinked(writes)
  if (kind === 'add') {
    const added = await table.addRow({ ...blankRow(), ...Object.fromEntries(writes.map((w) => [w.field, w.text])) }, false)
    keepCreated(created, prior)
    resortSoon()
    return table.rowManager.rows.indexOf(added._getSelf())
  }
  const changes = writeRows(writes.map((w) => ({ row, ...w })))
  if (changes.length) {
    recordPaste(table.getColumn(writes[0].field)._column, changes)
    keepCreated(created, prior)
  }
  return table.rowManager.rows.indexOf(row)
}

// This table's own step replays (see claimReplays), once every one above is set.
const replays = claimReplays()

defineExpose({
  /** Header (when there is one) and data, in table order, for serializing. Sorting is view-only. */
  toRows() {
    if (!table) return []
    const fields = csvFields()
    const body = table.getData().map((d) => fields.map((f) => d[f] ?? ''))
    return props.doc.header ? [fields.map((f) => titles.get(f)), ...body] : body
  },
  /**
   * The table as shown, for a Current view download: header (when there is one) and the rows the
   * filters pass in sorted order, visible columns in their order, formula columns as their cells show them.
   * Cells are their text, so typed values stay formatted and Markdown stays source.
   */
  toViewRows() {
    if (!table || !ready) return []
    const fields = table.getColumns().filter((c) => titles.has(c.getField()) && c.isVisible()).map((c) => c.getField())
    if (!fields.length) return []
    const body = viewRows().map(({ data: d }) => fields.map((f) => String(d[f] ?? '')))
    return props.doc.header ? [fields.map((f) => titles.get(f)), ...body] : body
  },
  /**
   * For a base's apps (appbridge.js): the table as shown (view: the rows the filters pass, in the order shown, the
   * visible columns in their order) or whole (all rows in file order, every column), or null before it is built.
   * columns: [{ name, type, settings, hidden }] (settings: the column's type entry, types.js columnType, or null for
   * Text); types: each column's value type for reading its cells (formulas' format); rows: each cell's text (a
   * formula's error blank); ids: each row's place in the file; keys: each row's key, for an app's edits (appEdit).
   */
  appRows(view, withRows = true) {
    if (!table || !ready) return null
    const fields = view ? table.getColumns().filter((c) => titles.has(c.getField()) && c.isVisible()).map((c) => c.getField()) : fieldsInOrder()
    const all = table.rowManager.rows
    const index = new Map(all.map((r, i) => [r, i]))
    const rows = !withRows ? [] : view ? viewRows() : all
    const text = (r, f) => (isFormula(f) && results.get(r.data)?.[f] instanceof Error ? '' : String(r.data[f] ?? ''))
    const file = csvFields()
    return {
      view,
      columns: fields.map((f) => {
        const entry = entryOf(f)
        return { name: titles.get(f), type: typeName(f), settings: entry ? JSON.parse(JSON.stringify(entry)) : null, hidden: !table.getColumn(f).isVisible() }
      }),
      types: fields.map((f) => (isFormula(f) ? (formulas.get(f).format ?? formulas.get(f).def.format ?? null) : typeOf(f))),
      rows: rows.map((r) => fields.map((f) => text(r, f))),
      ids: rows.map((r) => index.get(r)),
      keys: rows.map((r) => rowKey(r, file)),
    }
  },
  /** The row at a place in the file (appRows' ids), or null. */
  rowAt: (i) => (table && ready ? (table.rowManager.rows[i] ?? null) : null),
  appEdit,
  addRow,
  gallery: galleryApi,
  // For the base's link hub (linkhub.js).
  link: linkApi,
  toSvg,
  /**
   * The table as shown, as a Markdown table (mdtable.js), for Copy as Markdown: the rows and columns of a
   * Current view download, number columns right-aligned, URL columns' links as [text](url). Null with nothing shown.
   */
  toMarkdown() {
    if (!table || !ready) return null
    const fields = table.getColumns().filter((c) => titles.has(c.getField()) && c.isVisible()).map((c) => c.getField())
    if (!fields.length) return null
    const links = fields.map((f) => isUrl(f) || isEmail(f))
    const rows = viewRows().map(({ data: d }) =>
      fields.map((f, i) => (isButton(f) ? buttonMarkdown(f, d) : links[i] ? markdownLink(d[f] ?? '') : isMark(f) ? markText(f, d[f] ?? '') : shownCell(f, d[f] ?? '')))
    )
    const right = fields.map((f, i) => isNumberColumn(f, rows.map((r) => r[i])))
    return { text: markdownTable(fields.map((f) => titles.get(f)), rows, right), rows: rows.length }
  },
  promptColumns,
  clearSort: () => table?.clearSort(),
  setColumnVisible,
  showAllColumns,
  /** A column's distinct non-empty values in natural order, for filter suggestions; with chips, a multi-select column's chips. */
  columnValues: (field, chips = false) => (table && ready ? columnValues(table, field, chips && multiChips(field)).map(([value]) => value) : []),
  /** Whether a column is a multi-select Chips column, whose filters can test for one chip. */
  multiChips: (field) => multiChips(field),
  /** Whether a column is a Checkbox column, whose filters test checked and unchecked. */
  isCheck: (field) => isCheck(field),
  /**
   * Forget field types (formula columns too), hidden, sized, frozen and summarized columns and the sort,
   * for a newly opened file, or take on the view it came with. Takes effect on the next build.
   */
  resetColumns: (view = null) => restore(view),
  /**
   * Formula columns' names and the text their cells show, row by row in file
   * order, for Run SQL. Error cells are blank there.
   */
  formulaColumns() {
    if (!table || !ready) return { names: [], rows: [] }
    const fields = fieldsInOrder().filter(isFormula)
    return {
      names: fields.map((f) => titles.get(f)),
      rows: table.rowManager.rows.map((r) =>
        fields.map((f) => (results.get(r.data)?.[f] instanceof Error ? '' : String(r.data[f] ?? '')))
      ),
    }
  },
  reviewSuggestions,
  /** Group by these levels, [{ field, dir }] outermost first ([]: not grouped). */
  setGroups: (list) => setGroups(list),
  /** Collapse all (false) or Expand all (true). */
  setAllGroups: (open) => setAllGroups(open),
  undo: () => table?.undo(),
  redo: () => table?.redo(),
})
</script>

<template>
  <div ref="host" class="csv-table" />
  <SuggestionsDialog
    v-if="reviewing"
    :rows="reviewing.rows"
    @apply="applySuggestions"
    @dismiss="dismissSuggestions"
    @change-type="changeSuggestion"
    @close="reviewing = null"
  />
  <FieldDialog
    v-if="fieldDialog"
    :key="fieldDialog.field ?? 'new'"
    :name="fieldDialog.name"
    :entry="fieldDialog.entry"
    :current="fieldDialog.field ? entryOf(fieldDialog.field) : null"
    :is-new="!fieldDialog.field"
    :renamable="!fieldDialog.field || isFormula(fieldDialog.field) || !!doc?.header"
    :taken="[...titles].filter(([f]) => f !== fieldDialog.field).map(([, t]) => t)"
    :starts="fieldStarts(fieldDialog.field)"
    :filled="fieldDialog.field && !isFormula(fieldDialog.field) ? table.rowManager.rows.filter((r) => String(r.data[fieldDialog.field] ?? '') !== '').length : 0"
    :private-paths="fieldDialog.field && !isFormula(fieldDialog.field) ? privatePaths(fieldDialog.field).length : 0"
    :link-info="linkInfo()"
    :preview="previewType"
    :counts="chipCounts"
    :chip-options="chipStartOptions"
    :usage="optionUsage"
    :multi-guess="fieldDialog.field && !isFormula(fieldDialog.field) ? looksMulti(columnValues(table, fieldDialog.field).map(([v]) => v)) : false"
    :formula-names="refNames().filter((n) => n !== fieldDialog.name)"
    :formula-prompt="(samples) => formulaPrompt(promptColumns(fieldDialog?.field), samples)"
    :refer="(n) => formulaLib.ref(n)"
    :formula-ready="formulaReady"
    :preview-formula="previewFormula"
    :formula-chips="formulaChips"
    :examples="formulaExamples"
    :preview-button="previewButton"
    :button-apps="props.links ? props.links.apps() : null"
    @load-formulas="loadFormulaLib"
    @save="saveField"
    @close="fieldDialog = null"
  />
  <FindReplaceDialog
    v-if="replacing"
    :title="replacing.title"
    :rows="replacing.rows"
    :preview="previewReplace"
    @save="saveReplace"
    @close="replacing = null"
  />
  <SplitColumnDialog
    v-if="splitting"
    :title="splitting.title"
    :rows="splitting.rows"
    :limit="SPLIT_LIMIT"
    :preview="previewSplit"
    @save="saveSplit"
    @close="splitting = null"
  />
  <AddColumnPopover
    v-if="adding"
    :anchor="adding.anchor"
    :name="adding.name"
    :header="!!doc?.header"
    :links="!!links"
    @add="addColumnEnd"
    @close="adding = null"
  />
  <PasteDialog v-if="pasteAsk" :kind="pasteAsk.kind" :count="pasteAsk.count" @answer="answerPaste" />
  <DedupeDialog
    v-if="deduping"
    :count="deduping.count"
    :rows="deduping.rows"
    @save="removeDuplicates"
    @close="deduping = null"
  />
</template>

<style scoped>
.csv-table {
  flex: 1;
  min-height: 0;
  min-width: 0;
}
</style>
