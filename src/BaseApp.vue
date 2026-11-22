<script>
// The base that set the favicon and background last (owner) takes them away when it closes: a base opened from
// another one mounts before the other one's cleanup runs.
let owner = null
</script>

<script setup>
import { ref, shallowRef, computed, watch, watchEffect, onUnmounted, defineAsyncComponent } from 'vue'
import App from './App.vue'
import BaseHeader from './components/BaseHeader.vue'
import OpenDialog from './components/OpenDialog.vue'
import ServerPathDialog from './components/ServerPathDialog.vue'
import * as server from './server.js'
import { theme, toggleTheme } from './theme.js'
import FullscreenButton from './components/FullscreenButton.vue'
import DemoBadge from './components/DemoBadge.vue'
import DemoWelcome from './components/DemoWelcome.vue'
import StoppedDialog from './components/StoppedDialog.vue'
import { readBase, writeBase, renameTable, renameLinks, snapshot, merge, same, copy } from './base.js'
import { createHub } from './linkhub.js'
import { darkBackground, faviconFor } from './base-icons.js'
import { setFavicon, clearFavicon } from './favicon.js'
import { baseSqlPrompt } from './prompts.js'

const SqlDialog = defineAsyncComponent(() => import('./components/SqlDialog.vue'))
const PathPicker = defineAsyncComponent(() => import('./components/PathPicker.vue'))
const BaseDetails = defineAsyncComponent(() => import('./components/BaseDetails.vue'))

// Base mode: the base file baseKey (a *.base.yaml file on the server, see base.js) with every table it lists open
// at once, one App each, the one picked shown. Each table keeps its own view, undo history and unsaved edits, and
// saves to its own file as it always does. The base sets the page's background, the browser tab's favicon and title,
// and the URL: /app/f/<base>?table=<name>&view=table, gallery or text. create: a new base, written to the server first.
const props = defineProps({
  baseKey: { type: String, required: true },
  create: Boolean,
})
// open-base (key, { create }): another base; leave (url, { empty }): back to one file, at url (server.homePath with empty for
// nothing open and the Open file dialog up); welcome (text): the base file's welcome text ('' for none) once read, and
// again when it changes (for the demo's welcome popup, in Root).
const emit = defineEmits(['open-base', 'leave', 'welcome'])

// { name, icon, iconColor, background, reports, rest } once read (base.js readBase), without its tables.
const base = ref(null)
// [{ id, name, path }]: id stays with a table while its name or file changes, so its App stays open.
const tables = ref([])
let nextId = 1
const activeId = ref(null)
const loading = ref(true)
const error = ref('')
// Each table's view (Table, Gallery, Text) and save state, by id, as its App reports them.
const tabs = ref({})
const states = ref({})
const apps = new Map()
const setApp = (id, el) => (el ? apps.set(id, el) : apps.delete(id))

// The table and view the URL names, for the first table shown.
const query = new URLSearchParams(location.search)
const urlTable = query.get('table')
const urlView = ['table', 'gallery', 'text'].includes(query.get('view')) ? query.get('view') : ''
let firstId = null

// The base file's own save: { state: 'saved' | 'saving' | 'error', error }.
const saveState = ref({ state: 'saved', error: '' })
// The base file's reads and writes, one at a time.
let saving = Promise.resolve()
let reportsTimer
// The base file as this page last read or wrote it: its server entry ({ size, uploaded }) and its content (snapshot).
// A change made elsewhere since is merged with the one here against it (merge): on focus, and before each write.
let remote = null
let ancestor = null

async function load() {
  loading.value = true
  error.value = ''
  try {
    const file = props.create ? { entry: null, content: '' } : await server.fetchFile(props.baseKey)
    if (!file) throw new server.ServerError('not found on the server (404)', 404)
    remote = file.entry
    const text = file.content
    const { tables: list, ...rest } = await readBase(text, props.baseKey)
    ancestor = snapshot(rest, list)
    base.value = rest
    tables.value = list.map((t) => ({ id: nextId++, ...t }))
    firstId = activeId.value = (tables.value.find((t) => t.name === urlTable) ?? tables.value[0])?.id ?? null
    if (props.create) {
      await saveBase()
      server.addRecent(props.baseKey)
      details.value = true
    }
  } catch (e) {
    base.value = null
    const why = e instanceof server.ServerError ? e.message : `it can’t be read as a base (${String(e.message).split('\n')[0]})`
    error.value = `Couldn’t ${props.create ? 'create' : 'open'} ${props.baseKey} on ${server.host.value}: ${why}.`
  } finally {
    loading.value = false
  }
}
// Server path images of the file or base open before (its tables keep them while this base is open: App loadText).
server.forgetImages()
load()
watch(
  () => (loading.value ? null : (base.value?.welcome ?? '')),
  (text) => text !== null && emit('welcome', text),
  { immediate: true }
)

