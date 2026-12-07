<script setup>
import { ref, computed, shallowRef, watch, nextTick, onMounted, onUnmounted, defineAsyncComponent, provide, inject } from 'vue'
import CsvTable from './components/CsvTable.vue'
import ColumnsMenu from './components/ColumnsMenu.vue'
import FilterMenu from './components/FilterMenu.vue'
import GroupMenu from './components/GroupMenu.vue'
import DownloadMenu from './components/DownloadMenu.vue'
import ReportsMenu from './components/ReportsMenu.vue'
import TextPane from './components/TextPane.vue'
import ServerConnect from './components/ServerConnect.vue'
import OpenDialog from './components/OpenDialog.vue'
import ServerPathDialog from './components/ServerPathDialog.vue'
import DeleteDialog from './components/DeleteDialog.vue'
import GoneDialog from './components/GoneDialog.vue'
import StoppedDialog from './components/StoppedDialog.vue'
import ConflictDialog from './components/ConflictDialog.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import MoreMenu from './components/MoreMenu.vue'
import GalleryView from './components/GalleryView.vue'
import CardPopup, { ROW_TITLE, canBeMain, canBeImage } from './components/CardPopup.vue'
import CustomizeCards from './components/CustomizeCards.vue'
import ViewSwitch from './components/ViewSwitch.vue'
import { DELIMITERS, delimiterName, parse, serialize, columnNames, guessHeader, firstRow } from './csv.js'
import { samplesOf } from './prompts.js'
import { theme, toggleTheme } from './theme.js'
import FullscreenButton from './components/FullscreenButton.vue'
import DemoBadge from './components/DemoBadge.vue'
import DemoWelcome from './components/DemoWelcome.vue'
import { DEMO, welcome, showWelcome } from './demo.js'
import { columnType, columnTypes } from './types.js'
import { isSummary } from './summary.js'
import { needsAll, everywhere } from './filter.js'
import { splitFrontMatter, toMeta, fromMeta, readYaml, writeCsvy } from './csvy.js'
import * as server from './server.js'
import { setFavicon, clearFavicon, fileIcon } from './favicon.js'
import { Icon } from './icons.js'
import { shiftHeld } from './shift.js'
import { followIndex } from './windows.js'

// One file open, as the page URL names it (the root URL: the local file), or, in base mode, one table of the open
// base (BaseApp.vue mounts one of these per table and shows the one picked): its server file, tableKey, which opens
// on the view tableTab. A table's pane keeps everything a file has here (view, undo, edits, saving) while another
// one shows; the base's header comes in the header slot, and the toolbar's Open file button gives way to the
// Table | Gallery | Text buttons. blank: start with nothing open and the Open file dialog up (a base was closed).
const props = defineProps({
  tableKey: { type: String, default: '' },
  // '' for the file's own (its CSVY tab, or the one last used).
  tableTab: { type: String, default: '' },
  // In base mode, whether this table is the one shown: the others don't build their grid or listen for keys.
  active: { type: Boolean, default: true },
  blank: Boolean,
  // In base mode: the table's name (popup titles), its link context (BaseApp contextOf),
  // whether it is laid out while another shows (offstage: a linked table, whose grid builds so links can reach it),
  // the base's stacked popups in this table ([{ key, row, depth, stacked }]) and how many popups the base stacks.
  tableName: { type: String, default: '' },
  links: { type: Object, default: null },
  offstage: Boolean,
  layers: { type: Array, default: () => [] },
  stackDepth: { type: Number, default: 0 },
  // In base mode: the base's tables, [{ name, path }] (for the toolbar's SQL reports, which can't read them by name).
  baseTables: { type: Array, default: () => [] },
  // In an encrypted base: its file's save state ({ state, error }), which the status bar shows for this table.
  baseSave: { type: Object, default: null },
  // A base shown as a desktop (BaseApp): this table in a window when active, without the page's header; its rows
  // and SQL reports open in windows of their own (open-row). front: its window is the one on top.
  desktop: Boolean,
  front: Boolean,
  // In base mode: the base's apps that are views of this table ([{ name, path, icon }], BaseApp), in its view switcher
  // between Gallery and Text, each shown in the view slot (BaseApp's AppFrame) as its view; a view's tab is its name.
  // iconColor: the base's, for their icons.
  views: { type: Array, default: () => [] },
  iconColor: { type: String, default: '#1f49a6' },
  // A server file Server files opened in a window on a base's desktop (BaseApp's file windows), not one of its tables:
  // laid out as a table of the base (tableKey, desktop), but without the base (no links), and a plain CSV opens too.
  loose: Boolean,
})
// open-base (key, { create }): open that base (create: a new one, not on the server yet), after this file saved what
// was waiting. In base mode: tab (the table's view, for the URL), moved (from, to: Rename / Move… or the Gone dialog
// moved its file), state (saveState), edit-base (Edit details…), open-dialog (Open file) and disconnect; for the
// base's stacked popups, close-layer (key), go-layer (key, row) and own-row (a row opened here: a new stack).
// In desktop mode: open-row (row), a row opened here, for a window of its own. For the base's apps: touch ('data': the
// table's text changed; 'view': what its grid shows may have, filters, sort, hidden columns or cells).
const emit = defineEmits(['open-base', 'tab', 'moved', 'state', 'edit-base', 'open-dialog', 'disconnect', 'close-layer', 'go-layer', 'own-row', 'open-row', 'touch'])
// The desktop's windows (BaseApp, windows.js), in base mode.
const desk = inject('desk', null)
// In desktop mode several tables show at once: a key the whole page listens for (⌘F in the Text tab, ⌘Z in the
// Gallery) is this table's when it is pressed in its window, or with nothing focused while its window is on top.
const appEl = ref(null)
const keyScope = (e) => !props.desktop || !!appEl.value?.contains(e.target) || (e.target === document.body && props.front)
provide('keyScope', keyScope)
const inBase = !!props.tableKey
// A table of an encrypted base (BaseApp, sealed.js): kept in this tab's memory and saved inside the base's encrypted
// file, never as a file of its own. Nothing of it may go to the server as it is (no Rename, Move, Delete or copies).
const sealedTable = inBase && /\.base\.enc#[^/]*\.csvy$/i.test(props.tableKey)
// Where toolbar items that don't fit go ("⋯ More"): one per table in base mode.
const overflowId = inBase ? `toolbar-overflow-${Math.random().toString(36).slice(2, 8)}` : 'toolbar-overflow'
const overflowTo = `#${overflowId}`

// Loaded with its SQL engine the first time it opens.
const SqlDialog = defineAsyncComponent(() => import('./components/SqlDialog.vue'))
// The Server path picker, fetched with its first use.
const PathPicker = defineAsyncComponent(() => import('./components/PathPicker.vue'))
// History… of a server file, on a server that keeps it.
const HistoryDialog = defineAsyncComponent(() => import('./components/HistoryDialog.vue'))

// The local table (not a server file): its text, the name of the file it was imported from, whether it came as CSVY,
// its view (VIEW_KEY) and when it last changed (CHANGED_KEY, ms), shared by every browser tab, shown at the root URL
// while disconnected. Its name is never shown, only suggested for downloads and Save to server. A tab with a server
// file open, or connected, never writes them: its file is in its URL (/app/f/<key>, see Server files below).
const TEXT_KEY = 'csvmax:text'
const NAME_KEY = 'csvmax:name'
const CHANGED_KEY = 'csvmax:changed'
const HEADER_KEY = 'csvmax:header'
const DELIMITER_KEY = 'csvmax:delimiter'
// Text size, one for the table and one for the Gallery; before the Gallery had its own, the table's was both.
const ZOOM_KEY = 'csvmax:zoom'
const GALLERY_ZOOM_KEY = 'csvmax:gallery-zoom'
// The card popup's size (POPUP_SIZES) and zoom (ZOOMS), one for the Gallery's and the table's row popup.
const POPUP_SIZE_KEY = 'csvmax:popup-size'
const POPUP_ZOOM_KEY = 'csvmax:popup-zoom'
const LINES_KEY = 'csvmax:lines'
// 'true' while the open file came as CSVY: the Text tab then shows its YAML too.
const CSVY_KEY = 'csvmax:csvy'
// How the open file is being looked at: filters, the sort, each column's field type (formula columns too), hidden, sized, frozen and summarized columns, dismissed type suggestions, a dismissed Header row hint, and its SQL reports.
// Opening another file starts afresh (a CSVY file brings its own); text sizes and row height carry over.
const VIEW_KEY = 'csvmax:view'
// In sessionStorage (this browser tab only): server files created here with New file… and not saved yet, which
// a reload of their URL opens empty again instead of saying they are missing.
const NEW_FILES_KEY = 'csvmax:new-server-files'
// The tab last used on any file, in any browser tab: a file with no tab of its own opens on it.
const TAB_KEY = 'csvmax:tab'
const TABS = ['table', 'gallery', 'text']
// Run SQL's one last query, before SQL reports: moved into the open file's reports on first load, then removed.
const LEGACY_SQL_KEY = 'csvmax:sql'
// Grid zoom steps; 1 is 100%.
const ZOOMS = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]
// Row heights: the most lines a cell shows. Past one, long text wraps.
const ROW_HEIGHTS = [
  { label: 'Short', lines: 1, title: 'Short rows — one line per cell' },
  { label: 'Medium', lines: 3, title: 'Medium rows — wrap long text, up to 3 lines' },
  { label: 'Tall', lines: 10, title: 'Tall rows — wrap long text, up to 10 lines' },
]
// Card popup sizes: small is the popup's own width, medium wider, large nearly the whole window (CardPopup).
const POPUP_SIZES = ['small', 'medium', 'large']
// Gallery card widths: the narrowest a card gets at 100% text size; columns fill the rest.
const CARD_SIZES = [
  { id: 'small', label: 'Small', width: 190 },
  { id: 'medium', label: 'Medium', width: 240 },
  { id: 'large', label: 'Large', width: 320 },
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

/** Whether t names one of this table's views that are apps (a base's; never in single-file mode). */
const isView = (t) => inBase && typeof t === 'string' && !TABS.includes(t) && props.views.some((v) => v.name === t)
// The page URL's server file and tab (?view=gallery or text; none for Table; in a base, an app's name), or null at the root URL.
const urlFile = inBase ? { key: props.tableKey, tab: TABS.includes(props.tableTab) || isView(props.tableTab) ? props.tableTab : null } : props.blank ? null : (() => {
  const key = server.keyFromPath(location.pathname)
  const view = new URLSearchParams(location.search).get('view')
  return key === null ? null : { key, tab: TABS.includes(view) ? view : 'table' }
})()
/** Whether a local table is stored in this browser (one with text: Clear and Discard take it out). */
const hasStored = () => !!load(TEXT_KEY)?.trim()
/** Take the stored local table out of this browser. */
function clearStored() {
  for (const key of [TEXT_KEY, NAME_KEY, CSVY_KEY, VIEW_KEY, CHANGED_KEY])
    try {
      localStorage.removeItem(key)
    } catch {}
}
// The root URL (or the page after a base closed). While disconnected it shows the local table, but one stored is
// opened only once the user chooses Continue (resume); while connected it is never shown (the Open file dialog is).
const atRoot = !urlFile
// Whether this tab starts on the local table: disconnected, with none stored to ask about (so an empty one).
const localStart = atRoot && !server.connection.value && !hasStored()
// The key of the server file open in this browser tab; its text isn't kept, a reload fetches it again.
const serverKey = ref('')
// The URL's server file while it waits to open: until the browser is connected, or after it couldn't be read.
const pendingKey = ref(urlFile?.key ?? '')
// Nothing open, and not the local table either (so nothing is written to it): while connected with no file open, and
// while a stored table waits for Continue. loadText ends it, unless asked to stay blank (its blank).
const blankNow = ref(atRoot && !localStart)
// A local file shows here: not a server file, nor one waiting to open. A base's table never is one.
const local = computed(() => !inBase && !blankNow.value && !serverKey.value && !pendingKey.value)
const text = ref((localStart && load(TEXT_KEY)) || '')
// Clear (Table and Text tabs): disconnected, with something in the local table.
const clearable = computed(() => local.value && !server.connection.value && !!text.value.trim())
const name = ref((localStart && load(NAME_KEY)) || '')
const header = ref(load(HEADER_KEY) !== 'false')
const storedDelimiter = load(DELIMITER_KEY)
const delimiter = ref(DELIMITERS.some((d) => d.value === storedDelimiter) ? storedDelimiter : '')
const storedZoom = (key) => {
  const z = Number(load(key))
  return ZOOMS.includes(z) ? z : null
}
// The table's and the Gallery's text size; the Gallery's starts as the table's.
const tableZoom = ref(storedZoom(ZOOM_KEY) ?? 1)
const galleryZoom = ref(storedZoom(GALLERY_ZOOM_KEY) ?? tableZoom.value)
save(GALLERY_ZOOM_KEY, String(galleryZoom.value))
// The card popup's size and zoom: its own, not the table's or the Gallery's text size.
const storedPopupSize = load(POPUP_SIZE_KEY)
const popupSize = ref(POPUP_SIZES.includes(storedPopupSize) ? storedPopupSize : 'small')
const popupZoom = ref(storedZoom(POPUP_ZOOM_KEY) ?? 1)
const storedLines = Number(load(LINES_KEY))
const lines = ref(ROW_HEIGHTS.some((r) => r.lines === storedLines) ? storedLines : 1)
const csvy = ref(localStart && load(CSVY_KEY) === 'true')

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
    // The tab last used on this file, or null for none yet. Older views have none. In a base it can be an app that is
    // a view of the table, by its name (tabFor checks it is one).
    tab: TABS.includes(v.tab) || (inBase && str(v.tab) && v.tab.trim()) ? v.tab : null,
    // The Header row hint was dismissed for this first row (rowKey of it), or null. Older views have none.
    headerHint: str(v.headerHint) ? v.headerHint : null,
    // Gallery view: on, the cards' title column (or ROW_NUMBER), the fields they show in order (null: every visible
    // column), a Markdown column (or Server path one to Markdown files) as an opened card's main content, a URL
    // or Server path column of images as its main image, all by name, whether cards show that image as a cover
    // or only that image, and the cards' width (CARD_SIZES). Older views have none. The title, main content and
    // main image are the table's row popup's too.
    gallery: {
      on: v.gallery?.on === true,
      title: v.gallery?.title?.rowNumber === true ? ROW_NUMBER : str(v.gallery?.title) ? v.gallery.title : null,
      fields: Array.isArray(v.gallery?.fields) ? v.gallery.fields.filter(str) : null,
      main: str(v.gallery?.main) ? v.gallery.main : null,
      image: str(v.gallery?.image) ? v.gallery.image : null,
      cover: v.gallery?.cover === true,
      only: v.gallery?.only === true,
      size: CARD_SIZES.some((c) => c.id === v.gallery?.size) ? v.gallery.size : 'medium',
    },
    // [{ title, query }] in the order the SQL reports menu lists them. Older views have none.
    reports: list(v.reports)
      .filter((r) => r && str(r.title) && str(r.query))
      .map(({ title, query }) => ({ title, query })),
    rules: list(v.rules).filter(
      (r) => r && Number.isInteger(r.column) && r.column >= 0 && str(r.op) && str(r.value) && str(r.join)
    ),
    columns: {
      hidden: list(v.columns?.hidden).filter(str),
      // [name, { type, ...settings }] (types.js columnType), formula columns among them in table order; Text
      // columns have none. Only the cells' text goes into the file.
      types: list(v.columns?.types)
        .filter((c) => Array.isArray(c) && str(c[0]))
        .map(([title, c]) => [title, columnType(c)])
        .filter(([, c]) => c),
      widths: list(v.columns?.widths).filter((w) => Array.isArray(w) && str(w[0]) && w[1] > 0),
      frozen: str(v.columns?.frozen) ? v.columns.frozen : null,
      // Names of columns whose type suggestion was dismissed. Older views have none.
      dismissed: list(v.columns?.dismissed).filter(str),
      // [name, function] for the summary row (summary.js); only shown, never in the file. Older views have none.
      summaries: list(v.columns?.summaries).filter((c) => Array.isArray(c) && str(c[0]) && isSummary(c[1])),
      // { title, dir } of the sorted column, or null for file order. Older views have none.
      sort:
        str(v.columns?.sort?.title) && ['asc', 'desc'].includes(v.columns.sort.dir)
          ? { title: v.columns.sort.title, dir: v.columns.sort.dir }
          : null,
      // Group by: [{ title, dir }] outermost first, up to three; whether groups start collapsed (Collapse all) and
      // the groups that are the other way, each as its values from the outermost level in. Older views have none.
      groups: list(v.columns?.groups)
        .filter((g) => g && str(g.title) && ['asc', 'desc'].includes(g.dir))
        .filter((g, i, all) => all.findIndex((x) => x.title === g.title) === i)
        .slice(0, 3)
        .map(({ title, dir }) => ({ title, dir })),
      groupsClosed: v.columns?.groupsClosed === true,
      toggled: list(v.columns?.toggled).filter((p) => Array.isArray(p) && p.length && p.every(str)),
    },
  }
}
// The gallery's title as the row's number ("Row #N") instead of a column's text: kept as this object, which no
// column name can be (in CSVY too; older versions read it as no title chosen).
const ROW_NUMBER = Object.freeze({ rowNumber: true })
if (atRoot) {
  const legacy = load(LEGACY_SQL_KEY)
  if (legacy !== null) {
    const stored = loadView()
    if (legacy.trim() && !stored.reports?.length) save(VIEW_KEY, JSON.stringify({ ...stored, reports: [{ title: 'Untitled report', query: legacy }] }))
    try {
      localStorage.removeItem(LEGACY_SQL_KEY)
    } catch {}
  }
}
const savedView = localStart ? loadView() : validView(null)