/** fn after the base file's last read or write is done. */
function queue(fn) {
  saving = saving.catch(() => {}).then(fn)
  return saving
}

/** The server's base file when it changed since this page last read or wrote it, as { entry, snap }; else null. */
async function serverBase() {
  const entry = (await server.listFiles()).find((f) => f.key === props.baseKey)
  // Opened without the list (the demo, server.fetchFile): this is the version opened.
  if (entry && remote?.later) {
    remote = entry
    return null
  }
  // Gone (deleted elsewhere): the next write puts it back.
  if (!entry || (remote && entry.size === remote.size && entry.uploaded === remote.uploaded)) return null
  const { tables: list, ...rest } = await readBase(await server.readFile(props.baseKey), props.baseKey)
  return { entry, snap: snapshot(rest, list) }
}

/**
 * Write the base file as it is now (or as next and nextTables), merged with a change made elsewhere meanwhile; one
 * write at a time, rejects when it fails. Resolves to what was written when that merge changed it, else null.
 */
function saveBase(next = base.value, nextTables = tables.value) {
  const mine = snapshot(next, nextTables)
  clearTimeout(reportsTimer)
  saveState.value = { state: 'saving', error: '' }
  return queue(async () => {
    try {
      const theirs = await serverBase()
      const out = theirs ? merge(ancestor, mine, theirs.snap) : mine
      remote = await server.writeFile(props.baseKey, await writeBase(out))
      ancestor = out
      saveState.value = { state: 'saved', error: '' }
      return theirs ? out : null
    } catch (e) {
      saveState.value = { state: 'error', error: e.message }
      throw e
    }
  })
}
/** Save the base as it is here now; a change from elsewhere the save merged in shows here too. */
const saveLive = () => {
  const mine = snapshot(base.value, tables.value)
  return saveBase().then((out) => out && show(merge(mine, snapshot(base.value, tables.value), out)))
}

/** Back on this page: a change made to the base file elsewhere shows here, merged with any here not saved yet. */
function syncBase() {
  if (!base.value || document.visibilityState !== 'visible') return
  queue(async () => {
    const theirs = await serverBase()
    if (!theirs) return
    const before = ancestor
    remote = theirs.entry
    ancestor = theirs.snap
    await show(merge(before, snapshot(base.value, tables.value), theirs.snap))
  }).catch(() => {}) // Offline or refused: the next save says so.
}

/**
 * Show snap (the base's content) here: a table keeps its App while its file stays the same; one that left the
 * base saves what's waiting first.
 */
async function show(snap) {
  if (same(snap, snapshot(base.value, tables.value))) return
  const old = new Map(tables.value.map((t) => [t.path, t.id]))
  const list = snap.tables.map((t) => ({ ...t, id: old.get(t.path) ?? nextId++ }))
  const kept = new Set(list.map((t) => t.id))
  for (const t of tables.value) if (!kept.has(t.id)) await apps.get(t.id)?.leave()
  // A copy: the snapshots stay as they were when the base here changes.
  const { tables: _, ...fields } = copy(snap)
  renameAttached(list)
  base.value = fields
  tables.value = list
  if (!kept.has(activeId.value)) activeId.value = list[0]?.id ?? null
  if (sqlReport.value?.index >= fields.reports.length) sqlReport.value = null
  rowStack.value = rowStack.value.filter((l) => kept.has(l.id))
  hub.relink()
}

// --- Tables ----------------------------------------------------------------
const active = computed(() => tables.value.find((t) => t.id === activeId.value) ?? null)

/** A table's file moved from here (Rename / Move…, or a copy it now saves to): the base follows it. */
function onMoved(id, to) {
  const t = tables.value.find((x) => x.id === id)
  if (!t || t.path === to) return
  t.path = to
  saveLive().catch(() => {})
}