const doc = shallowRef(null)
// The dialect the text was read in, so a save writes it back the same way.
const dialect = shallowRef({})
const parseError = ref('')
const edited = ref(false)
/** The tab a file opens on: its own, else the one last used on any file; Table when that is Gallery and its gallery is off. */
function tabFor(view) {
  const last = load(TAB_KEY)
  const t = view.tab ?? (TABS.includes(last) ? last : 'table')
  if (!TABS.includes(t)) return isView(t) ? t : 'table'
  return t === 'gallery' && !view.gallery?.on ? 'table' : t
}
// A server file's URL says its tab once it opens; until then, the Table tab's page says what it waits for.
const tab = ref(localStart ? tabFor(savedView) : 'table')
// The open file's Gallery view settings (see validView).
const NO_GALLERY = { on: false, title: null, fields: null, main: null, image: null, cover: false, only: false, size: 'medium' }
const gallery = ref(savedView.gallery ?? NO_GALLERY)
// Bumped whenever the table's rows or how they show changed (CsvTable's rows event): the gallery reads them again.
const galleryTick = ref(0)
// Quick filter text, and the column filters ([{ id, field, op, value, join }], see filter.js).
const filter = ref(savedView.filter ?? '')
const rules = ref([])
// The open file's SQL reports, [{ title, query }].
const reports = ref(savedView.reports ?? [])
// The Header row hint was dismissed while the first row had this rowKey (null: not dismissed); see headerHintShown.
const headerHint = ref(savedView.headerHint ?? null)
const counts = ref(null)
// { title, dir } of the sorted column, or null in file order.
const sort = ref(null)
// The levels the rows are grouped by, [{ field, title, dir }] (CsvTable's group event).
const groups = ref([])
// [{ field, title, visible }] for the Hide columns list.
const columns = ref([])
// How many Text columns look typed (see CsvTable's type suggestions).
const suggestionCount = ref(0)

// Stored filters wait for the table: they name columns by position, the table by field.
let savedRules = savedView.rules
// The table's part of the view ({ hidden, types, widths, frozen, summaries, sort, dismissed }), as it last reported it.
let columnView = savedView.columns
// The view as last saved, { filter, rules, columns, reports, gallery, tab, headerHint }, for the CSVY front matter.
const viewState = shallowRef({
  filter: filter.value,
  rules: savedRules ?? [],
  columns: columnView ?? {},
  reports: reports.value,
  gallery: gallery.value,
  tab: tab.value,
  headerHint: headerHint.value,
})
// The settings CSVY front matter carries with a view (csvy.js toMeta), as they are now.
const settings = () => ({
  header: header.value,
  delimiter: delimiter.value,
  zoom: tableZoom.value,
  galleryZoom: galleryZoom.value,
  popupSize: popupSize.value,
  popupZoom: popupZoom.value,
  rowHeight: ROW_HEIGHTS.find((r) => r.lines === lines.value).label.toLowerCase(),
})
// The CSVY front matter for the open file as it is now viewed.
const meta = computed(() => toMeta(viewState.value, settings()))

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
const galleryView = ref(null)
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
  if (!local.value) return
  const empty = !text.value.trim()
  const before = load(TEXT_KEY)
  try {
    if (empty || text.value.length > MAX_STORED) localStorage.removeItem(TEXT_KEY)
    else localStorage.setItem(TEXT_KEY, text.value)
    // Last changed: only when the text did (opening it again isn't a change).
    if (empty) localStorage.removeItem(CHANGED_KEY)
    else if (before !== text.value) localStorage.setItem(CHANGED_KEY, String(Date.now()))
  } catch {}
  save(NAME_KEY, empty ? '' : name.value)
}

// Typing in the text tab re-parses, debounced so a fast typist doesn't rebuild the table per key.
let textTimer
let textPending = false
function onText(value) {
  text.value = value
  edited.value = true
  changed()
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
function onTableChange(kind) {
  // The base's other tables follow a change here, unless it was them writing here (a link's other side).
  if (kind !== 'link') props.links?.changed()
  edited.value = true
  changed()
  tablePending = true
  clearTimeout(tableTimer)
  tableTimer = setTimeout(flushTable, 400)
}
/** The grid's rows changed (cells, filters, sort, columns): the gallery and popups read them again, and the base's apps hear of it. */
function onRowsTouched() {
  galleryTick.value++
  if (inBase) emit('touch', 'view')
}
watch(text, () => inBase && emit('touch', 'data'))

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
    gallery: { ...gallery.value },
    tab: tab.value,
    headerHint: headerHint.value,
  }
  if (local.value) save(VIEW_KEY, JSON.stringify(viewState.value))
  else if (serverKey.value && !server.isCsvy(serverKey.value)) server.saveServerView(serverKey.value, viewState.value)
}
watch([filter, rules, reports, gallery, headerHint], saveView, { deep: true })
watch(tab, (t) => {
  // An app's view is the base's, not one any other file has.
  if (TABS.includes(t)) save(TAB_KEY, t)
  saveView()
  emit('tab', t)
})

// --- Gallery -------------------------------------------------------------
// Every column for the gallery ({ field, title, kind, visible }), read again with the rows.
const cardColumns = computed(() => (galleryTick.value, table.value?.gallery.columns() ?? []))
// The gallery settings as fields of the table now: { title, fields, main, image, cover, only }, title ROW_TITLE for
// Row number. Names that are gone, or whose column can't be that any more, are left out; with no title chosen it is
// the first visible column, with no fields chosen every other visible column.
const cardSettings = computed(() => {
  const cols = cardColumns.value
  const g = gallery.value
  const byName = (n) => cols.find((c) => c.title === n)
  const rowTitle = g.title === ROW_NUMBER
  const title = rowTitle ? null : (g.title !== null && byName(g.title)) || cols.find((c) => c.visible) || null
  const fields = g.fields ? g.fields.map(byName).filter(Boolean) : cols.filter((c) => c.visible)
  const main = g.main !== null ? byName(g.main) : null
  const image = g.image !== null ? byName(g.image) : null
  return {
    title: rowTitle ? ROW_TITLE : title?.field ?? null,
    fields: [...new Set(fields.filter((c) => c !== title).map((c) => c.field))],
    main: main && canBeMain(main) ? main.field : null,
    image: image && canBeImage(image) ? image.field : null,
    cover: g.cover,
    only: g.only,
  }
})
function setGallery(on) {
  gallery.value = { ...gallery.value, on }
  // On, it only adds the Gallery tab; off, the Gallery tab goes, so the Table shows instead.
  if (!on && tab.value === 'gallery') showTab('table')
}
const updateGallery = (patch) => (gallery.value = { ...gallery.value, ...patch })
/**
 * The title, main content or main image, as fields ({ title: a field or ROW_TITLE, main, image: a field or null }),
 * from Customize cards or the card popup's Customize popup: one step in the table's history, so one ⌘Z puts it
 * back. A title column leaves the fields shown on cards, as before.
 */
function setCard(patch) {
  const name = (field) => cardColumns.value.find((c) => c.field === field)?.title ?? null
  const next = {}
  if ('title' in patch) {
    next.title = patch.title === ROW_TITLE ? ROW_NUMBER : name(patch.title)
    if (patch.title !== ROW_TITLE) next.fields = cardSettings.value.fields.filter((f) => f !== patch.title).map(name)
  }
  if ('main' in patch) next.main = patch.main && name(patch.main)
  if ('image' in patch) next.image = patch.image && name(patch.image)
  const before = Object.fromEntries(Object.keys(next).map((k) => [k, gallery.value[k]]))
  if (['title', 'main', 'image'].every((k) => !(k in next) || next[k] === before[k])) return
  updateGallery(next)
  table.value?.gallery.step(() => updateGallery(before), () => updateGallery(next))
}
/** Header row was toggled and columns took new names ([old, new] pairs): cards keep showing the same columns. */
function onRenamed(pairs) {
  const renames = new Map(pairs)
  const to = (name) => (renames.has(name) ? renames.get(name) : name)
  const g = gallery.value
  updateGallery({
    title: typeof g.title === 'string' ? to(g.title) : g.title,
    main: g.main === null ? null : to(g.main),
    image: g.image === null ? null : to(g.image),
    fields: g.fields?.map(to) ?? null,
  })
}
const inGallery = computed(() => tab.value === 'gallery')

// --- Apps as views (base mode) ------------------------------------------------
// An app shown as this table's view: over the grid (built under it, as under the Gallery, so the app reads the view),
// with the view switcher alone on the toolbar. Its frame stays once opened, so switching back keeps its state.
const appView = computed(() => inBase && !TABS.includes(tab.value))
const openedViews = ref([])
watch(tab, (t) => !TABS.includes(t) && !openedViews.value.includes(t) && (openedViews.value = [...openedViews.value, t]), { immediate: true })
// A view that is gone (the app taken out, renamed, or no longer a view of this table): its frame goes, and the Table shows.
watch(
  () => props.views.map((v) => v.name).join('\n'),
  () => {
    openedViews.value = openedViews.value.filter(isView)
    if (appView.value && !isView(tab.value)) showTab('table')
  }
)

// A table row open in the card popup (its expand icon, Expand row, or Shift+Space), or null: titled, with main
// content and main image, as a card is (Customize popup or cards), Gallery on or off. ← and → step through the
// rows as the table shows them.
const openRow = shallowRef(null)
/** A row opened from the grid: in the row popup, or in a window of its own on a desktop. */
function openOwnRow(row) {
  if (props.desktop) emit('open-row', row)
  else openRow.value = row
}
// Shown as a desktop again (the window was widened): the row popup open meanwhile becomes a window.
watch(
  () => props.desktop,
  (on) => {
    if (on && openRow.value) emit('open-row', openRow.value)
    if (on) openRow.value = null
  }
)
const shownRows = computed(() => (galleryTick.value, openRow.value && table.value ? table.value.gallery.rows() : []))
function closeRow() {
  const row = openRow.value
  openRow.value = null
  if (row && table.value?.gallery.has(row)) table.value.gallery.reveal(row)
}
/** Delete the open row (one ⌘Z): the popup goes on to the next row, or the previous one after the last. */
function deleteRow(row) {
  const rows = shownRows.value
  const i = rows.indexOf(row)
  openRow.value = rows[i + 1] ?? rows[i - 1] ?? null
  table.value.gallery.delete(row)
}
// The open row is gone (an undo took an added one away, another file opened): close it.
watch([galleryTick, doc], () => {
  if (openRow.value && !table.value?.gallery.has(openRow.value)) openRow.value = null
  for (const l of props.layers) if (!table.value?.gallery.has(l.row)) emit('close-layer', l.key)
})
// A row opened from this table's grid starts a new stack of popups.
watch(openRow, (row) => row && emit('own-row'))
// The rows the base's stacked popups here step through: the table's, as it shows them.
const layerRows = computed(() => (galleryTick.value, props.layers.length && table.value ? table.value.gallery.rows() : []))
/** The popup this table shows itself under the base's stacked ones: its row, or null. */
const topRow = () => openRow.value ?? galleryView.value?.openRow() ?? null
// ⌘Z and ⌘Y (or ⇧⌘Z) undo and redo while the popup has the keys, outside its text boxes, as in the table.
function onRowUndoKey(e) {
  // The top popup's table: a stacked one here, or this table's own with none on it; on a desktop, the row window
  // the keys are in.
  const top = props.desktop
    ? e.target.closest?.('.card-popup')?.dataset.owner === props.tableKey
    : props.layers.some((l) => !l.depth) || (openRow.value && props.active && !props.stackDepth)
  if (!top || !(e.metaKey || e.ctrlKey) || e.altKey || e.defaultPrevented) return
  if (e.target.closest?.('input, textarea, select, [contenteditable], .tabulator')) return
  const k = e.key.toLowerCase()
  const api = table.value.gallery
  if (k === 'z') e.shiftKey ? api.redo() : api.undo()
  else if (k === 'y') api.redo()
  else return
  e.preventDefault()
}
onMounted(() => document.addEventListener('keydown', onRowUndoKey))
onUnmounted(() => document.removeEventListener('keydown', onRowUndoKey))
// An app shown as this table's view: ⌘Z and ⌘Y (or ⇧⌘Z) on the page around it undo and redo here, as in the Gallery
// (an app's edits are this table's steps). Pressed inside the app's frame, they come over the bridge instead.
function onAppViewUndoKey(e) {
  if (!appView.value || !props.active || !(e.metaKey || e.ctrlKey) || e.altKey || e.defaultPrevented || !keyScope(e)) return
  if (e.target.closest?.('input, textarea, select, [contenteditable], .tabulator, .card-popup, dialog')) return
  const k = e.key.toLowerCase()
  if (k === 'z') e.shiftKey ? table.value?.redo() : table.value?.undo()
  else if (k === 'y') table.value?.redo()
  else return
  e.preventDefault()
}
onMounted(() => document.addEventListener('keydown', onAppViewUndoKey))
onUnmounted(() => document.removeEventListener('keydown', onAppViewUndoKey))
const cardSize = computed(() => gallery.value.size ?? 'medium')
const cardWidth = computed(() => CARD_SIZES.find((c) => c.id === cardSize.value).width)
// The card popup's size and zoom, as CardPopup takes them; its Customize popup sets them for every file.
const popupDisplay = computed(() => ({ size: popupSize.value, zoom: popupZoom.value, zooms: ZOOMS }))
function setPopupDisplay({ size, zoom }) {
  if (POPUP_SIZES.includes(size)) save(POPUP_SIZE_KEY, (popupSize.value = size))
  if (ZOOMS.includes(zoom)) save(POPUP_ZOOM_KEY, String((popupZoom.value = zoom)))
}
// Customize cards, opened from its toolbar button.
const customizing = ref(false)
watch(inGallery, (on) => on || (customizing.value = false))

function onView(view) {
  columnView = view
  saveView()
}

/**
 * Replace everything with a newly opened or pasted document. Its front matter, when it is CSVY,
 * brings the view and settings back; without one the view starts afresh, or as view (a server CSV file's).
 * csvy marks it CSVY even without front matter (an empty server .csvy file); keepTab stays on the tab shown, and
 * tab opens on that one instead of the file's own (Gallery turns its Gallery view on). blank: an empty page that
 * isn't the local table (blankNow).
 */
async function loadText(content, fileName = '', { view: fallback = null, csvy: asCsvy = false, keepTab = false, tab: asked = null, blank = false } = {}) {
  content = content.replace(/^﻿/, '')
  blankNow.value = blank
  const front = splitFrontMatter(content)
  let restored = null
  let notice = ''
  if (front) {
    try {
      restored = fromMeta(await readYaml(front.yaml))
      if (!restored) notice = 'Ignored the YAML front matter: it has no CSVmax settings.'
    } catch {
      notice = 'Ignored the YAML front matter: it could not be read.'
    }
  }
  clearTimeout(tableTimer)
  tablePending = false
  // Server path images downloaded for the last file. A base's tables share them, kept while the base is open
  // (BaseApp forgets them as it opens): a table loading after another mustn't take away the images it shows.
  if (!inBase) server.forgetImages()
  text.value = front ? front.csv : content
  name.value = fileName
  edited.value = false
  csvy.value = !!front || asCsvy
  if (local.value) save(CSVY_KEY, String(csvy.value))
  const view = validView(restored ? restored.view : fallback)
  if (restored) restoreSettings(restored.settings)
  filter.value = view.filter ?? ''
  rules.value = []
  reports.value = view.reports ?? []
  gallery.value = view.gallery ?? NO_GALLERY
  headerHint.value = view.headerHint ?? null
  if (asked === 'gallery') gallery.value = { ...gallery.value, on: true }
  if (asked) tab.value = asked
  else if (!keepTab) tab.value = tabFor(view)
  sqlReport.value = null
  savedRules = view.rules ?? null
  columnView = view.columns ?? {}
  saveView()
  table.value?.resetColumns(view.columns)
  applyText()
  persist()
  if (notice && !parseError.value) parseError.value = notice
}

/**
 * Header row, delimiter, text sizes, the card popup's size and zoom, and row height from CSVY front matter; ones that aren't valid stay as they are.
 * A file saved before the Gallery had its own text size has one zoom, for both.
 */
function restoreSettings(s) {
  if (typeof s.header === 'boolean') save(HEADER_KEY, String((header.value = s.header)))
  const d = s.delimiter ?? ''
  if (DELIMITERS.some((x) => x.value === d)) save(DELIMITER_KEY, (delimiter.value = d))
  if (ZOOMS.includes(s.zoom)) save(ZOOM_KEY, String((tableZoom.value = s.zoom)))
  const g = s.galleryZoom ?? s.zoom
  if (ZOOMS.includes(g)) save(GALLERY_ZOOM_KEY, String((galleryZoom.value = g)))
  setPopupDisplay({ size: s.popupSize, zoom: s.popupZoom })
  const r = ROW_HEIGHTS.find((r) => r.label.toLowerCase() === s.rowHeight)
  if (r) save(LINES_KEY, String((lines.value = r.lines)))
}

/** A local file's text, or null (saying so) when it can't be read. */
async function readLocal(file) {
  try {
    return await file.text()
  } catch {
    tell(`Could not read ${file.name}. Try opening it again.`)
    return null
  }
}

async function openFile(file) {
  const content = file && (await readLocal(file))
  if (content !== null && content !== undefined) await openContent(content, file.name)
}

/**
 * A local file's content, dropped, picked or pasted as a whole: disconnected, it replaces the local table, asking
 * first when that has anything in it; connected, it goes to the server (askUpload), as only server files are worked
 * on then. From the demo, which can't keep it, out of the demo first (to the browser's own connection, or none).
 */
async function openContent(content, fileName = '') {
  const fromDemo = server.demo.value
  if (fromDemo) {
    // The demo's file goes with it, and isn't the local table meanwhile (blank).
    blankNow.value = true
    detach()
    server.leaveDemo()
    await loadText('', '', { blank: true, tab: 'table' })
    if (server.connection.value) showOpen()
  }
  if (server.connection.value) {
    await askUpload(content, fileName)
    // Out of the demo onto the browser's own connection: as when connecting, work stored here is offered.
    if (fromDemo) await offerStored()
    return
  }
  const filled = local.value ? !!text.value.trim() : hasStored()
  if (filled && (await choose(REPLACE)) !== 'open') {
    // Back from the demo onto a stored table: it waits for Continue, as on a reload.
    if (blankNow.value && hasStored()) resume()
    return
  }
  detach()
  await loadText(content, fileName)
}
const REPLACE = {
  title: 'Opening another file replaces the current table.',
  text: 'Changes will be lost.',
  buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'open', label: 'Open', primary: true }],
  cancel: 'cancel',
}

function onFileInput(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  openFile(file)
}

/** The clipboard's text, or null (saying so) when the browser won't give it. */
async function readClipboard() {
  try {
    return await navigator.clipboard.readText()
  } catch {
    tell('Clipboard not available. Paste into the Text tab instead.')
    return null
  }
}

async function pasteDocument() {
  const content = await readClipboard()
  if (content === null) return
  // Into an empty server file, it becomes that file's content and saves.
  const key = serverKey.value
  if (key && !doc.value) {
    await loadText(content, name.value, { view: viewState.value, csvy: server.isCsvy(key) })
    return changed()
  }
  await openContent(content)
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
    note: 'The full CSV plus every view setting, in YAML front matter. Reopen it in CSVmax to get everything back.',
    file: async (base) => ({
      text: await writeCsvy(meta.value, text.value),
      name: `${base}.csvy`,
      type: 'application/x-csvy',
    }),
  },
]

// With a server file open, the Download menu also uploads a copy: the open file stays the one being edited.
const SAVE_COPY = {
  id: 'server',
  title: 'Save a copy to server…',
  note: 'Upload a copy under a new name. You keep editing this file.',
}
const downloads = computed(() =>
  // An encrypted base's table: no copy to the server, where it would be readable.
  server.connection.value && serverKey.value && !sealedTable ? [...DOWNLOADS, { ...SAVE_COPY, off: server.demo.value ? server.DEMO_OFF : '' }] : DOWNLOADS
)

async function download(id) {
  if (id === 'server') return (pathDialog.value = 'copy')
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
  // A dismissed hint was for the setting as it was: toggling back to match the guess and away shows it again.
  headerHint.value = null
  save(HEADER_KEY, String(value))
  applyText()
}
function setDelimiter(value) {
  flushTable()
  delimiter.value = value
  save(DELIMITER_KEY, value)
  applyText()
}

// Whether the first row looks like column names, to tell when Header row was changed from it.
const detectedHeader = computed(() => guessHeader(text.value, delimiter.value))
// A short hash of the first row's cells: a dismissed Header row hint stays dismissed while it is the same.
const rowKey = computed(() => {
  let h = 0x811c9dc5
  for (const ch of JSON.stringify(firstRow(text.value, delimiter.value))) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
})
// "first row looks like data / names" in the menu, with its part of the dot, unless dismissed for this first row.
const headerHintShown = computed(
  () => !!text.value.trim() && header.value !== detectedHeader.value && headerHint.value !== rowKey.value
)
// Why the "⋯" menu has a dot: its settings differ from what was detected; '' when they don't.
const settingsNote = computed(() =>
  [delimiter.value && 'delimiter set by hand', headerHintShown.value && `header row ${header.value ? 'on' : 'off'}`]
    .filter(Boolean)
    .join(', ')
)

// --- Toolbar fit ---------------------------------------------------------
// The toolbar stays on one line: when it doesn't fit, its items move into "⋯ More", last on the left side, by
// Teleport, in this order: the left side's menus first, rightmost first, then Row height (Card size) and Text
// size, and come back when there is room again. The Gallery tab has fewer items, and shows "⋯ More" only for them.
const OVERFLOW = {
  table: ['review', 'reports', 'group', 'filter', 'columns', 'copy', 'download', 'rows', 'zoom'],
  gallery: ['filter', 'customize', 'newcard', 'cards', 'zoom'],
}
const overflow = computed(() => OVERFLOW[inGallery.value ? 'gallery' : 'table'])
const bar = ref(null)
const movedCount = ref(0)
const moved = computed(() => new Set(overflow.value.slice(0, movedCount.value)))
let fitting = false
async function fitBar() {
  const el = bar.value
  if (fitting || !el?.clientWidth) return
  fitting = true
  movedCount.value = 0
  await nextTick()
  while (movedCount.value < overflow.value.length && el.scrollWidth > el.clientWidth) {
    movedCount.value++
    await nextTick()
  }
  fitting = false
}
const barObserver = new ResizeObserver(() => fitBar())
onMounted(() => barObserver.observe(bar.value))
// What changes the toolbar items' widths besides the window's.
watch(
  () => [tab.value, !!doc.value, !!sort.value && sort.value.title, suggestionCount.value > 0, copied.value, rules.value.length, groups.value.map((g) => g.title).join(), columns.value.filter((c) => !c.visible).length, server.connection.value, clearable.value],
  () => nextTick(fitBar)
)

// SQL reports read the text, freshly parsed: every row in file order, whatever the view shows.
// Formula columns come after the file's own, as their cells show them; the table's rows are the parsed ones.
// types are each column's type or formula format, by name from the view, so sql.js can read typed cells as values;
// formula says which columns are formula columns.
// The report open in the SQL popup: { index } in reports, null for a new one not yet saved; or null when closed.
const sqlReport = ref(null)
function sqlSource() {
  flushTable()
  const parsed = parse(text.value, { header: header.value, delimiter: delimiter.value })
  const typesOf = (columns) => columnTypes(columns, columnView.types ?? [])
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
  const shown = table.value?.promptColumns() ?? []
  const of = (i) => shown.find((c) => c.formula === formula[i] && c.name === columns[i])
  return columnNames(columns).map((name, i) => ({
    name,
    type: types[i],
    // How a Text column shows (Chips, URL, Markdown…), for the prompt.
    text: of(i)?.text ?? null,
    formula: formula[i],
    result: formula[i] ? (of(i)?.result ?? null) : null,
    samples: samplesOf(sample.map((r) => r[i])),
  }))
}

function openReport(index) {
  // On a desktop, one window for the table's reports: the report picked shows in it.
  if (props.desktop) desk?.restore(reportKey)
  sqlReport.value = { index, n: ++reportsOpened }
}
const reportKey = `q:${props.tableKey}`
let reportsOpened = 0
watch(sqlReport, (r) => r || desk?.close(reportKey))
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
  followReport(from, to)
}
/** The report open in a window (a desktop's, beside the menu) stays the one it shows as the list changes. */
function followReport(from, to = null) {
  const r = sqlReport.value
  if (!r || r.index === null) return
  const i = followIndex(r.index, from, to)
  if (i === null) sqlReport.value = null
  else r.index = i
}