/** Every table saves what's waiting (or asks), and the base file too: false when one should stay open. */
async function leaveAll() {
  for (const app of apps.values()) if (!(await app.leave())) return false
  await saving.catch(() => {})
  return true
}

// --- Links -------------------------------------------------------------------
// Link fields between the base's CSVY tables (linkhub.js): the base file's links name the pairs of columns, and
// the hub keeps both sides of each in step as tables change. Each CSVY table's App gets a context (contextOf) for its
// CsvTable: what it needs of the hub and the base. A table in a pair stays laid out while another one shows
// (offstage), so its grid is built and the hub can read and write it; the others stay hidden as before.
const hub = createHub({
  tables: () => tables.value,
  links: () => base.value?.links ?? [],
  open: (name, row, onTop) => openLinked(name, row, onTop),
})
// Tables a link is being made to (Field settings): laid out until it is made.
const wanted = ref(new Set())
const paired = computed(() => new Set((base.value?.links ?? []).flat().map((s) => s.table)))
const offstage = (t) => t.id !== activeId.value && (paired.value.has(t.name) || wanted.value.has(t.name))

/** Tables renamed in Edit details or elsewhere stay attached to the hub under their new names. */
function renameAttached(list) {
  for (const t of tables.value) {
    const next = list.find((x) => x.id === t.id)
    if (next && next.name !== t.name) hub.rename(t.name, next.name)
  }
}

/** The base's links with fn's change to them, saved. */
function setLinks(fn) {
  base.value.links = fn(base.value.links ?? [])
  hub.relink()
  saveLive().catch(() => {})
}
const sameSide = (a, b) => a.table === b.table && a.field === b.field

const contexts = new Map()
/** A table's link context (CsvTable's links prop). */
function contextOf(t) {
  if (contexts.has(t.id)) return contexts.get(t.id)
  const id = t.id
  const name = () => tables.value.find((x) => x.id === id)?.name ?? ''
  const pairOf = (field) => (base.value.links ?? []).find((p) => p.some((s) => sameSide(s, { table: name(), field })))
  let waiting = false
  const c = {
    get name() {
      return name()
    },
    attach: (api) => hub.attach(name(), api),
    detach: (api) => hub.detach(name(), api),
    linksOf: () => hub.linksOf(name()),
    /** The table's cells changed: the other sides follow, once for a burst (a paste writes cell by cell). */
    changed() {
      hub.forget(name())
      if (waiting) return
      waiting = true
      queueMicrotask(() => {
        waiting = false
        hub.changed(name())
      })
    },
    ready: (other) => hub.ready(other),
    exists: (other, value) => hub.exists(other, value),
    ids: (other) => hub.ids(other),
    ensure: (other, values) => hub.ensure(other, values),
    unmake: (created) => hub.unmake(created),
    remake: (created) => hub.remake(created),
    compute: (def, text) => hub.compute(name(), def, text),
    formatOf: (def) => hub.formatOf(name(), def),
    open: (other, value, onTop) => hub.open(other, value, onTop),
    /** The base's other tables, which a link here can name: CSVY ones (a listed .csv isn't opened as a table). */
    tables: () => tables.value.filter((x) => x.id !== id && server.isCsvy(x.path)).map((x) => x.name),
    /** A table's column names, once its grid is built (prepare). */
    columnsOf: (other) => hub.api(other)?.names() ?? [],
    /** Lay out the table other so its grid builds; resolves to whether it did. */
    async prepare(other) {
      if (hub.ready(other)) return true
      wanted.value = new Set([...wanted.value, other])
      for (let i = 0; i < 100 && !hub.ready(other); i++) await new Promise((r) => setTimeout(r, 50))
      return hub.ready(other)
    },
    /** A column here renamed: lookups elsewhere that read it follow, and the base's link names it anew if it is one. */
    renamed(from, to) {
      const me = name()
      // Lookups and rollups in the other tables, through their links to this one.
      for (const [a, b] of base.value.links ?? [])
        for (const [mine, theirs] of [[a, b], [b, a]])
          if (theirs.table === me) hub.api(mine.table)?.renameLookups(mine.field, from, to)
      if (!(base.value.links ?? []).some((p) => p.some((s) => sameSide(s, { table: me, field: from })))) return
      setLinks((links) => links.map((p) => p.map((s) => (sameSide(s, { table: me, field: from }) ? { ...s, field: to } : s))))
    },
    /** The column field here stops being a link: its pair leaves the base, which is returned (for repair). */
    unpair(field) {
      const pair = pairOf(field)
      if (pair) setLinks((links) => links.filter((p) => p !== pair))
      return pair ? copy(pair) : null
    },
    /** A pair put back (an undo). */
    repair(pair) {
      if (!pair || (base.value.links ?? []).some((p) => p.some((s) => pair.some((x) => sameSide(s, x))))) return
      setLinks((links) => [...links, copy(pair)])
    },
    /** The column field here becomes a link to other's column otherField: the new pair. */
    pair(field, other, otherField) {
      const pair = [{ table: name(), field }, { table: other, field: otherField }]
      setLinks((links) => [...links.filter((p) => !p.some((s) => pair.some((x) => sameSide(s, x)))), pair])
      wanted.value.delete(other)
      return copy(pair)
    },
    addColumn: (other, column) => hub.api(other)?.addColumn(column),
    dropColumn: (other, column) => hub.api(other)?.dropColumn(column) ?? null,
    putColumn: (other, out) => hub.api(other)?.putColumn(out),
  }
  contexts.set(id, c)
  return c
}

// --- Stacked popups -------------------------------------------------------------
// A linked row opened from a popup goes on top of it (Diamant's rowStack): [{ key, id: its table's id, row }]. A
// table's App shows its own popup (a row opened from its grid or Gallery) under them, and the layers in its table.
// Shallow: the rows are Tabulator's own, compared by identity.
const rowStack = shallowRef([])
let nextLayer = 1
function openLinked(name, row, onTop) {
  const t = tables.value.find((x) => x.name === name)
  if (!t) return
  const top = rowStack.value.at(-1)
  if (onTop) {
    // A link to the row already on top does nothing.
    if (top ? top.row === row : apps.get(activeId.value)?.topRow() === row) return
    rowStack.value = [...rowStack.value, { key: nextLayer++, id: t.id, row }]
  } else {
    // From a table cell: a fresh stack.
    rowStack.value = [{ key: nextLayer++, id: t.id, row }]
  }
}
/** Close a layer: Esc or its ×, only the top one; a row deleted in it, or gone. */
const closeLayer = (key) => (rowStack.value = rowStack.value.filter((l) => l.key !== key))
const goLayer = (key, row) => (rowStack.value = rowStack.value.map((l) => (l.key === key ? { ...l, row } : l)))
// A table's layers, each with how many are on it.
const layersOf = (id) =>
  rowStack.value.map((l, i) => ({ ...l, depth: rowStack.value.length - 1 - i, stacked: i > 0 || !!apps.get(activeId.value)?.topRow() })).filter((l) => l.id === id)

// --- Edit details ------------------------------------------------------------
const details = ref(false)
/**
 * Edit details' Save: next is { name, icon, iconColor, background, tables: [{ id, name, path }] }. A table whose
 * file changed is a new one (its App opens it); one taken out saves what's waiting first. The base file is written,
 * then shown; a failure throws for the dialog to say. A table that kept its file under a new name takes the base's reports
 * with it: their queries name it by its new name.
 */
async function applyDetails(next) {
  const old = new Map(tables.value.map((t) => [t.id, t]))
  const list = next.tables.map((t) => (old.get(t.id)?.path === t.path ? { ...t } : { name: t.name, path: t.path, id: nextId++ }))
  const kept = new Set(list.map((t) => t.id))
  for (const t of tables.value)
    if (!kept.has(t.id) && apps.has(t.id) && !(await apps.get(t.id).leave())) throw new Error(`${t.path} has changes that aren’t saved`)
  const { tables: _, ...fields } = next
  let reports = base.value.reports
  let links = base.value.links
  for (const t of list) {
    const was = old.get(t.id)?.name
    if (!was || was === t.name) continue
    reports = reports.map((r) => ({ ...r, query: renameTable(r.query, was, t.name) }))
    links = renameLinks(links, was, t.name)
  }
  // Links to a table taken out of the base go with it.
  const names = new Set(list.map((t) => t.name))
  links = links.filter((pair) => pair.every((s) => names.has(s.table)))
  const nextBase = { ...base.value, ...fields, reports, links }
  const merged = await saveBase(nextBase, list)
  if (merged) return show(merged)
  renameAttached(list)
  base.value = nextBase
  tables.value = list
  if (!kept.has(activeId.value)) activeId.value = list[0]?.id ?? null
  rowStack.value = rowStack.value.filter((l) => kept.has(l.id))
  hub.relink()
}