// The toolbar's Text size: the table's in the Table tab, the Gallery's in the Gallery tab.
const zoom = computed(() => (inGallery.value ? galleryZoom : tableZoom).value)
function setZoom(step) {
  const z = inGallery.value ? galleryZoom : tableZoom
  const i = ZOOMS.indexOf(z.value)
  z.value = step === 0 ? 1 : ZOOMS[Math.min(Math.max(i + step, 0), ZOOMS.length - 1)]
  save(inGallery.value ? GALLERY_ZOOM_KEY : ZOOM_KEY, String(z.value))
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

// --- Server files --------------------------------------------------------
// A file opened from (or saved to) the user's server, see server.js, is saved back as it changes: a CSV file as
// its text, a CSVY file as front matter and text, so its view saves too. Its text isn't kept in localStorage: the
// page URL names it (/app/f/<key>, plus ?view= for the Gallery or Text tab), so each browser tab has its own file and a
// reload fetches it again. Opening a file or switching tabs replaces the URL; it never adds a history entry.
// Before each save, and when the page gets the focus back, the server's list says whether its copy changed since
// this tab loaded or saved it (by size and time, nothing downloaded): with unsaved edits here, autosave stops
// and the user picks which version stays; without, the newer one loads.
// Rename / Move… and Delete… (here or in the Open file dialog) change the server first; the open file follows a
// move (URL, name, recent, view) and closes on a delete. A tab whose file is gone from the server finds out the
// same way, from the list, and asks what next (gone).

const SAVE_DELAY = 1200
// 'new' (on the server only from its first save), 'saved', 'saving' (a change on its way), 'error' (saveError says why).
const saveState = ref('saved')
const saveError = ref('')
// For a moment after a newer version was loaded.
const serverNote = ref('')
// The key of a copy just saved (Save a copy to server…), for the note's "Open the copy"; '' otherwise.
const copyKey = ref('')
// What the page is blocked for while a server file opens or a newer version loads; '' when it isn't.
const busy = ref('')
// A base's table whose file isn't on the server (or was deleted or closed from here).
const missing = ref(false)
// A base's table listed as a plain CSV file: bases hold CSVY files only, so it isn't opened.
const unsupported = inBase && !props.loose && !server.isCsvy(props.tableKey)
// A base follows its table's file when it moves from here (Rename / Move…, Save mine as a copy), and marks a table
// with edits on their way or not saved.
if (inBase) {
  watch(serverKey, (to, from) => from && to && emit('moved', from, to))
  watch(saveState, (s) => emit('state', s))
}
// The server's { key, size, uploaded } while asking which version stays; autosave waits meanwhile.
const conflict = shallowRef(null)
// While the open file is gone from the server (moved or deleted elsewhere): { movedTo, edited } for the dialog
// asking what next, movedTo being '' when it can't be told; autosave waits meanwhile.
const gone = shallowRef(null)
// Which dialog is open: the Open file one (with a note on why it opened, openNote), and 'new', 'copy',
// 'fork' (Save mine as a copy, from the conflict) or 'gone' (the same, from gone) for the server path one.
const openDialog = ref(false)
const openNote = ref('')
const pathDialog = ref('')
const openDialogRef = ref(null)
// Rename / Move… ({ key, focus: 'name' or 'folder' }) and Delete… (the key) of a server file, the open one or one in
// the Open file dialog; null and '' while closed.
const moveDialog = ref(null)
const deleteDialog = ref('')
// History… of a server file (HistoryDialog), on a server that keeps it: the file's key while it is open.
const historyDialog = ref('')
const historyOn = ref(false)
watch(server.connection, () => server.hasHistory().then((yes) => (historyOn.value = yes)), { immediate: true })
// The Connect to your server button, opened for a link to a server file while not connected.
const connectButton = ref(null)
// The server's { size, uploaded } as last loaded or saved (null while the file isn't on it), and the file as
// last loaded or saved (baseline): there are unsaved edits when the file as it would be saved now differs from it.
let remote = null
let baseline = null
// While a file loads, the view it brings in isn't a change.
let settling = false
// In a base, the table's link API while it is attached to the base's link hub (see onBuilt).
let attached = null
// While the open file is moved or deleted from here, its absence isn't news.
let relocating = false
let lastMeta = ''
let saveTimer
let noteTimer
// For a moment after a copy, cut, paste or clear in the grid: "Pasted 12 cells".
const gridNote = ref('')
let gridNoteTimer
function showGridNote(text) {
  gridNote.value = text
  clearTimeout(gridNoteTimer)
  gridNoteTimer = setTimeout(() => (gridNote.value = ''), 4000)
}

// The cell menu's Filter this value: its rules join every filter already there with AND (after an "All of the
// above, and…" divider when there is an OR since the last one), unless the same one already applies to every row
// shown. Like the Filter menu's edits, not a step in the table's history.
let cellRuleId = 0
function addCellFilters(list) {
  const same = (a, b) => a.field === b.field && a.op === b.op && a.value.toLowerCase() === b.value.toLowerCase()
  const binding = everywhere(rules.value)
  const fresh = list.filter((r) => !binding.some((x) => same(x, r)))
  if (!fresh.length) return showGridNote('Already filtered by this value')
  const first = needsAll(rules.value) ? 'all' : 'and'
  rules.value = [...rules.value, ...fresh.map((r, i) => ({ ...r, id: `cell-${cellRuleId++}`, join: i ? 'and' : first }))]
}
let saving = null

const openLabel = computed(() => (server.connection.value ? 'Open file…' : 'Open local file…'))
// The state the status bar shows: in an encrypted base, the base file's once this table's edits are in it.
const shownState = computed(() => (props.baseSave && saveState.value === 'saved' ? props.baseSave.state : saveState.value))
const saveLabel = computed(() => {
  if (props.baseSave && saveState.value === 'saved' && !server.stopped.value)
    return ({ saved: 'Saved', saving: 'Saving…' })[props.baseSave.state] ?? `Not saved: ${props.baseSave.error}`
  // Local mode's folder server gone: said whether or not there is anything to save yet.
  return server.stopped.value
    ? ['saved', 'new'].includes(saveState.value)
      ? `${server.STOPPED}: edits won’t be saved`
      : `Not saved: ${server.STOPPED}`
    : ({ new: 'New · saves with the first edit', saved: server.demo.value ? 'Demo · kept in this tab' : 'Saved', saving: 'Saving…' })[saveState.value] ??
        `Not saved: ${saveError.value}`
})

// The page URL follows the open server file and its tab; a local file has the root URL. A URL whose file waits
// to open stays as it is.
watch([serverKey, pendingKey, tab], ([key, pending, t]) => {
  // A base's URL is BaseApp's.
  if (pending || inBase) return
  const url = server.withLink(key ? `${server.pagePath(key)}${t === 'table' ? '' : `?view=${t}`}` : server.homePath)
  if (url !== location.pathname + location.search) history.replaceState(history.state, '', url)
})

// The browser tab's title names the open server file (without its folder), whichever way it came to be open; in base
// mode, BaseApp names the base.
if (!inBase)
  watch(
    [serverKey, server.connection],
    ([key, connected]) => (document.title = connected && key ? `CSVmax • ${key.split('/').pop()}` : 'CSVmax'),
    { immediate: true }
  )
// Its favicon is the open file's icon, CSV or CSVY (local or server); the app's own with nothing open.
if (!inBase) {
  const me = {}
  watch([doc, serverKey, csvy], ([d, key, y]) => (d || key ? setFavicon(me, fileIcon(y)) : clearFavicon(me)), { immediate: true })
  onUnmounted(() => clearFavicon(me))
}

// Server files this browser tab created with New file… (sessionStorage, see NEW_FILES_KEY).
function newFiles() {
  try {
    const keys = JSON.parse(sessionStorage.getItem(NEW_FILES_KEY))
    return Array.isArray(keys) ? keys : []
  } catch {
    return []
  }
}
function addNewFile(key) {
  try {
    sessionStorage.setItem(NEW_FILES_KEY, JSON.stringify([...newFiles().filter((k) => k !== key), key]))
  } catch {}
}

/** The open server file as it would be saved now. */
async function body() {
  flushTable()
  return server.isCsvy(serverKey.value) ? writeCsvy(meta.value, text.value) : text.value
}

/** An edit (or, for CSVY, a view change): save it shortly. A failed save is tried again here too. */
function changed() {
  if (!serverKey.value || settling) return
  saveState.value = 'saving'
  clearTimeout(saveTimer)
  // An encrypted base's table saves to this tab's memory at once; the base writes its file shortly after.
  saveTimer = setTimeout(saveNow, sealedTable ? 200 : SAVE_DELAY)
}
watch(meta, (m) => {
  if (!serverKey.value || settling || !server.isCsvy(serverKey.value)) return
  const json = JSON.stringify(m)
  if (json !== lastMeta) {
    lastMeta = json
    changed()
  }
})

/**
 * The server's entry for key when it isn't the one this tab last loaded or saved, else null. Only the list is read:
 * its size and time are compared, never the text, so the check costs the same for any size of file. A file this tab
 * had on the server that is gone from it is { gone: where it went, or '' }; one not saved there yet isn't a change.
 */
async function serverChange(key) {
  if (server.inVault(key)) {
    const entry = server.vaultEntry(key)
    return remote && entry.size === remote.size && entry.uploaded === remote.uploaded ? null : entry
  }
  const files = await server.listFiles()
  const entry = files.find((f) => f.key === key)
  if (!entry) return remote ? { gone: server.movedTo(key, files) ?? '' } : null
  // Opened without the list (the demo, server.fetchFile): this is the version opened.
  if (remote?.later) {
    remote = entry
    return null
  }
  if (remote && entry.size === remote.size && entry.uploaded === remote.uploaded) return null
  return entry
}

/** Save the open server file if it changed, unless the server's copy changed too: then ask. */
function saveNow() {
  clearTimeout(saveTimer)
  if (!serverKey.value || conflict.value || gone.value) return
  if (saving) return saving
  const key = serverKey.value
  saving = (async () => {
    try {
      const b = await body()
      if (b === baseline) return void (saveState.value = remote ? 'saved' : 'new')
      saveState.value = 'saving'
      const change = await serverChange(key)
      if (key !== serverKey.value || relocating) return
      if (change?.gone !== undefined) return lose(change.gone, true)
      if (change) return ask(change)
      const info = await server.writeFile(key, b)
      if (key !== serverKey.value) return
      remote = info
      baseline = b
      saveError.value = ''
      if ((await body()) === b) saveState.value = 'saved'
      else changed()
    } catch (e) {
      if (key !== serverKey.value) return
      saveState.value = 'error'
      saveError.value = e.message
    } finally {
      saving = null
    }
  })()
  return saving
}

/** Stop saving and ask which version stays: the server's (entry) or the one here. */
function ask(entry) {
  clearTimeout(saveTimer)
  saveState.value = 'error'
  saveError.value = 'changed elsewhere'
  conflict.value = entry
}

/** The open file is gone from the server: stop saving and ask what next (GoneDialog). */
function lose(movedTo, edited) {
  clearTimeout(saveTimer)
  saveState.value = 'error'
  saveError.value = 'gone from the server'
  gone.value = { movedTo, edited }
}

/**
 * Show a server file's content as the open file; entry is null for one not on the server yet. keepTab stays on the
 * tab shown, tab opens on that one (see loadText).
 */
async function applyServer(key, content, entry, { keepTab = false, tab: asked = null } = {}) {
  clearTimeout(saveTimer)
  settling = true
  detachLinks()
  pendingKey.value = ''
  serverKey.value = key
  missing.value = false
  conflict.value = gone.value = null
  const csvyFile = server.isCsvy(key)
  await loadText(content, sealedTable ? `${props.tableName}.csvy` : key.split('/').at(-1), {
    view: csvyFile ? null : server.serverView(key),
    csvy: csvyFile,
    keepTab,
    tab: asked,
  })
  remote = entry
  // The table settles the view it was given (widths, a sort) as it builds: that isn't an edit.
  await nextTick()
  await new Promise((r) => setTimeout(r, 300))
  baseline = await body()
  lastMeta = JSON.stringify(meta.value)
  settling = false
  saveState.value = entry ? 'saved' : 'new'
  saveError.value = ''
  onBuilt()
}

/** Back to a local file: nothing saves to the server any more, and the URL is the root again. */
function detach() {
  clearTimeout(saveTimer)
  serverKey.value = ''
  pendingKey.value = ''
  remote = baseline = null
  conflict.value = gone.value = null
  saveState.value = 'saved'
  saveError.value = ''
}

/** Before another file replaces the server one: save what's waiting, and ask when that fails. */
async function leaveServerFile() {
  if (!serverKey.value) return true
  if (saveState.value === 'saving') await saveNow()
  if (saveState.value !== 'saving' && saveState.value !== 'error') return true
  return confirm(`${serverKey.value} has changes that aren’t saved to the server. Leave them?`)
}

/** The server file key, read now; one missing from the server opens empty when this tab created it (New file…). */
async function fetchServerFile(key) {
  return (await server.fetchFile(key)) ?? (newFiles().includes(key) ? { entry: null, content: '' } : null)
}

/** Server files (the Open file dialog's), on a remote server: its page, after this file saved what was waiting. */
async function openServerFiles() {
  if (await leaveServerFile()) location.assign(server.withLink(server.filesPath))
}

async function openServerFile(key) {
  if (!(await leaveServerFile())) return
  busy.value = `Opening ${key}…`
  try {
    const file = await fetchServerFile(key)
    if (!file) throw new server.ServerError('not found on the server')
    server.addRecent(key)
    await applyServer(key, file.content, file.entry)
    closeOpenDialog()
  } catch (e) {
    tell(`Couldn’t open ${key} from ${server.host.value}: ${e.message}.`)
  } finally {
    busy.value = ''
  }
}

/**
 * The page URL's file (a link or a reload), once connected, on the URL's tab. One that isn't on the server says so
 * in the Open file dialog; when it can't be read, the URL stays, to try again with a reload.
 */
async function openUrlFile() {
  const key = pendingKey.value
  const where = server.host.value
  // A link to a base opens base mode.
  if (!inBase && server.isBase(key)) return emit('open-base', key)
  busy.value = `Opening ${key} from ${where}…`
  try {
    const file = server.isTable(key) && !server.keyProblem(key) && !unsupported ? await fetchServerFile(key) : null
    if (!file) {
      pendingKey.value = ''
      // A base's table whose file is missing says so in its pane (missing): the base names it.
      if (inBase) return void (missing.value = true)
      showOpen(
        server.isTable(key)
          ? `${key} isn’t on ${where}. Pick another file, or check the link.`
          : `The link names ${key}, which isn’t a CSV or CSVY file. Pick a file to open.`
      )
      return
    }
    // A base's tables aren't recent files: the base is.
    if (!inBase) server.addRecent(key)
    await applyServer(key, file.content, file.entry, { tab: urlFile.tab })
  } catch (e) {
    parseError.value = `Couldn’t open ${key} from ${where}: ${e.message}. Reload the page to try again.`
  } finally {
    busy.value = ''
  }
}
// A base's table opens once connected; App's own page, see onConnect.
if (inBase) watch(server.connection, (c) => c && pendingKey.value && openUrlFile())

/** The server's version, read now, in place of the one here; the tab stays. */
async function pull() {
  const key = serverKey.value
  busy.value = 'Loading the server’s newer version…'
  try {
    const entry = server.inVault(key) ? server.vaultEntry(key) : ((await server.listFiles()).find((f) => f.key === key) ?? null)
    await applyServer(key, entry ? await server.readFile(key) : '', entry, { keepTab: true })
  } catch (e) {
    saveState.value = 'error'
    saveError.value = `couldn’t load the server’s version (${e.message})`
    return
  } finally {
    busy.value = ''
  }
  copyKey.value = ''
  serverNote.value = sealedTable ? 'Brought in changes saved from another tab or device.' : 'Loaded a newer version from the server.'
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => (serverNote.value = ''), 6000)
}

/**
 * Back in this tab (or, in base mode, this table shown again): has the file changed on the server meanwhile? Then
 * load it, or ask when edits here aren't saved. Focus and visibilitychange both come when the tab is shown again:
 * a check already under way is the one for both.
 */
let checking = null
function checkServer() {
  checking ??= serverCheck().finally(() => (checking = null))
  return checking
}
async function serverCheck() {
  if (!serverKey.value || busy.value || conflict.value || gone.value || saving || settling || relocating || document.visibilityState !== 'visible')
    return
  const key = serverKey.value
  let change
  try {
    change = await serverChange(key)
  } catch {
    return // Offline or refused: the next save says so.
  }
  if (!change || key !== serverKey.value || conflict.value || gone.value || relocating) return
  if (change.gone !== undefined) lose(change.gone, (await body()) !== baseline)
  else if ((await body()) !== baseline) ask(change)
  else await pull()
}

// The conflict's three ways out. Overwrite with mine: the server's version is now the one this save goes over;
// only a later change there asks again.
function keepMine() {
  remote = conflict.value
  conflict.value = null
  saveNow()
}
function loadTheirs() {
  conflict.value = null
  pull()
}
// Save mine as a copy: the path dialog (the conflict comes back when it is canceled); the copy then is the file
// open here, and the server's version stays as it is.
async function saveFork(key, asCsvy) {
  await saveToServer(key, asCsvy)
  conflict.value = null
}

// The ways out when the file is gone. Open where it went (dropping unsaved edits); save it as a copy, which then is
// the file open here (the dialog comes back when that is canceled); or close it.
async function openMoved() {
  const from = serverKey.value
  const to = gone.value.movedTo
  detach()
  await openServerFile(to)
  if (inBase && serverKey.value === to) emit('moved', from, to)
}
async function saveGone(key, asCsvy) {
  await saveToServer(key, asCsvy)
  gone.value = null
}
async function closeServerFile() {
  detach()
  // A base's table stays in the base, empty, saying its file is gone.
  if (inBase) {
    await loadText('')
    missing.value = true
    return
  }
  await loadText('', '', { blank: true, tab: 'table' })
  showOpen()
}

/**
 * Rename / Move…: the server file from goes to to, over a file there only with overwrite (see server.moveFile). The
 * open file saves what's waiting first, then follows: its URL, name and the size and time its next save checks.
 * One not on the server yet (New file…) only takes the new key.
 */
async function moveServerFile(from, to, overwrite) {
  if (from !== serverKey.value) {
    await server.moveFile(from, to, overwrite)
    return openDialogRef.value?.refresh()
  }
  // What's waiting goes to the old path first; a save under way is waited for.
  await saveNow()
  relocating = true
  try {
    if (remote) {
      await server.moveFile(from, to, overwrite)
      remote = (await server.listFiles()).find((f) => f.key === to) ?? remote
    } else {
      if (!overwrite && (await server.listFiles()).some((f) => f.key === to)) throw new server.ServerError('already exists', 409)
      if (overwrite) await server.deleteFile(to).catch((e) => e.status === 404 || Promise.reject(e))
      addNewFile(to)
      server.addRecent(to)
    }
    serverKey.value = to
    name.value = to.split('/').at(-1)
  } finally {
    relocating = false
  }
  openDialogRef.value?.refresh()
}

/** Delete…: the server file key goes; the open file closes first, dropping what wasn't saved. */
async function deleteServerFile(key) {
  if (key !== serverKey.value) {
    await server.deleteFile(key)
    return openDialogRef.value?.refresh()
  }
  relocating = true
  try {
    clearTimeout(saveTimer)
    await saving
    if (remote) await server.deleteFile(key)
    await closeServerFile()
  } finally {
    relocating = false
  }
  openDialogRef.value?.refresh()
}

// New base… in the Open file dialog: BaseApp writes it once this file saved what was waiting.
async function createBase(key) {
  if (await leaveServerFile()) emit('open-base', key, { create: true })
}
async function openBase(key) {
  if (await leaveServerFile()) emit('open-base', key)
}

// The format is in the key's extension.
async function createServerFile(key) {
  if (!(await leaveServerFile())) return
  server.addRecent(key)
  addNewFile(key)
  await applyServer(key, '', null)
  closeOpenDialog()
}

/** Save mine as a copy (conflict, gone): upload the open file to key, which it then saves to as it changes. */
async function saveToServer(key, asCsvy) {
  flushTable()
  const b = asCsvy ? await writeCsvy(meta.value, text.value) : text.value
  const info = await server.writeFile(key, b)
  clearTimeout(saveTimer)
  serverKey.value = key
  name.value = key.split('/').at(-1)
  csvy.value = asCsvy
  remote = info
  baseline = b
  lastMeta = JSON.stringify(meta.value)
  saveState.value = 'saved'
  saveError.value = ''
  server.addRecent(key)
  saveView()
}

/** Save a copy to server…: upload the open server file as it is now to key, as CSV or CSVY; this one stays open. */
async function saveCopy(key, asCsvy) {
  flushTable()
  await server.writeFile(key, asCsvy ? await writeCsvy(meta.value, text.value) : text.value)
  server.addRecent(key)
  copyKey.value = key
  serverNote.value = `Saved a copy as ${key}.`
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => (serverNote.value = copyKey.value = ''), 10000)
}
async function openCopy() {
  const key = copyKey.value
  serverNote.value = copyKey.value = ''
  await openServerFile(key)
}

/** The stored local table, as the root URL shows it. */
const openLocal = () =>
  loadText(load(TEXT_KEY) || '', load(NAME_KEY) || '', { view: loadView(), csvy: load(CSVY_KEY) === 'true' })
/** The blank start page: the local table, empty. */
const blankStart = () => loadText('', '', { tab: 'table' })
/** Disconnected with nothing open: ask about a stored local table (resume), else the blank start page. */
const startLocal = () => (hasStored() ? resume() : blankStart())

/**
 * Disconnect: forget the server; a file open from it (or waiting to) closes, then startLocal. force: from
 * StoppedDialog, where the server can't take a save (it would hang on a paused one) and the dialog already offered
 * the unsaved file. A local folder's is Stop the local server: npx csvmax ends (once the file is saved), as only
 * forgetting it would leave it running, and a tab it serves would connect again on reload. Such a tab stays, showing
 * StoppedDialog until a new run; one on csvmax.com (--direct) disconnects.
 */
async function disconnectServer({ force = false } = {}) {
  // A base closes first: BaseApp asks every table.
  if (inBase) return emit('disconnect')
  if (!force && !(await leaveServerFile())) return
  if (server.viaAccess.value) return server.logOutAccess()
  if (!force && server.connection.value?.local) {
    try {
      await server.stopLocal()
    } catch (e) {
      return tell(e.message)
    }
    if (server.connection.value?.local?.self) return
  }
  server.disconnect()
  closeOpenDialog()
  detach()
  await loadText('', '', { blank: true, tab: 'table' })
  await startLocal()
}

// --- Questions about the local table -------------------------------------------------------------------------------
// Every one is a ConfirmDialog (choose): reload with a table stored (resume), work stored while connected
// (offerStored), Clear, opening a file over a table (REPLACE), and opening an upload (offerOpen). While connected only
// server files are worked on: a local file dropped, picked or pasted is uploaded (askUpload), and a stored local table
// is offered for upload. The local file's name is never shown, only suggested for the server file's.

// The question shown, { id, title, text, preview, buttons, cancel, focus, resolve }, or null.
const asking = shallowRef(null)
let askId = 0
/** Ask q (ConfirmDialog's props); resolves to the id of the button picked. */
const choose = (q) => new Promise((resolve) => (asking.value = { ...q, id: ++askId, resolve }))
function answered(id) {
  const q = asking.value
  asking.value = null
  q?.resolve(id)
}
const DISCARD = {
  title: 'Are you sure?',
  text: 'Changes will be lost.',
  buttons: [{ id: 'back', label: 'Go back' }, { id: 'discard', label: 'Discard', primary: true }],
  cancel: 'back',
  focus: 'back',
}
const CLEAR = {
  title: 'Are you sure?',
  text: 'Changes will be lost.',
  buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'clear', label: 'Clear', primary: true }],
  cancel: 'cancel',
  focus: 'cancel',
}

/** The stored local table's first rows and columns, its size and when it last changed (ConfirmDialog's preview). */
function storedPreview() {
  const parsed = parse(load(TEXT_KEY) ?? '', { header: header.value, delimiter: delimiter.value })
  return {
    columns: parsed.columns.slice(0, 5),
    rows: parsed.rows.slice(0, 4).map((r) => r.slice(0, 5)),
    rowCount: parsed.rows.length,
    columnCount: parsed.columns.length,
    changed: Number(load(CHANGED_KEY)) || null,
  }
}

/** Disconnected with a local table stored: Continue opens it; Discard (once sure) deletes it, for the blank start page. */
async function resume() {
  for (;;) {
    const q = {
      title: 'Continue where you left off?',
      preview: storedPreview(),
      buttons: [{ id: 'discard', label: 'Discard' }, { id: 'continue', label: 'Continue', primary: true }],
    }
    if ((await choose(q)) === 'continue') return openLocal()
    if ((await choose(DISCARD)) === 'discard') {
      clearStored()
      return blankStart()
    }
  }
}

/**
 * Connected (not the demo) with a local table stored: Save to server… uploads it under a name and folder (canceling
 * that asks again) and deletes it here, then offers to open it; Discard (once sure) deletes it.
 */
async function offerStored() {
  while (!inBase && server.connection.value && !server.demo.value && hasStored()) {
    const q = {
      title: 'You have work stored in this browser',
      preview: storedPreview(),
      buttons: [{ id: 'discard', label: 'Discard' }, { id: 'save', label: 'Save to server…', primary: true }],
    }
    if ((await choose(q)) === 'save') {
      const csv = load(TEXT_KEY)
      const view = loadView()
      const key = await askPath(load(NAME_KEY) || '', load(CSVY_KEY) === 'true', async (key, asCsvy) => {
        await server.writeFile(key, asCsvy ? await writeCsvy(toMeta(view, settings()), csv) : csv)
        if (!asCsvy) server.saveServerView(key, view)
      })
      if (!key) continue
      clearStored()
      return offerOpen(key)
    }
    if ((await choose(DISCARD)) === 'discard') return clearStored()
  }
}

/**
 * Connected: a local file's content goes to the server under a folder and name the user picks (its own name to start
 * with), as CSV or CSVY, then offers to open it. A CSVY file kept as CSVY goes as it is; as CSV, its view stays in
 * this browser, as a server CSV file's does.
 */
async function askUpload(content, fileName) {
  content = content.replace(/^\uFEFF/, '')
  const front = splitFrontMatter(content)
  let view = null
  if (front)
    try {
      const restored = fromMeta(await readYaml(front.yaml))
      if (restored) view = validView(restored.view)
    } catch {}
  const csv = front ? front.csv : content
  const key = await askPath(fileName, !!front || /\.csvy$/i.test(fileName), async (key, asCsvy) => {
    await server.writeFile(key, asCsvy ? (front ? content : await writeCsvy(toMeta({}, settings()), csv)) : csv)
    if (!asCsvy && view) server.saveServerView(key, view)
  })
  if (key) await offerOpen(key)
}

// Save to server's folder and name for an upload (ServerPathDialog): { name, csvy, action, done }, or null.
const uploadPath = shallowRef(null)
/** The key upload (async (key, csvy)) wrote to, once the dialog closes; null when it was canceled. */
function askPath(fileName, csvy, upload) {
  return new Promise((resolve) => {
    let saved = null
    uploadPath.value = {
      name: fileName.replace(/\.[^.]*$/, '') || 'data',
      csvy,
      action: async (key, asCsvy) => {
        await upload(key, asCsvy)
        server.addRecent(key)
        openDialogRef.value?.refresh()
        saved = key
      },
      done: () => {
        uploadPath.value = null
        resolve(saved)
      },
    }
  })
}

/** Just uploaded: open it for editing, or not now (the page stays as it is: the Open file dialog, or a file). */
async function offerOpen(key) {
  const q = {
    title: ['Open ', key, ' for editing?'],
    buttons: [{ id: 'later', label: 'Not now' }, { id: 'open', label: 'Open', primary: true }],
    cancel: 'later',
  }
  if ((await choose(q)) === 'open') await openServerFile(key)
}

async function clearLocal() {
  if ((await choose(CLEAR)) !== 'clear') return
  clearStored()
  await blankStart()
}

/** Connected (by the form, or a link's file waiting for it): only server files from now on, so the local table goes. */
async function onConnect() {
  if (local.value) {
    // What was waiting is kept first: it is offered for upload below.
    flushTable()
    if (textPending) {
      applyText()
      persist()
    }
    await loadText('', '', { blank: true, tab: 'table' })
  }
  if (pendingKey.value) await openUrlFile()
  else if (!serverKey.value && !server.demo.value) showOpen()
  await offerStored()
}
if (!inBase) watch(server.connection, (c, old) => c && !old && onConnect())

// Try the demo on the empty page: connecting, and why it couldn't.
const demoConnecting = ref(false)
const demoError = ref('')
async function tryDemo() {
  demoError.value = ''
  demoConnecting.value = true
  try {
    // Connected, the demo's picker comes up (demo.js welcome).
    await server.connect(DEMO.server, DEMO.key)
  } catch (e) {
    demoError.value = e.message
  } finally {
    demoConnecting.value = false
  }
}