// --- SQL reports -------------------------------------------------------------
// The report open in the SQL popup: { index } in the base's reports, null for a new one not saved yet.
const sqlReport = ref(null)
function saveReport(report) {
  const r = sqlReport.value
  if (!r) return
  const reports = base.value.reports
  if (r.index === null) {
    reports.push(report)
    r.index = reports.length - 1
  } else reports[r.index] = report
  saveReportsSoon()
}
function saveReportsSoon() {
  saveState.value = { state: 'saving', error: '' }
  clearTimeout(reportsTimer)
  reportsTimer = setTimeout(() => saveLive().catch(() => {}), 800)
}
function deleteReport(i) {
  base.value.reports.splice(i, 1)
  saveReportsSoon()
}
function moveReport(from, to) {
  const [r] = base.value.reports.splice(from, 1)
  base.value.reports.splice(to, 0, r)
  saveReportsSoon()
}
// A report's tables, each as its App has it now; the prompt's columns the same way.
const sqlTables = () => tables.value.map((t) => ({ name: t.name, source: () => apps.get(t.id).sqlSource() }))
const promptTables = () => tables.value.map((t) => ({ name: t.name, columns: apps.get(t.id)?.sqlColumns() ?? [] }))
const noData = () => ({ columns: [], rows: [], types: [] })

// --- Open, close, disconnect ---------------------------------------------------
const openDialog = ref(false)
// In the demo, its picker of bases (DemoWelcome with picker, as App's with no base open) in place of the Open file
// dialog: the demo is for its bases. Closed without a pick, the base stays open (App's leaves the demo).
const demoPicker = ref(false)
function showOpen() {
  if (server.demo.value) demoPicker.value = true
  else openDialog.value = true
}
const newBaseDialog = ref(false)
async function openServerFile(key) {
  if (await leaveAll()) emit('leave', server.pagePath(key))
}
async function openOtherBase(key, create = false) {
  if (key === props.baseKey && !create) return
  if (await leaveAll()) emit('open-base', key, { create })
}
async function closeBase() {
  if (await leaveAll()) emit('leave', server.homePath, { empty: true })
}
// Stop the local server, for a local folder (App's disconnectServer): a tab npx csvmax serves stays, stopped.
async function disconnect() {
  if (!(await leaveAll())) return
  if (server.connection.value?.local) {
    try {
      await server.stopLocal()
    } catch (e) {
      return alert(e.message)
    }
    if (server.connection.value?.local?.self) return
  }
  server.disconnect()
  emit('leave', server.homePath)
}

// Local mode's server gone (StoppedDialog): the tables and the base file with edits it didn't get, each downloadable
// as it would have been saved; Disconnect leaves without asking or saving (a paused server would hang the save).
const unsavedFiles = computed(() => [
  ...(['saving', 'error'].includes(saveState.value.state) ? [props.baseKey] : []),
  ...tables.value.filter((t) => ['saving', 'error'].includes(states.value[t.id])).map((t) => t.path),
])
async function downloadUnsaved(key) {
  if (key !== props.baseKey) return tables.value.filter((t) => t.path === key).forEach((t) => apps.get(t.id)?.downloadUnsaved())
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([await writeBase(base.value)], { type: 'text/yaml' }))
  a.download = key.split('/').at(-1)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function disconnectStopped() {
  server.disconnect()
  emit('leave', server.homePath)
}

// The header's events, the same in every table's App and in the page without one.
const headerOn = {
  pick: (id) => (activeId.value = id),
  edit: () => (details.value = true),
  'open-report': (index) => (sqlReport.value = { index }),
  'new-report': () => (sqlReport.value = { index: null }),
  'delete-report': deleteReport,
  'move-report': moveReport,
  'open-another': showOpen,
  close: closeBase,
}