// In the demo with no base open, its picker of bases (DemoWelcome with picker, up while welcome is) takes the place
// of the Open file dialog: the demo is for its bases.
const demoPicker = computed(() => !inBase && server.demo.value && welcome.value)
// The picker closed without a base picked (its close follows a pick too): with nothing open, the demo is over, so the
// page is the app's own blank one, not an empty page connected to the demo.
let pickedDemoBase = false
function pickDemoBase(key) {
  pickedDemoBase = true
  openBase(key)
}
function closeDemoPicker() {
  openNote.value = ''
  if (pickedDemoBase || doc.value || !server.demo.value) return
  server.leaveDemo()
  history.replaceState(history.state, '', server.homePath)
  // The browser's own connection: its Open file dialog; none: the local table.
  if (server.connection.value) {
    showOpen()
    offerStored()
  } else startLocal()
}
/** The Open file dialog, or the demo's picker, with note saying why it opened ('' for none). */
function showOpen(note = '') {
  openNote.value = note
  if (server.demo.value && !inBase) showWelcome()
  else openDialog.value = true
}

function openPicker() {
  if (inBase) emit('open-dialog')
  else if (server.connection.value) showOpen()
  else fileInput.value.click()
}
// Connected with nothing open: only server files are worked on, so the Open file dialog stays up (Disconnect leaves).
const locked = computed(() => !inBase && !serverKey.value && !!server.connection.value && !server.demo.value)
function closeOpenDialog() {
  openDialog.value = false
  openNote.value = ''
}
/** Why something couldn't be opened: in the Open file dialog while it is up, else in the status bar. */
function tell(why) {
  if (openDialog.value) openNote.value = why
  else parseError.value = why
}

const onFocus = () => checkServer()
// A base's table shown again may have changed on the server while another one showed (the page kept the focus).
if (inBase) watch(() => props.active, (on) => on && checkServer())
const onOnline = () => saveState.value === 'error' && !conflict.value && !gone.value && saveNow()
// Local mode's folder server answering again (after a pause): edits that couldn't be saved go now.
watch(server.stopped, (s) => s || onOnline())
// Signed in to Cloudflare Access again (AccessDialog): the same.
watch(server.accessEnded, (s) => s || onOnline())
const onBeforeUnload = (e) => {
  if (serverKey.value && (saveState.value === 'saving' || saveState.value === 'error')) e.preventDefault()
}
addEventListener('focus', onFocus)
document.addEventListener('visibilitychange', onFocus)
addEventListener('online', onOnline)
addEventListener('beforeunload', onBeforeUnload)

// --- Drag and drop -------------------------------------------------------

const dragging = ref(false)
let dragDepth = 0
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files')
function onDragEnter(e) {
  // A base's tables are server files: a dropped local file has nowhere to go.
  if (!hasFiles(e) || inBase) return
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
  // Not while a question or the upload's folder and name are asked.
  if (inBase || asking.value || uploadPath.value) return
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
  clearTimeout(gridNoteTimer)
  clearTimeout(saveTimer)
  clearTimeout(noteTimer)
  barObserver.disconnect()
  removeEventListener('pagehide', onUnload)
  removeEventListener('focus', onFocus)
  document.removeEventListener('visibilitychange', onFocus)
  removeEventListener('online', onOnline)
  removeEventListener('beforeunload', onBeforeUnload)
})

// What this tab shows: the URL's server file (once connected); else, connected, the Open file dialog; else the local
// table, asking first when one is stored. Connected, a local table stored is offered for upload over either.
applyText()
if (pendingKey.value && server.connection.value) openUrlFile().then(() => !inBase && offerStored())
else if (pendingKey.value) onMounted(() => connectButton.value?.show({ centered: true }))
else if (server.connection.value) {
  showOpen()
  offerStored()
} else if (atRoot && hasStored()) resume()

// For BaseApp: leave (save what's waiting, or ask; false to stay), and the table for a base's SQL report, as this
// file's own reports read it (sqlSource, sqlColumns), or a throw saying why there is none.
// Edits not saved to the server (StoppedDialog lists them), and the file as it would have been saved, downloaded.
const unsaved = computed(() => !!serverKey.value && ['saving', 'error'].includes(saveState.value))
const downloadUnsaved = () => download(server.isCsvy(serverKey.value) ? 'csvy' : 'csv')

/** sqlSource for the base's reports and apps, or a throw saying why the table can't be read. */
function baseSqlSource() {
  if (unsupported) throw new Error(`${props.tableKey} isn’t a CSVY file: bases hold CSVY files.`)
  if (missing.value) throw new Error(`${props.tableKey} isn’t on the server.`)
  if (!serverKey.value) throw new Error(`${props.tableKey} is still opening. Run the report again in a moment.`)
  return sqlSource()
}
defineExpose({
  leave: leaveServerFile,
  downloadUnsaved,
  // For an encrypted base (BaseApp): edits still waiting go to the vault now; the file's text as it is saved (null
  // when the table isn't open); whether it is; a check for a newer text the base merged in.
  async flush() {
    if (saveState.value === 'saving') await saveNow()
  },
  fileText: async () => (serverKey.value && server.isCsvy(serverKey.value) ? body() : null),
  opened: () => !!serverKey.value && server.isCsvy(serverKey.value),
  check: () => checkServer(),
  sqlSource: baseSqlSource,
  sqlColumns: () => (serverKey.value ? sqlColumns() : []),
  topRow,
  /**
   * For the base's apps (appbridge.js): the table as its grid shows it (view) or whole, as CsvTable's appRows gives
   * it; without a grid (still opening, or on the Text tab) every row of the file as parsed, with view false. Throws
   * saying why when the table can't be read.
   */
  appRows(view, withRows = true) {
    const grid = tab.value !== 'text' ? table.value?.appRows(view, withRows) : null
    if (grid) return grid
    const { columns, types, rows } = baseSqlSource()
    const entries = new Map((columnView.types ?? []).filter(Array.isArray))
    return {
      view: false,
      columns: columns.map((name) => {
        const entry = entries.get(name) ?? null
        return { name, type: entry?.type ?? 'text', settings: entry ? JSON.parse(JSON.stringify(entry)) : null, hidden: false }
      }),
      types,
      rows,
      ids: rows.map((_, i) => i),
      keys: null,
    }
  },
  /** Whether the table has no grid to wait for: on its Text tab, or not a table that opens (missing, a plain .csv). */
  noGrid: () => tab.value === 'text' || unsupported || missing.value,
  /** Whether the grid is built, so appRows(true) gives the view. */
  gridReady: () => tab.value !== 'text' && !!table.value?.appRows(true, false),
  /** The row at a place in the file (appRows' ids) once the grid is built, for opening it; else null. */
  rowAt: (i) => table.value?.rowAt(i) ?? null,
  /**
   * An app's edit (CsvTable's appEdit: a cell change, a row added or deleted, one step in the history): resolves to
   * the row's place in the file afterwards; throws saying why nothing changed.
   */
  async appEdit(op) {
    if (tab.value === 'text') throw new Error('it is open in its Text tab: switch it to Table (or another view) for apps to edit it')
    if (unsupported || missing.value || !table.value) throw new Error('it isn’t open as a table')
    return table.value.appEdit(op)
  },
  undo: () => table.value?.undo(),
  redo: () => table.value?.redo(),
  // Switching a desktop back to tabs closes every window, this table's SQL report's too.
  closeReport: () => (sqlReport.value = null),
})

// --- Links (base mode) ---------------------------------------------------------
// The table's grid joins the base's link hub once built (and again when built anew: the file read again), and
// leaves it when this table closes.
// Not while the file loads (settling): what the hub wrote into it then would be taken for the file as loaded, and
// never saved.
function onBuilt() {
  if (!props.links || !table.value || settling || !table.value.link.ready()) return
  attached = table.value.link
  props.links.attach(attached)
}
function detachLinks() {
  if (attached) props.links?.detach(attached)
  attached = null
}
onUnmounted(detachLinks)
const openLink = (other, value, onTop) => props.links?.open(other, value, onTop)
</script>

<template>
  <div
    ref="appEl"
    class="app"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <header v-if="!desktop" :inert="!!busy">
      <!-- In base mode: the base's menu and its tables (BaseApp). -->
      <slot v-if="inBase" name="header" />
      <template v-else>
        <button class="tab" :class="{ on: tab === 'table' }" @click="showTab('table')">Table</button>
        <button v-if="gallery.on" class="tab" :class="{ on: tab === 'gallery' }" @click="showTab('gallery')">Gallery</button>
        <button class="tab" :class="{ on: tab === 'text' }" @click="showTab('text')">Text</button>
      </template>
      <div class="spacer" />
      <DemoBadge />
      <!-- In base mode: the base's apps (BaseApp's AppButtons), left of Full screen. -->
      <slot v-if="inBase" name="apps" />
      <FullscreenButton />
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
      v-if="tab === 'text' && active"
      :inert="!!busy"
      :model-value="text"
      :error="parseError"
      :meta="csvy ? meta : null"
      :open-label="inBase ? '' : openLabel"
      :server="!!serverKey"
      :clearable="clearable"
      @clear="clearLocal"
      @update:model-value="onText"
      @open-file="openPicker"
      @show-table="showTab('table')"
    >
      <template v-if="inBase" #start>
        <ViewSwitch :tab="tab" :gallery="gallery.on" :views="views" :color="iconColor" @pick="showTab" />
        <span class="div" />
      </template>
    </TextPane>

    <main v-show="tab !== 'text'" class="viewer" :inert="!!busy">
      <div ref="bar" class="bar">
        <!-- Left: the file and its menus; they move into "⋯ More" first when the bar runs out of room. -->
        <!-- A base's tables are opened from the header; its toolbar switches the table's view instead. -->
        <template v-if="inBase">
          <ViewSwitch :tab="tab" :gallery="gallery.on" :views="views" :color="iconColor" @pick="showTab" />
          <!-- The Gallery has no Download or Copy as: the divider after them parts it from Undo already. -->
          <span v-if="!inGallery && !appView" class="div" />
          <!-- An app that edits the table: its edits are steps here, so Undo and Redo are on its bar too. -->
          <template v-if="appView && views.find((v) => v.name === tab)?.edits">
            <span class="div" />
            <button class="tool-icon" :disabled="!doc" title="Undo (⌘Z)" aria-label="Undo" @click="table.undo()"><Icon name="undo" /></button>
            <button class="tool-icon" :disabled="!doc" title="Redo (⌘Y)" aria-label="Redo" @click="table.redo()"><Icon name="redo" /></button>
          </template>
        </template>
        <!-- An app's view has the view switcher alone: the table's tools are for the table. -->
        <template v-if="!appView">
        <button v-if="!inBase" @click="openPicker">{{ openLabel }}</button>
        <button v-if="clearable && !inGallery" title="Empty the table: it is deleted from this browser" @click="clearLocal">Clear</button>
        <template v-if="!inGallery">
          <Teleport defer :to="overflowTo" :disabled="!moved.has('download')">
            <div class="tb" :class="{ 'in-menu': moved.has('download') }">
              <DownloadMenu :options="downloads" :disabled="!doc" @pick="download" />
            </div>
          </Teleport>
          <Teleport defer :to="overflowTo" :disabled="!moved.has('copy')">
            <div class="tb" :class="{ 'in-menu': moved.has('copy') }">
              <DownloadMenu label="Copy as" :status="copied" :options="COPIES" :disabled="!doc" @pick="copyAs" />
            </div>
          </Teleport>
        </template>
        <span class="div" />
        <button class="tool-icon" :disabled="!doc" title="Undo (⌘Z)" aria-label="Undo" @click="table.undo()"><Icon name="undo" /></button>
        <button class="tool-icon" :disabled="!doc" title="Redo (⌘Y)" aria-label="Redo" @click="table.redo()"><Icon name="redo" /></button>
        <span class="div" />
        <Teleport v-if="!inGallery" defer :to="overflowTo" :disabled="!moved.has('columns')">
          <div class="tb" :class="{ 'in-menu': moved.has('columns') }">
            <ColumnsMenu
              :columns="columns"
              @toggle="(field, visible) => table.setColumnVisible(field, visible)"
              @show-all="table.showAllColumns()"
            />
          </div>
        </Teleport>
        <Teleport v-if="inGallery" defer :to="overflowTo" :disabled="!moved.has('newcard')">
          <div class="tb" :class="{ 'in-menu': moved.has('newcard') }">
            <!-- Says so while Shift is held, as the table's "+ Add row" bar does. -->
            <button :disabled="!doc" title="Add a card at the end and open it; with Shift, at the top" @click="galleryView?.addCard($event.shiftKey)">
              + New card{{ shiftHeld ? ' at top' : '' }}
            </button>
          </div>
        </Teleport>
        <Teleport v-if="inGallery" defer :to="overflowTo" :disabled="!moved.has('customize')">
          <div class="tb customize-at" :class="{ 'in-menu': moved.has('customize') }">
            <button
              class="customize-trigger"
              :class="{ on: customizing }"
              :disabled="!doc"
              aria-haspopup="dialog"
              :aria-expanded="customizing"
              title="Choose each card's title, its fields and the main content"
              @click="customizing = !customizing"
            >
              Customize cards<span class="caret" />
            </button>
            <CustomizeCards
              v-if="doc && customizing"
              :columns="cardColumns"
              :settings="cardSettings"
              @update="updateGallery"
              @card="setCard"
              @close="customizing = false"
            />
          </div>
        </Teleport>
        <Teleport defer :to="overflowTo" :disabled="!moved.has('filter')">
          <div class="tb" :class="{ 'in-menu': moved.has('filter') }">
            <FilterMenu
              v-model:rules="rules"
              :columns="columns"
              :values="(field, chips) => table.columnValues(field, chips)"
              :chips="(field) => table.multiChips(field)"
              :checks="(field) => table.isCheck(field)"
            />
          </div>
        </Teleport>
        <Teleport v-if="!inGallery" defer :to="overflowTo" :disabled="!moved.has('group')">
          <div class="tb" :class="{ 'in-menu': moved.has('group') }">
            <GroupMenu
              :columns="columns"
              :groups="groups"
              @set="(list) => table.setGroups(list)"
              @all="(open) => table.setAllGroups(open)"
            />
          </div>
        </Teleport>
        <template v-if="!inGallery">
          <Teleport defer :to="overflowTo" :disabled="!moved.has('reports')">
            <div class="tb" :class="{ 'in-menu': moved.has('reports') }">
              <ReportsMenu
                :reports="reports"
                :disabled="!doc"
                :columns="sqlColumns"
                @open="openReport"
                @new="openReport(null)"
                @delete="(i) => (reports.splice(i, 1), followReport(i))"
                @move="moveReport"
              />
            </div>
          </Teleport>
          <Teleport defer :to="overflowTo" :disabled="!moved.has('review')">
            <div v-if="doc && suggestionCount" class="tb" :class="{ 'in-menu': moved.has('review') }">
              <button
                class="suggest"
                title="Text columns that look like numbers, dates, chips, links, emails or long text: give them a type"
                @click="table.reviewSuggestions()"
              >
                Review suggestions ({{ suggestionCount }})
              </button>
            </div>
          </Teleport>
        </template>
        <!-- Last on the left: the tab's settings (the Gallery tab's is only Gallery view), and whatever doesn't fit. -->
        <MoreMenu
          :overflow-id="overflowId"
          :dot="!inGallery && !!settingsNote"
          :dot-title="settingsNote"
          :overflowing="movedCount > 0"
        >
          <!-- Menu items: a button with role="menuitemcheckbox" and a .check for an on/off setting, a .more-item label for a select. -->
          <template #default="{ close }">
            <div v-if="serverKey && !sealedTable" class="file-items">
              <button v-if="historyOn" class="more-item" @click="close(), (historyDialog = serverKey)">History…</button>
              <button class="more-item" @click="close(), (moveDialog = { key: serverKey, focus: 'name' })">Rename / Move…</button>
              <button class="more-item" @click="close(), (deleteDialog = serverKey)">Delete…</button>
            </div>
            <div v-if="!inGallery" class="header-item">
              <button
                class="more-item"
                role="menuitemcheckbox"
                :aria-checked="header"
                title="Use the first row as column names"
                @click="setHeader(!header)"
              >
                <span class="check" :class="{ on: header }" />Header row
                <span v-if="headerHintShown" class="changed">{{ detectedHeader ? 'first row looks like names' : 'first row looks like data' }}</span>
              </button>
              <button
                v-if="headerHintShown"
                class="hint-dismiss"
                :title="`Keep Header row ${header ? 'on' : 'off'} and hide this hint for this file`"
                :aria-label="`Dismiss: keep Header row ${header ? 'on' : 'off'}`"
                @click="(headerHint = rowKey), $event.currentTarget.previousElementSibling.focus()"
              >
                ✕
              </button>
            </div>
            <!-- Unchecked in the Gallery tab, it goes back to the Table: the menu closes with the tab. -->
            <button
              class="more-item"
              role="menuitemcheckbox"
              :aria-checked="gallery.on"
              title="Show the rows as cards in a Gallery tab, for this file"
              @click="inGallery && close(), setGallery(!gallery.on)"
            >
              <span class="check" :class="{ on: gallery.on }" />Gallery view
            </button>
            <label v-if="!inGallery" class="more-item">
              <span>Delimiter</span>
              <select :value="delimiter" @change="setDelimiter($event.target.value)">
                <option v-for="d in DELIMITERS" :key="d.label" :value="d.value">
                  {{ d.value ? d.label : `Auto (${delimiterName(dialect.delimiter || ',')})` }}
                </option>
              </select>
              <span v-if="delimiter" class="changed dot-mark" title="Set by hand" />
            </label>
          </template>
        </MoreMenu>
        <div class="spacer" />
        <!-- Right: the sort, the quick filter, Row height (Card size in the Gallery) and Text size. -->
        <button v-if="sort" class="sorted" title="Clear sort and go back to file order" @click="table.clearSort()">
          Sorted by <strong>{{ sort.title || 'untitled' }}</strong>
          <span :class="sort.dir === 'asc' ? 'up' : 'down'" />
          <span class="x" aria-label="Clear sort" />
        </button>
        <input
          id="quick-filter"
          v-model="filter"
          name="quick-filter"
          autocomplete="off"
          data-1p-ignore
          data-lpignore="true"
          data-bwignore
          data-form-type="other"
          class="search"
          :class="{ filled: filter }"
          type="search"
          placeholder="Quick filter"
          aria-label="Quick filter"
          title="Quick filter: show rows where any cell contains this"
          :disabled="!doc"
        />
        <Teleport v-if="!inGallery" defer :to="overflowTo" :disabled="!moved.has('rows')">
          <div class="tb" :class="{ 'in-menu': moved.has('rows') }">
            <span class="caption">Row height</span>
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
          </div>
        </Teleport>
        <Teleport v-else defer :to="overflowTo" :disabled="!moved.has('cards')">
          <div class="tb" :class="{ 'in-menu': moved.has('cards') }">
            <span class="caption">Card size</span>
            <div class="rows" role="radiogroup" aria-label="Card size">
              <button
                v-for="c in CARD_SIZES"
                :key="c.id"
                role="radio"
                :aria-checked="cardSize === c.id"
                :aria-label="`${c.label} cards`"
                :title="`${c.label} cards`"
                :class="{ on: cardSize === c.id }"
                @click="updateGallery({ size: c.id })"
              >
                <span class="size">{{ c.label[0] }}</span>
              </button>
            </div>
          </div>
        </Teleport>
        <Teleport defer :to="overflowTo" :disabled="!moved.has('zoom')">
          <div class="tb" :class="{ 'in-menu': moved.has('zoom') }">
            <span class="caption">Text size</span>
            <div class="zoom" role="group" :aria-label="inGallery ? 'Card text size' : 'Grid text size'">
              <button title="Smaller text" aria-label="Smaller text" :disabled="zoom === ZOOMS[0]" @click="setZoom(-1)">
                <span class="minus" />
              </button>
              <button class="level mono" title="Reset to 100%" @click="setZoom(0)">{{ Math.round(zoom * 100) }}%</button>
              <button title="Larger text" aria-label="Larger text" :disabled="zoom === ZOOMS.at(-1)" @click="setZoom(1)">
                <span class="plus" />
              </button>
            </div>
          </div>
        </Teleport>
        </template>
      </div>

      <div class="body">
        <CsvTable
          ref="table"
          :doc="doc"
          :filter="filter"
          :rules="rules"
          :active="tab !== 'text' && (active || offstage)"
          :links="links"
          :scale="tableZoom"
          :lines="lines"
          :saved="savedView.columns"
          @change="onTableChange"
          @count="counts = $event"
          @sort="sort = $event"
          @group="groups = $event"
          @columns="columns = $event"
          @suggestions="suggestionCount = $event"
          @view="onView"
          @renamed="onRenamed"
          @rows="onRowsTouched"
          @note="showGridNote"
          @filter="addCellFilters"
          @open="openOwnRow"
          @open-link="openLink"
          @built="onBuilt"
        />
        <CardPopup
          v-if="openRow && table && active"
          :api="table.gallery"
          :row="openRow"
          :rows="shownRows"
          :tick="galleryTick"
          :settings="cardSettings"
          :display="popupDisplay"
          :context="inBase ? tableName : ''"
          :depth="stackDepth"
          noun="row"
          @customize="setCard"
          @display="setPopupDisplay"
          @go="(row) => (openRow = row)"
          @delete="deleteRow"
          @close="closeRow"
        />
        <!-- The base's stacked popups in this table: linked rows opened from a popup. -->
        <template v-if="table">
          <CardPopup
            v-for="l in layers"
            :key="l.key"
            :api="table.gallery"
            :row="l.row"
            :rows="layerRows"
            :tick="galleryTick"
            :settings="cardSettings"
            :display="popupDisplay"
            :context="tableName"
            :depth="l.depth"
            :stacked="l.stacked"
            :window-key="desktop ? `r${l.key}` : ''"
            :owner="tableKey"
            noun="row"
            @customize="setCard"
            @display="setPopupDisplay"
            @go="(row) => emit('go-layer', l.key, row)"
            @delete="(row) => (emit('close-layer', l.key), table.gallery.delete(row))"
            @close="emit('close-layer', l.key)"
          />
        </template>
        <GalleryView
          v-if="tab === 'gallery' && doc && table && active"
          ref="galleryView"
          :api="table.gallery"
          :tick="galleryTick"
          :settings="cardSettings"
          :scale="galleryZoom"
          :width="cardWidth"
          :thumbs="cardSize !== 'large'"
          :display="popupDisplay"
          :context="inBase ? tableName : ''"
          :depth="stackDepth"
          :windows="desktop"
          @customize="setCard"
          @display="setPopupDisplay"
          @open-row="(row) => emit('open-row', row)"
        />
        <div v-for="v in openedViews" v-show="tab === v" :key="v" class="app-view">
          <slot name="view" :view="v" :shown="active && tab === v" />
        </div>
        <div v-if="!doc && serverKey" class="empty">
          <p class="lead"><span class="mono">{{ serverKey }}</span> is empty.</p>
          <p>Paste CSV text, or type it in the Text tab. It saves to the server as you edit.</p>
          <div class="actions">
            <button class="primary" @click="pasteDocument">Paste</button>
            <button @click="showTab('text')">Type in the Text tab</button>
          </div>
        </div>
        <div v-else-if="inBase && !doc" class="empty">
          <template v-if="unsupported">
            <p class="lead"><span class="mono">{{ tableKey }}</span> isn’t supported.</p>
            <p>Bases hold CSVY files, and this is a plain CSV file. Open it on its own and save a copy as CSVY, then point the table at the copy in Edit details, or take it out there.</p>
            <div class="actions">
              <button class="primary" @click="emit('edit-base')">Edit details…</button>
            </div>
          </template>
          <p v-else-if="missing && loose" class="lead"><span class="mono">{{ tableKey }}</span> isn’t on {{ server.host.value }}.</p>
          <template v-else-if="missing">
            <p class="lead"><span class="mono">{{ tableKey }}</span> isn’t on {{ server.host.value }}.</p>
            <p>The base lists it as this table. Point the table at another file, or take it out, in Edit details.</p>
            <div class="actions">
              <button class="primary" @click="emit('edit-base')">Edit details…</button>
            </div>
          </template>
          <p v-else-if="parseError" class="lead">Couldn’t open <span class="mono">{{ tableKey }}</span>.</p>
        </div>
        <div v-else-if="pendingKey && !server.connection.value" class="empty">
          <p class="lead">Connect to your server to open <span class="mono">{{ pendingKey }}</span>.</p>
          <p>The link names a file on your server. Once connected, it opens here.</p>
          <div class="actions">
            <button class="primary" @click="connectButton.show({ centered: true })">Connect to your server…</button>
          </div>
        </div>
        <div v-else-if="!doc" class="empty">
          <p class="lead">Open a CSV file to view and edit it.</p>
          <p>Drop a file anywhere on the page, open one, or paste CSV text.</p>
          <div class="actions">
            <button class="primary" @click="openPicker">{{ openLabel }}</button>
            <button @click="pasteDocument">Paste</button>
          </div>
          <p v-if="server.demo.value" class="note">
            Connected to the CSVmax demo: changes stay in this tab until you reload.
          </p>
          <p v-else-if="server.connection.value" class="note">
            Connected to {{ server.host.value }}: files open from it and save back there.
          </p>
          <p v-else class="note">Everything stays in this browser. Nothing is uploaded.</p>
          <section v-if="!server.connection.value && DEMO.server && DEMO.key" class="try-demo" aria-labelledby="try-demo-title">
            <div class="try-head">
              <span class="marks" aria-hidden="true"><span class="sq" /><span class="ci" /><span class="tri" /></span>
              <h2 id="try-demo-title">New to CSVmax?</h2>
            </div>
            <p>Take it for a spin with sample tables, a base of linked tables and SQL reports. Change anything you like: nothing is saved.</p>
            <p v-if="demoError" class="demo-error" role="alert"><span class="dot" />{{ demoError }}</p>
            <button class="try" :disabled="demoConnecting" @click="tryDemo">{{ demoConnecting ? 'Connecting…' : 'Try the demo' }}<span v-if="!demoConnecting" class="arrow" aria-hidden="true">→</span></button>
          </section>
          <!-- What a folder (npx csvmax) or a server adds: the bottom-right button's form, in the middle of the page. -->
          <section v-if="!server.connection.value" class="own-server" aria-labelledby="own-server-title">
            <div>
              <h2 id="own-server-title">Connect a folder or server for more</h2>
              <ul>
                <li>Every edit saves back to the file</li>
                <li>Bases: linked tables, queried together with SQL</li>
                <li>Images and Markdown documents from the folder in cells and cards</li>
              </ul>
            </div>
            <button @click="connectButton.show({ centered: true })">Connect…</button>
          </section>
        </div>
      </div>
    </main>

    <footer class="status">
      <template v-if="tab !== 'text'">
        <div v-if="parseError" class="error"><span class="dot" />{{ parseError }}</div>
        <template v-if="doc">
          <div class="ok"><span class="tick" />{{ summary }}</div>
          <span class="meta">{{ delimiterName(dialect.delimiter) }}-separated</span>
        </template>
      </template>
      <template v-if="serverKey">
        <span v-if="sealedTable" class="meta name sealed" :title="`${tableName} is kept inside the encrypted base, not as a file of its own`">
          <Icon name="lock" />{{ tableName }}
        </span>
        <button
          v-else
          class="meta name mono rename"
          :disabled="server.demo.value"
          :title="`${server.connection.value?.url}/${serverKey} — ${server.demo.value ? `renaming and moving aren’t available in the demo` : 'click to rename or move'}`"
          @click="moveDialog = { key: serverKey, focus: 'name' }"
        >
          {{ serverKey }}
        </button>
        <span class="save" :class="server.stopped.value ? 'error' : shownState" role="status" :title="shownState === 'error' || server.stopped.value ? saveLabel : undefined">
          <span class="mark" />{{ saveLabel }}
        </span>
      </template>
      <template v-else-if="doc">
        <span v-if="edited" class="meta edited"><span class="tri" />Edited</span>
      </template>
      <span v-if="serverNote" class="server-note" role="status">
        <span class="tick" />{{ serverNote }}<button v-if="copyKey && !inBase" class="note-action" @click="openCopy">Open the copy</button>
      </span>
      <span v-if="gridNote && tab === 'table'" class="grid-note" role="status"><span class="tick" />{{ gridNote }}</span>
      <div class="spacer" />
      <span v-if="doc && tab === 'table'" class="hint mouse-hint">Double-click or Enter to edit · Right-click for rows and columns</span>
      <span v-else-if="doc && tab === 'gallery'" class="hint">Click a card to open it · {{ sort ? 'Clear the sort to drag cards' : 'Drag to reorder' }}</span>
      <!-- A desktop has one, at the bottom of the page (BaseApp). -->
      <ServerConnect v-if="!desktop" ref="connectButton" :inert="!!busy" @disconnect="disconnectServer" @server-files="openServerFiles" />
    </footer>

    <SqlDialog
      v-if="sqlReport"
      :key="`${desktop}:${sqlReport.n}`"
      :window-key="desktop ? reportKey : ''"
      :source="sqlSource"
      :report="sqlReport.index === null ? null : reports[sqlReport.index]"
      :delimiter="dialect.delimiter || ','"
      :columns="sqlColumns"
      :file-key="serverKey"
      :base-tables="baseTables.filter((t) => t.path !== tableKey).map(({ name, path }) => ({ name, path }))"
      :server-save="serverKey && server.isCsvy(serverKey) ? { state: saveState, error: saveError } : null"
      @save="saveReport"
      @close="sqlReport = null"
    />

    <div v-if="dragging" class="drop"><span>Drop to open</span></div>
    <div v-if="busy" class="busy" role="status"><span>{{ busy }}</span></div>

    <DemoWelcome v-if="demoPicker" picker :note="openNote" @open-base="pickDemoBase" @close="closeDemoPicker" />
    <OpenDialog
      v-if="openDialog"
      ref="openDialogRef"
      :note="openNote"
      :open-key="serverKey"
      :locked="locked"
      @server-files="openServerFiles"
      @open-server="openServerFile"
      @open-base="openBase"
      @new-base="pathDialog = 'base'"
      @new-sealed-base="pathDialog = 'sealed'"
      @move="(key, focus) => (moveDialog = { key, focus })"
      @delete="(key) => (deleteDialog = key)"
      @history="(key) => (historyDialog = key)"
      @new="pathDialog = 'new'"
      @upload="fileInput.click()"
      @paste="pasteDocument"
      @disconnect="disconnectServer"
      @close="closeOpenDialog"
    />
    <ServerPathDialog
      v-if="pathDialog"
      :mode="pathDialog"
      :current="pathDialog === 'copy' || pathDialog === 'fork' || pathDialog === 'gone' ? serverKey : ''"
      :action="{ copy: saveCopy, fork: saveFork, gone: saveGone, new: createServerFile, base: createBase, sealed: createBase }[pathDialog]"
      @close="pathDialog = ''"
    />
    <ServerPathDialog
      v-if="moveDialog"
      mode="move"
      :current="moveDialog.key"
      :focus="moveDialog.focus"
      :action="(to, overwrite) => moveServerFile(moveDialog.key, to, overwrite)"
      @close="moveDialog = null"
    />
    <!-- A restored version of the open file is taken as a change from elsewhere (checkServer): loaded, or asked about. -->
    <HistoryDialog v-if="historyDialog" :name="historyDialog" @restored="historyDialog === serverKey && checkServer()" @close="historyDialog = ''" />
    <DeleteDialog
      v-if="deleteDialog"
      :name="deleteDialog"
      :open="deleteDialog === serverKey"
      :action="() => deleteServerFile(deleteDialog)"
      @close="deleteDialog = ''"
    />
    <GoneDialog
      v-if="gone && !pathDialog && active"
      :name="serverKey"
      :moved-to="gone.movedTo"
      :edited="gone.edited"
      @open="openMoved"
      @fork="pathDialog = 'gone'"
      @close-file="closeServerFile"
    />
    <!-- Local mode's server gone: over everything, so nothing more is edited (a base shows its own, for all tables). -->
    <StoppedDialog
      v-if="server.stopped.value && server.connection.value?.local && !inBase"
      :root="server.connection.value.local.root"
      :self="!!server.connection.value.local.self"
      :here="server.stoppedHere.value"
      :files="unsaved ? [serverKey] : []"
      @download="downloadUnsaved"
      @disconnect="disconnectServer({ force: true })"
    />
    <!-- Hidden while Save mine as a copy asks for a name; canceling that brings it back. -->
    <ConflictDialog
      v-if="conflict && !pathDialog && active"
      :name="sealedTable ? tableName : serverKey"
      :no-copy="sealedTable"
      @keep="keepMine"
      @load="loadTheirs"
      @fork="pathDialog = 'fork'"
    />

    <PathPicker
      v-if="server.pathRequest.value && !inBase"
      :value="server.pathRequest.value.value"
      :pick="server.pathRequest.value.pick"
      :multi="server.pathRequest.value.multi"
      :make-public="server.pathRequest.value.makePublic"
      :folder="server.pathRequest.value.folder"
      :upload-folder="server.pathRequest.value.uploadFolder"
      :upload-first="server.pathRequest.value.uploadFirst"
      @done="server.pathRequest.value.resolve"
    />

    <!-- Last: over the Open file dialog, which may open in the same moment. -->
    <ServerPathDialog
      v-if="uploadPath"
      mode="upload"
      :name="uploadPath.name"
      :csvy="uploadPath.csvy"
      :action="uploadPath.action"
      @close="uploadPath.done"
    />
    <ConfirmDialog
      v-if="asking"
      :key="asking.id"
      :title="asking.title"
      :text="asking.text"
      :preview="asking.preview"
      :buttons="asking.buttons"
      :cancel="asking.cancel"
      :focus="asking.focus"
      @answer="answered"
    />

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
  /* Its own layer over the page body: its menus (z-index 20–30 inside it) open over the Gallery, which
     covers the table with a z-index of its own. Without one, those menus and the gallery shared the page's
     stacking context and the gallery, later in the page, painted over the ones with the same z-index. */
  position: relative;
  z-index: 30;
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 4px;
  padding: 10px 20px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}