// --- The page: URL, title, favicon, background ----------------------------------
watchEffect(() => {
  if (!base.value) return
  const t = active.value
  const q = new URLSearchParams()
  if (t) q.set('table', t.name)
  // view=table too: without a view, a reload opens the table on its saved tab, which a read-only key never changes.
  // A table's App starts on Table and says when its tab changes.
  if (t) q.set('view', tabs.value[t.id] ?? 'table')
  const s = q.toString()
  const url = server.withLink(`${server.pagePath(props.baseKey)}${s ? `?${s}` : ''}`)
  if (url !== location.pathname + location.search) history.replaceState(history.state, '', url)
})
watchEffect(() => {
  document.title = base.value ? `${base.value.name}${active.value ? ` · ${active.value.name}` : ''}` : 'csvmax'
})

// The favicon: the base's icon on its color, in place of the app's own icons, which come back when it closes.
const me = {}
watchEffect(() => {
  const href = base.value && faviconFor(base.value.icon, base.value.iconColor)
  if (!href) return
  owner = me
  setFavicon(me, href)
})

// The background: the base's in the light theme, a dark one worked out from it in the dark theme; hovers follow it.
const rootStyle = document.documentElement.style
watchEffect(() => {
  const bg = base.value?.background
  if (base.value) owner = me
  if (!bg) {
    if (owner !== me) return
    rootStyle.removeProperty('--bg')
    rootStyle.removeProperty('--hover')
    return
  }
  const dark = theme.value === 'dark'
  const v = dark ? darkBackground(bg) : bg
  rootStyle.setProperty('--bg', v)
  rootStyle.setProperty('--hover', `color-mix(in srgb, ${v} ${dark ? 91 : 94}%, ${dark ? '#ffffff' : '#000000'})`)
})

const onBeforeUnload = (e) => saveState.value.state !== 'saved' && e.preventDefault()
addEventListener('beforeunload', onBeforeUnload)
addEventListener('focus', syncBase)
document.addEventListener('visibilitychange', syncBase)
onUnmounted(() => {
  clearTimeout(reportsTimer)
  removeEventListener('beforeunload', onBeforeUnload)
  removeEventListener('focus', syncBase)
  document.removeEventListener('visibilitychange', syncBase)
  if (owner !== me) return
  owner = null
  clearFavicon(me)
  rootStyle.removeProperty('--bg')
  rootStyle.removeProperty('--hover')
})
// A table's tab may name a table that is gone after Edit details.
watch(tables, (list) => {
  const ids = new Set(list.map((t) => t.id))
  for (const id of Object.keys(states.value)) if (!ids.has(Number(id))) delete states.value[id]
})
</script>