.bar > *, .tb { flex: none; }
/* Parts the left side, ending with "⋯ More", from the sort, the quick filter, Row height and Text size. */
.bar > .spacer { flex: 1; min-width: 0; }
.bar button, .tb button {
  padding: 5px 8px;
  border: none;
  background: transparent;
  white-space: nowrap;
}
.bar button:hover:not(:disabled), .tb button:hover:not(:disabled) { background: var(--hover); }
.bar button:disabled, .tb button:disabled { color: var(--muted); cursor: default; }
.bar :deep(.trigger) { padding: 5px 8px; gap: 7px; }
.bar button.tool-icon { display: flex; align-items: center; justify-content: center; min-width: 32px; height: 28px; padding: 0 8px; font-size: 16px; }
.customize-at { position: relative; }
.bar button.customize-trigger { display: flex; align-items: center; gap: 8px; padding: 5px 10px; }
.bar button.customize-trigger.on { background: var(--hover); }
.caret { width: 9px; height: 7px; background: currentColor; clip-path: polygon(0 0, 100% 0, 50% 100%); }
.tb button.suggest { display: flex; align-items: center; gap: 7px; }
.tb button.suggest::before { content: ''; width: 8px; height: 8px; background: var(--yellow); }
.div { flex: none; width: 1px; height: 18px; background: var(--edge); margin: 0 4px; }
.caption { display: none; }
/* A toolbar item moved into the "⋯" menu: one row each, its own menu opening under it (MoreMenu keeps it in the window). */
.tb.in-menu { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 2px 6px; }
.tb.in-menu .caption { display: inline; padding-left: 8px; font-weight: 600; }
.tb.in-menu > :deep(div:only-child), .tb.in-menu > button { flex: 1; }
.tb.in-menu :deep(.trigger) { width: 100%; justify-content: space-between; }
.more-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 14px;
  border: none;
  background: transparent;
  text-align: left;
  white-space: nowrap;
}
button.more-item:hover { background: var(--hover); }
.file-items { display: flex; flex-direction: column; padding-bottom: 4px; margin-bottom: 4px; border-bottom: 1px solid var(--line); }
label.more-item > span:first-child { font-weight: 600; letter-spacing: 0.02em; margin-right: auto; }
.more-item select {
  padding: 4px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
}
.changed { margin-left: auto; padding-left: 10px; color: var(--muted-2); font-size: 12px; }
.dot-mark { flex: none; width: 7px; height: 7px; padding: 0; margin: 0; border-radius: 50%; background: var(--red); }
/* Header row with its hint's dismiss button on the right. */
.header-item { display: flex; align-items: stretch; }
.header-item > .more-item { flex: 1; min-width: 0; }
.header-item:has(.hint-dismiss) > .more-item { padding-right: 6px; }
.hint-dismiss { flex: none; width: 28px; padding: 0; border: none; background: transparent; color: var(--muted-2); font-size: 12px; }
.hint-dismiss:hover { background: var(--hover); color: inherit; }
button.more-item .changed::before { content: ''; display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: var(--red); }
.check {
  flex: none;
  width: 12px;
  height: 12px;
  border: 1px solid var(--edge);
}
.check.on { background: var(--blue); border-color: var(--blue); }
/* Quick filter: compact, wider while in use; it gives way before anything moves into the "⋯" menu. */
.bar .search {
  flex: 0 1 150px;
  min-width: 80px;
  margin: 0 6px;
  padding: 4px 10px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  font-size: 13px;
  transition: flex-basis 0.15s;
}
.bar .search:focus, .bar .search.filled { flex-basis: 260px; }
.bar .search:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.bar .search:disabled { opacity: 0.5; }
.bar button.sorted {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 8px 4px 10px;
  border: 1px solid var(--edge);
  font-size: 13px;
}
.sorted strong { font-weight: 600; max-width: 16ch; overflow: hidden; text-overflow: ellipsis; }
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
.zoom { display: flex; align-items: center; border: 1px solid var(--edge); margin-right: 4px; }
.zoom button { display: grid; place-items: center; min-width: 28px; height: 26px; padding: 0 6px; }
.zoom .level { min-width: 52px; font-size: 12px; border-left: 1px solid var(--line); border-right: 1px solid var(--line); }
.minus, .plus { position: relative; width: 10px; height: 10px; }
.rows { display: flex; align-items: center; border: 1px solid var(--edge); margin-right: 4px; }
.rows button { display: grid; place-items: center; min-width: 30px; height: 26px; padding: 0 7px; }
.rows button + button { border-left: 1px solid var(--line); }
/* :hover too, so the toolbar's button hover (.bar/.tb button:hover) doesn't win over the selected look. */
.rows button.on, .rows button.on:hover { background: var(--fill); color: var(--fill-ink); }
.rows .icon { font-size: 15px; }
.rows .size { font-size: 12px; font-weight: 600; line-height: 1; }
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
/* An app as the table's view: over the grid, as the Gallery is. */
.app-view { position: absolute; inset: 0; z-index: 20; background: var(--bg); }
.empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 24px;
  overflow-y: auto;
  color: var(--muted-2);
  text-align: center;
}
/* Centered between the toolbar and the status bar by these margins, not justify-content: taller than the page's
   middle, it scrolls from its top instead of being cut off at both ends. */
.empty > :first-child { margin-top: auto; }
.empty > :last-child { margin-bottom: auto; }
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
/* Try the demo, under the empty page's actions while not connected. */
.try-demo {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  width: min(440px, 100%);
  margin-top: 40px;
  padding: 18px 22px 20px;
  border: 2px solid var(--edge);
  background: var(--bg);
  color: var(--muted-2);
  text-align: left;
  line-height: 1.45;
}
.try-head { display: flex; align-items: center; gap: 12px; }
.try-head .marks { display: flex; padding: 0; }
.try-demo h2 { margin: 0; color: var(--ink); font-size: 16px; font-weight: 600; }
.try {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 4px;
  padding: 7px 16px;
  border: 1px solid var(--blue);
  background: var(--blue);
  color: #fff;
  font-weight: 600;
}
.try:hover:not(:disabled) { background: var(--red); border-color: var(--red); }
.try:disabled { opacity: 0.7; cursor: default; }
.try .arrow { transition: transform 0.15s; }
.try:hover:not(:disabled) .arrow { transform: translateX(3px); }
.demo-error { display: flex; align-items: baseline; gap: 8px; color: var(--red); font-size: 13px; }
/* Connect your own server: Try the demo's shape, quieter (a thin line, no fill or marks, a plain button), so the
   demo is what a first look finds. */
.own-server {
  display: flex;
  align-items: center;
  gap: 18px;
  width: min(440px, 100%);
  margin-top: 40px;
  padding: 14px 22px;
  border: 1px solid var(--line);
  color: var(--muted-2);
  font-size: 13px;
  text-align: left;
  line-height: 1.45;
}
.try-demo + .own-server { margin-top: 12px; }
.own-server > div { flex: 1; display: flex; flex-direction: column; gap: 2px; }
.own-server h2 { margin: 0; color: var(--ink); font-size: 14px; font-weight: 600; }
.own-server ul { display: flex; flex-direction: column; gap: 2px; margin: 4px 0 0; padding: 0; list-style: none; }
.own-server li { display: flex; align-items: baseline; gap: 9px; }
.own-server li::before { content: ''; flex: none; width: 5px; height: 5px; background: var(--muted); transform: translateY(-2px); }
/* A phone: the list takes the width, the button goes under it. */
@media (max-width: 480px) {
  .own-server { flex-direction: column; align-items: flex-start; gap: 12px; }
}
.own-server button { flex: none; padding: 6px 14px; border: 1px solid var(--edge); background: transparent; }
.own-server button:hover { background: var(--hover); }
.demo-error .dot { flex: none; width: 10px; height: 10px; background: var(--red); }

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
.sealed { display: inline-flex; align-items: center; gap: 5px; }
.rename { padding: 2px 4px; margin: -2px -4px; border: none; background: none; text-align: left; }
.rename:hover:not(:disabled) { background: var(--hover); color: var(--ink); text-decoration: underline; }
.rename:disabled { color: inherit; cursor: default; }
.edited { display: flex; align-items: center; gap: 7px; }
.edited .tri { width: 10px; height: 10px; }
.hint { color: var(--muted); }
/* The table's hint names a mouse and keys: not on a touch screen (iPad among them). */
@media (hover: none), (pointer: coarse) { .mouse-hint { display: none; } }
.save { display: flex; align-items: center; gap: 7px; color: var(--muted-2); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.save .mark { flex: none; width: 9px; height: 9px; border-radius: 50%; background: #2f9e44; }
.save.new .mark, .save.saving .mark { background: none; border: 1.5px solid var(--muted); }
.save.error { color: var(--red); font-weight: 600; }
.save.error .mark { border-radius: 0; background: var(--red); }
.grid-note { display: flex; align-items: center; gap: 8px; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--blue); }
.server-note { display: flex; align-items: center; gap: 8px; color: var(--blue); }
.note-action { padding: 0; margin-left: 4px; border: none; background: none; color: var(--link); font: inherit; font-weight: 600; text-decoration: underline; }
.empty .lead .mono { font-size: 16px; }
.busy {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--bg) 55%, transparent);
  cursor: progress;
}
.busy span { padding: 10px 18px; border: 2px solid var(--edge); background: var(--surface); font-weight: 600; }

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
}
</style>