<template>
  <div class="base-app">
    <template v-if="base && tables.length">
      <App
        v-for="t in tables"
        v-show="t.id === activeId || offstage(t)"
        :key="t.id"
        :ref="(el) => setApp(t.id, el)"
        :table-key="t.path"
        :table-tab="t.id === firstId ? urlView : ''"
        :table-name="t.name"
        :base-tables="tables"
        :active="t.id === activeId"
        :class="{ offstage: offstage(t) }"
        :offstage="offstage(t)"
        :links="contextOf(t)"
        :layers="layersOf(t.id)"
        :stack-depth="rowStack.length"
        @tab="(view) => (tabs[t.id] = view)"
        @state="(s) => (states[t.id] = s)"
        @moved="(from, to) => onMoved(t.id, to)"
        @edit-base="details = true"
        @open-dialog="showOpen"
        @disconnect="disconnect"
        @close-layer="closeLayer"
        @go-layer="goLayer"
        @own-row="rowStack = []"
      >
        <template #header>
          <BaseHeader
            :base="base"
            :base-key="baseKey"
            :tables="tables"
            :active-id="activeId"
            :states="states"
            :columns="promptTables"
            v-on="headerOn"
          />
        </template>
      </App>
    </template>

    <!-- No table to show: the base is opening, couldn't be read, or lists none yet. -->
    <div v-else class="shell">
      <header>
        <BaseHeader v-if="base" :base="base" :base-key="baseKey" :columns="promptTables" v-on="headerOn" />
        <div class="spacer" />
        <DemoBadge />
        <FullscreenButton />
        <button class="theme" :title="`${theme === 'dark' ? 'Dark' : 'Light'} theme — click for ${theme === 'dark' ? 'light' : 'dark'}`" @click="toggleTheme">
          <span class="bullet" />{{ theme === 'dark' ? 'Dark' : 'Light' }}
        </button>
      </header>
      <div class="body">
        <div class="empty">
          <p v-if="loading" class="lead">Opening <span class="mono">{{ baseKey }}</span>…</p>
          <template v-else-if="error">
            <p class="lead">Couldn’t open the base.</p>
            <p class="error"><span class="dot" />{{ error }}</p>
            <div class="actions">
              <button class="primary" @click="load">Try again</button>
              <button @click="showOpen">{{ server.demo.value ? 'Open another base…' : 'Open another base or file…' }}</button>
              <button @click="emit('leave', server.homePath, { empty: true })">Close</button>
            </div>
          </template>
          <template v-else>
            <p class="lead">{{ base.name }} has no tables yet.</p>
            <p>A table is a CSVY file on your server. Add some in Edit details.</p>
            <div class="actions">
              <button class="primary" @click="details = true">Edit details…</button>
              <button @click="showOpen">Open another base…</button>
            </div>
          </template>
        </div>
      </div>
    </div>

    <StoppedDialog
      v-if="server.stopped.value && server.connection.value?.local"
      :root="server.connection.value.local.root"
      :self="!!server.connection.value.local.self"
      :here="server.stoppedHere.value"
      :files="unsavedFiles"
      @download="downloadUnsaved"
      @disconnect="disconnectStopped"
    />
    <BaseDetails
      v-if="details && base"
      :base="base"
      :tables="tables"
      :base-key="baseKey"
      :action="applyDetails"
      @close="details = false"
    />
    <SqlDialog
      v-if="sqlReport && base"
      :source="noData"
      :tables="sqlTables"
      :report="sqlReport.index === null ? null : base.reports[sqlReport.index]"
      :columns="promptTables"
      :prompt="baseSqlPrompt"
      :server-save="saveState"
      @save="saveReport"
      @close="sqlReport = null"
    />
    <OpenDialog
      v-if="openDialog"
      in-base
      :open-key="baseKey"
      @open-server="openServerFile"
      @open-base="openOtherBase"
      @new-base="newBaseDialog = true"
      @close="openDialog = false"
    />
    <DemoWelcome v-if="demoPicker" picker @open-base="openOtherBase" @close="demoPicker = false" />
    <ServerPathDialog v-if="newBaseDialog" mode="base" :action="(key) => openOtherBase(key, true)" @close="newBaseDialog = false" />
    <PathPicker
      v-if="server.pathRequest.value"
      :value="server.pathRequest.value.value"
      :pick="server.pathRequest.value.pick"
      :multi="server.pathRequest.value.multi"
      :make-public="server.pathRequest.value.makePublic"
      :folder="server.pathRequest.value.folder"
      :upload-folder="server.pathRequest.value.uploadFolder"
      :upload-first="server.pathRequest.value.uploadFirst"
      @done="server.pathRequest.value.resolve"
    />
  </div>
</template>

<style scoped>
.base-app { position: relative; height: 100%; }
/* A linked table while another shows: laid out (its grid builds and keeps up), never seen or reached. */
.base-app > .offstage { position: absolute; inset: 0; z-index: -1; visibility: hidden; pointer-events: none; }
.shell { display: flex; flex-direction: column; height: 100%; background: var(--bg); }
header {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  min-height: 56px;
  padding: 16px 20px 0;
  border-bottom: 2px solid var(--edge);
}
.spacer { flex: 1; }
.theme {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  padding: 5px 10px;
  border: 1px solid var(--edge);
  background: transparent;
  font-size: 13px;
}
.theme:hover { background: var(--hover); }
.bullet { width: 10px; height: 10px; border-radius: 50%; background: var(--ink); }
.body { position: relative; flex: 1; background: var(--surface); }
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
.lead { margin-bottom: 4px; color: var(--ink); font-size: 18px; font-weight: 600; }
.lead .mono { font-size: 16px; }
.error { display: flex; align-items: center; gap: 8px; color: var(--red); }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.actions { display: flex; gap: 8px; margin-top: 18px; }
.actions button { padding: 7px 16px; border: 1px solid var(--edge); background: transparent; }
.actions button:hover { background: var(--hover); }
.actions button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions button.primary:hover { background: var(--red); border-color: var(--red); color: #fff; }
</style>
