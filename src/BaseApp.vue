<script>
// The base that set the favicon and background last (owner) takes them away when it closes: a base opened from
// another one mounts before the other one's cleanup runs.
let owner = null
</script>

<script setup>
import { ref, shallowRef, computed, watch, watchEffect, nextTick, onMounted, onUnmounted, defineAsyncComponent, provide } from 'vue'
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
import { readBase, writeBase, renameTable, renameLinks, renameAppViews, appViews, appEntry, snapshot, merge, same, copy, normalBase, baseObject, nameFromKey } from './base.js'
import { isSealed, headerInfo, kdfOf, deriveKey, unseal, seal, newSalt, remember, keyFor, known, forget, newTableId, headerProblem, WrongPassphrase } from './sealed.js'
import { writeCsvy } from './csvy.js'
import PassphraseDialog from './components/PassphraseDialog.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import { Icon } from './icons.js'
import { createHub } from './linkhub.js'
import { darkBackground, faviconFor } from './base-icons.js'
import { setFavicon, clearFavicon } from './favicon.js'
import { baseSqlPrompt } from './prompts.js'
import BaseIcon from './components/BaseIcon.vue'
import ServerConnect from './components/ServerConnect.vue'
import WindowControls from './components/WindowControls.vue'
import WindowEdges from './components/WindowEdges.vue'
import { createDesk, escCloses, followIndex } from './windows.js'
import AppFrame from './components/AppFrame.vue'
import DeskScope from './components/DeskScope.vue'
import AppButtons from './components/AppButtons.vue'
import { createBridge } from './appbridge.js'
import { themeNow } from './apps.js'
import { listDrag } from './drag.js'

const SqlDialog = defineAsyncComponent(() => import('./components/SqlDialog.vue'))
const PathPicker = defineAsyncComponent(() => import('./components/PathPicker.vue'))
// Server files (FileManager), opened from the connection box or Open file: fetched with its window.
const FileManager = defineAsyncComponent(() => import('./components/FileManager.vue'))
const BaseDetails = defineAsyncComponent(() => import('./components/BaseDetails.vue'))

// Base mode: the base file baseKey (a *.base.yaml file on the server, see base.js) with every table it lists open
// at once, one App each, the one picked shown (on a desktop, layout: desktop, each one opened in a window). Each table
// keeps its own view, undo history and unsaved edits, and saves to its own file as it always does. The base sets the
// page's background, the browser tab's favicon and title, and the URL: /app/f/<base>?table=<name>&view=table, gallery
// or text. create: a new base, written to the server first.
const props = defineProps({
  baseKey: { type: String, required: true },
  create: Boolean,
  // An encrypted base made from a plain one (Encrypt this base…): the plain base's files, offered for deletion once open.
  replaces: { type: Array, default: () => [] },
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

// --- Desktop mode ---------------------------------------------------------------
// The base file's layout: desktop shows the base as a desktop on its background, an icon per table, each table opened
// in a window (windows.js) with its App in it: the same App as in a tab, so closing a window only hides it. A row
// opened, and the base's SQL report, are windows too. A small screen shows tabs whatever the file says (small), and
// the desktop again once wide enough, its windows as they were. Nothing of the windows is saved: the desktop starts
// empty each time the base opens.
const desk = createDesk()
provide('desk', desk)
const SMALL = '(max-width: 799px), (max-height: 479px), (pointer: coarse) and (max-width: 1023px)'
const smallQuery = matchMedia(SMALL)
const small = ref(smallQuery.matches)
const onSmall = () => (small.value = smallQuery.matches)
smallQuery.addEventListener('change', onSmall)
const desktop = computed(() => base.value?.layout === 'desktop' && !small.value)
const winKey = (t) => `t${t.id}`
/** Whether the table's App shows: its window open (not minimized) on a desktop, its tab picked otherwise. */
const shown = (t) => (desktop.value ? desk.visible(winKey(t)) : t.id === activeId.value && !activeApp.value)
const sections = new Map()
const setSection = (id, el) => (el ? sections.set(id, el) : sections.delete(id))
const icons = new Map()
const setIcon = (id, el) => (el ? icons.set(id, el) : icons.delete(id))

/** An icon clicked: its table's window, opened, restored or brought to the front, with the focus in it. */
function openTable(t) {
  // Most of the desktop past the icons, when that is bigger than 980 × 600.
  desk.open(winKey(t), { w: 980, h: 600, fill: 0.82 })
  desk.restore(winKey(t))
  activeId.value = t.id
  nextTick(() => {
    const el = sections.get(t.id)
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  })
}
function raiseTable(t) {
  desk.raise(winKey(t))
  activeId.value = t.id
}
/** The focus out of el first: an editor in it settles (saves, as on leaving a tab) before it hides. */
function settle(el) {
  if (el?.contains(document.activeElement)) document.activeElement.blur()
}
/** A table's window closed (its ×, or Esc): its App stays, hidden; the focus goes back to its icon. */
function closeTable(t) {
  settle(sections.get(t.id))
  desk.close(winKey(t))
  const front = tables.value.filter((x) => desk.visible(winKey(x))).sort((a, b) => desk.wins[winKey(b)].z - desk.wins[winKey(a)].z)[0]
  if (front) activeId.value = front.id
  nextTick(() => icons.get(t.id)?.focus({ preventScroll: true }))
}
function onTableKey(e, t) {
  if (!escCloses(e)) return
  e.preventDefault()
  closeTable(t)
}
function onBarDown(e, t) {
  if (!e.target.closest('button')) desk.grab(e, winKey(t))
}
/** A double click on a table's title bar maximizes its window, or restores it. */
function onBarDouble(e, t) {
  if (!e.target.closest('button')) desk.toggleMax(winKey(t))
}
// Each table window's bar, for when it is minimized.
watchEffect(() => {
  for (const t of tables.value) desk.label(winKey(t), t.name, 'table-2')
})
// The dock: the minimized windows' bars at the desktop's bottom right; a maximized window leaves its height free.
const dock = ref(null)
const dockHeight = ref(0)
const dockObserver = new ResizeObserver(([entry]) => (dockHeight.value = entry ? entry.target.offsetHeight : 0))
watch(dock, (el, was) => {
  if (was) dockObserver.unobserve(was)
  if (el) dockObserver.observe(el)
  else dockHeight.value = 0
})
/** Every window closed: tables', rows' and reports'; file windows once they saved (closeFileWindows). */
function closeAll() {
  settle(desk.el.value)
  for (const key of Object.keys(desk.wins)) if (!files.value.some((f) => fileKey(f) === key)) desk.close(key)
  closeFileWindows()
  rowStack.value = []
  sqlReport.value = null
  for (const app of apps.values()) app.closeReport()
  openedApps.value = new Set(activeApp.value ? [activeApp.value] : [])
  for (const b of buttonApps.value) closeButtonApp(b)
}

// Show as Desktop / Show as Tabs (the base's menu): saved in the base file, for everyone who opens it. Back to tabs
// with windows open asks first (switchBack).
const switchBack = ref(false)
function setLayout(next) {
  if (next === 'tabs' && desk.count()) return void (switchBack.value = true)
  applyLayout(next)
}
function applyLayout(next) {
  if (next === 'tabs') closeAll()
  else activeApp.value = ''
  base.value.layout = next
  if (sealedBase) onVaultWrite()
  else saveLive().catch(() => {})
}
async function onSwitchBack(id) {
  switchBack.value = false
  if (id === 'switch' && (!notepads.value || (await notepads.value.leave())) && (await closeFileWindows())) applyLayout('tabs')
}
// Switched to tabs elsewhere (the base file merged in): the windows close here too.
watch(
  () => base.value?.layout,
  (layout, was) => layout === 'tabs' && was === 'desktop' && closeAll()
)
// The desktop resized (the page, or its tables' tabs coming back): every window stays inside it.
let deskObserver = null
watch(
  () => desk.el.value,
  (el) => {
    deskObserver?.disconnect()
    if (!el) return
    // Not while it shows tabs (a small screen): the windows come back as they were.
    deskObserver = new ResizeObserver(() => desktop.value && desk.fitAll())
    deskObserver.observe(el)
  }
)

// The table and view the URL names, for the first table shown.
const query = new URLSearchParams(location.search)
const urlTable = query.get('table')
// Table, Gallery, Text, or an app that is a view of the table (by its name: App checks it is one).
const urlView = query.get('view') ?? ''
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
    if (sealedBase) return void (await openSealed())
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
    if (sealedBase && !(e instanceof server.ServerError)) error.value = `Couldn’t open ${props.baseKey}: ${e.message}.`
  } finally {
    loading.value = false
  }
}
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
  if (sealedBase) return Promise.resolve(onVaultWrite())
  const mine = snapshot(base.value, tables.value)
  return saveBase().then((out) => out && show(merge(mine, snapshot(base.value, tables.value), out)))
}

/** Back on this page: a change made to the base file elsewhere shows here, merged with any here not saved yet. */
function syncBase() {
  if (sealedBase) return syncSealed()
  if (!base.value || document.visibilityState !== 'visible') return
  queue(async () => {
    const theirs = await serverBase()
    if (!theirs) return
    const before = ancestor
    remote = theirs.entry
    ancestor = theirs.snap
    await show(merge(before, snapshot(base.value, tables.value), theirs.snap))
  })
    .then(refreshApps)
    .catch(() => {}) // Offline or refused: the next save says so.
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
  rowStack.value = rowStack.value.filter((l) => kept.has(l.id) || isFile(l.id))
  hub.relink()
}

// --- Encrypted bases --------------------------------------------------------------
// A *.base.enc file (sealed.js) holds the base and all its tables, encrypted with a passphrase. Its tables live in this
// tab's memory (server.js vaultPut) under keys that name no server file (<base key>#<table id>.csvy): each table's
// App reads and saves there as it would to the server, and every save there rewrites the whole encrypted file shortly
// after (sealSave): about 2 s after the last edit, and at least every 10 s while edits go on. Before each write the
// server's file is checked as the plain base file is (size and time); one saved elsewhere meanwhile is decrypted with
// this tab's key and merged table by table: a table changed on one side only takes that side, one changed on both
// asks which stays (or both, mine as a copy). Nothing readable leaves the tab: not the passphrase, not the tables.
const sealedBase = isSealed(props.baseKey)
// { key: CryptoKey, salt } of the open file, once unlocked; its content as last read or written (ancestor, for merging)
// is { base: baseObject without tables, tables: [{ id, name, csvy }] }.
let sealing = null
// The passphrase asked for: { mode: 'open' | 'new', info, file } while the dialog is up; asking false after Cancel.
const unlock = ref(null)
const SEAL_WAIT = 2000
const SEAL_MAX = 10000
let sealTimer
let dirtySince = 0
const vaultKey = (id) => `${props.baseKey}#${id}.csvy`
const sidOf = (path) => path.slice(props.baseKey.length + 1, -'.csvy'.length)
const sameStamp = (a, b) => a.size === b.size && a.uploaded === b.uploaded

/** The base and its tables as they are here (each table as its App last saved it to the vault). */
async function contentNow(b = base.value, list = tables.value) {
  const { tables: _, apps: _a, ...obj } = baseObject({ ...b, tables: [], apps: [] })
  return copy({
    base: obj,
    tables: await Promise.all(list.map(async (t) => ({ id: sidOf(t.path), name: t.name, csvy: await server.readFile(t.path) }))),
    apps: await Promise.all((b.apps ?? []).map(async (a) => ({ id: aidOf(a.path), ...appFields(a), html: await server.readFile(a.path) }))),
  })
}
// An encrypted base's apps are in the vault too, as <base key>#<id>.app.html; the content has each as { id, name, icon?, viewOf? or onDemand?, edits?, html }.
const appVaultKey = (id) => `${props.baseKey}#${id}.app.html`
const aidOf = (path) => path.slice(props.baseKey.length + 1, -'.app.html'.length)
const appFields = (a) => ({ name: a.name, ...(a.icon ? { icon: a.icon } : {}), ...(a.onDemand ? { onDemand: true } : a.viewOf?.length ? { viewOf: [...a.viewOf] } : {}), ...(a.edits ? { edits: true } : {}) })
/** A decrypted file's content as contentNow gives it: names and fields made valid as readBase does, ids too. */
function normalContent(c) {
  const ids = new Set()
  const list = (Array.isArray(c.tables) ? c.tables : [])
    .filter((t) => t && typeof t.csvy === 'string')
    .map((t) => {
      const id = typeof t.id === 'string' && /^[\w-]{1,40}$/.test(t.id) && !ids.has(t.id) ? t.id : newTableId()
      ids.add(id)
      return { id, name: typeof t.name === 'string' ? t.name : '', csvy: t.csvy }
    })
  const appList = (Array.isArray(c.apps) ? c.apps : [])
    .filter((a) => a && typeof a.html === 'string')
    .map((a) => {
      const id = typeof a.id === 'string' && /^[\w-]{1,40}$/.test(a.id) && !ids.has(a.id) ? a.id : newTableId()
      ids.add(id)
      return { id, name: typeof a.name === 'string' ? a.name : '', icon: a.icon, viewOf: a.viewOf, onDemand: a.onDemand, edits: a.edits, html: a.html }
    })
  const raw = {
    ...(c.base && typeof c.base === 'object' ? c.base : {}),
    tables: list.map((t) => ({ name: t.name || 'Table', path: vaultKey(t.id) })),
    apps: appList.map((a) => ({ name: a.name.trim() || 'App', path: appVaultKey(a.id), icon: a.icon, viewOf: a.viewOf, onDemand: a.onDemand, edits: a.edits })),
  }
  const { tables: named, apps: namedApps, ...fields } = normalBase(raw, props.baseKey)
  const { tables: _, apps: _a, ...obj } = baseObject({ ...fields, tables: [], apps: [] })
  return copy({
    base: obj,
    tables: named.map((t) => ({ id: sidOf(t.path), name: t.name, csvy: list.find((x) => x.id === sidOf(t.path)).csvy })),
    apps: namedApps.map((a) => ({ id: aidOf(a.path), ...appFields(a), html: appList.find((x) => x.id === aidOf(a.path)).html })),
  })
}
/** content's base and tables shown here: each table put in the vault (or its text replaced), its App kept by id. */
async function showContent(content) {
  const changed = []
  for (const t of content.tables) {
    const path = vaultKey(t.id)
    if (server.inVault(path) && (await server.readFile(path)) === t.csvy) continue
    if (server.inVault(path)) changed.push(path)
    server.vaultPut(path, t.csvy, onVaultWrite)
  }
  for (const a of content.apps ?? []) {
    const path = appVaultKey(a.id)
    if (server.inVault(path) && (await server.readFile(path)) === a.html) continue
    server.vaultPut(path, a.html, onVaultWrite)
    // An app open here whose HTML came from the other side shows it.
    if (appHtml.value[path]) appHtml.value = { ...appHtml.value, [path]: { html: a.html, error: '' } }
  }
  const raw = {
    ...content.base,
    tables: content.tables.map((t) => ({ name: t.name, path: vaultKey(t.id) })),
    apps: (content.apps ?? []).map((a) => ({ ...appFields(a), path: appVaultKey(a.id) })),
  }
  const { tables: list, ...fields } = normalBase(raw, props.baseKey)
  if (!base.value) {
    base.value = fields
    tables.value = list.map((t) => ({ id: nextId++, ...t }))
    firstId = activeId.value = (tables.value.find((t) => sidOf(t.path) === urlTable) ?? tables.value[0])?.id ?? null
    return
  }
  await show(snapshot(fields, list))
  dropVaults()
  // A table whose text came from the other side loads it.
  for (const t of tables.value) if (changed.includes(t.path)) await apps.get(t.id)?.check()
}
/** The vault's tables that left the base go from memory. */
function dropVaults() {
  const kept = vaulted()
  for (const p of vaultPaths) if (!kept.has(p)) server.vaultDrop(p)
  vaultPaths = kept
}
let vaultPaths = new Set()
/** The vault's keys of the base's tables and apps. */
const vaulted = () => new Set([...tables.value.map((t) => t.path), ...(base.value?.apps ?? []).map((a) => a.path)])

/** A new table in the vault, empty (a Name column) or a copy of the server's CSVY file from; its key. */
async function newVaultTable(from) {
  const text = from ? await server.readFile(from) : await writeCsvy({ version: 1, header: true }, 'Name\n')
  const path = vaultKey(newTableId())
  server.vaultPut(path, text, onVaultWrite)
  return path
}

/** Open the file: its readable header, then the passphrase (one this tab already has for it, else asked). */
async function openSealed() {
  if (props.create) {
    unlock.value = { mode: 'new', info: { name: nameFromKey(props.baseKey) } }
    return
  }
  const file = await server.fetchFile(props.baseKey)
  if (!file) throw new server.ServerError('not found on the server (404)', 404)
  const info = headerInfo(file.content)
  const { salt, iterations } = kdfOf(file.content)
  if (known(props.baseKey)) {
    const key = await keyFor(props.baseKey, salt, iterations)
    try {
      return await opened(await unseal(file.content, key), file.entry, key, salt)
    } catch (e) {
      if (!(e instanceof WrongPassphrase)) throw e
      forget(props.baseKey)
    }
  }
  unlock.value = { mode: 'open', info, file }
}
/** The passphrase dialog's action: open the file with it, or create the base (a new one) encrypted with it. */
async function withPassphrase(pass) {
  const u = unlock.value
  if (u.mode === 'new') {
    const salt = newSalt()
    const key = await deriveKey(pass, salt)
    sealing = { key, salt }
    base.value = null
    await showContent(normalContent({ base: {}, tables: [] }))
    remote = null
    ancestor = null
    await sealSave()
    remember(props.baseKey, pass, salt, key)
    unlock.value = null
    refsNote.value = true
    details.value = true
    return
  }
  const { salt, iterations } = kdfOf(u.file.content)
  const key = await deriveKey(pass, salt, iterations)
  let content
  try {
    content = await unseal(u.file.content, key)
  } catch (e) {
    if (e instanceof WrongPassphrase) throw new Error('That passphrase doesn’t open this base. Check it (and Caps Lock) and try again.')
    throw e
  }
  remember(props.baseKey, pass, salt, key)
  unlock.value = null
  await opened(content, u.file.entry, key, salt)
}
async function opened(content, entry, key, salt) {
  sealing = { key, salt }
  remote = entry
  await showContent(normalContent(content))
  vaultPaths = vaulted()
  ancestor = await contentNow()
  refsNote.value = true
  if (props.replaces.length) cleanup.value = props.replaces
}
/** The passphrase dialog closed without one: a new base isn't made; one to open stays locked. */
function onUnlockClose() {
  if (!unlock.value) return
  if (unlock.value.mode === 'new') return emit('leave', server.homePath, { empty: true })
  unlock.value = { ...unlock.value, closed: true }
}

/** A table saved to the vault (or the base changed here): the file is written shortly. */
function onVaultWrite() {
  dirtySince ||= Date.now()
  saveState.value = { state: 'saving', error: '' }
  clearTimeout(sealTimer)
  sealTimer = setTimeout(() => sealSave().catch(() => {}), Math.max(0, Math.min(SEAL_WAIT, dirtySince + SEAL_MAX - Date.now())))
}

/** The server's entry for the file now, or null when it is gone. */
const sealedEntry = async () => (await server.listFiles()).find((f) => f.key === props.baseKey) ?? null
/** The server's version, decrypted with this tab's passphrase. */
async function readTheirs() {
  const text = await server.readFile(props.baseKey)
  const { salt, iterations } = kdfOf(text)
  try {
    return normalContent(await unseal(text, await keyFor(props.baseKey, salt, iterations)))
  } catch (e) {
    if (e instanceof WrongPassphrase) throw new Error('it was saved elsewhere with another passphrase, so this tab can’t merge it')
    throw e
  }
}

/**
 * Write the encrypted file as the base is now, merged first with a version saved elsewhere since this tab read or
 * wrote it; one write at a time, rejects when it fails. Writes nothing when nothing changed.
 */
function sealSave() {
  clearTimeout(sealTimer)
  saveState.value = { state: 'saving', error: '' }
  return queue(async () => {
    try {
      // Each table's edits still on their way to the vault go there first.
      for (const app of apps.values()) await app.flush()
      clearTimeout(sealTimer)
      dirtySince = 0
      let out = await contentNow()
      const entry = await sealedEntry()
      if (entry && remote?.later) remote = entry
      else if (entry && remote && !sameStamp(entry, remote)) {
        const theirs = await readTheirs()
        out = await mergeSealed(ancestor, out, theirs)
        remote = entry
        ancestor = theirs
        await showContent(out)
        out = await contentNow()
      }
      if (!remote || !same(out, ancestor)) {
        try {
          remote = await server.writeFile(props.baseKey, await seal(out, sealing.key, sealing.salt))
        } catch (e) {
          if (e.status === 413)
            throw new server.ServerError('the encrypted base is over the server’s size limit for one file (25 MB on Highland, 10 MB on other servers); the changes are kept in this tab only', 413)
          throw e
        }
        ancestor = out
      }
      saveState.value = dirtySince ? { state: 'saving', error: '' } : { state: 'saved', error: '' }
    } catch (e) {
      dirtySince ||= Date.now()
      saveState.value = {
        state: 'error',
        error: e.message === 'offline' ? 'offline (kept in this tab until you’re back)' : e.message,
      }
      throw e
    }
  })
}
/** Back on the page: a version saved elsewhere shows here (merged with any here not saved yet). */
function syncSealed() {
  if (!sealing || !base.value) return
  if (document.visibilityState === 'hidden') {
    // Going away: what's waiting goes now.
    if (saveState.value.state !== 'saved') sealSave().catch(() => {})
    return
  }
  queue(async () => {
    const entry = await sealedEntry()
    return entry && remote && !remote.later && !sameStamp(entry, remote)
  })
    .then((changed) => changed && sealSave())
    .catch(() => {})
}

// --- Merging two versions of an encrypted base ---------------------------------
// The question for a table changed both here and elsewhere: { name, resolve } while asked.
const question = ref(null)
const ask = (name) => new Promise((resolve) => (question.value = { name, resolve }))
function answer(id) {
  const q = question.value
  question.value = null
  q.resolve(id)
}
/** Each key of the base takes the side that changed it, mine where both did (as the plain base file does). */
function mergeFields(a = {}, mine, theirs) {
  const out = {}
  for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const v = same(mine[k], a[k]) ? theirs[k] : mine[k]
    if (v !== undefined) out[k] = v
  }
  return out
}
const pick3 = (a, m, t) => (m === a ? t : m)
/**
 * Two versions of the content since a (both against it): tables by id. One changed or added on one side only takes
 * that side; one taken out on one side goes, unless the other changed it; one whose rows changed on both sides asks
 * (theirs, mine, or both: mine as a copy).
 */
async function mergeSealed(a, mine, theirs) {
  const byId = (c) => new Map((c?.tables ?? []).map((t) => [t.id, t]))
  const A = byId(a)
  const M = byId(mine)
  const T = byId(theirs)
  // In mine's order, or theirs when only that side reordered (or added or took out) tables.
  const ids = (c) => (c?.tables ?? []).map((t) => t.id)
  const [first, second] = same(ids(mine), ids(a)) ? [theirs, M] : [mine, T]
  const firstIds = new Set(ids(first))
  const order = [...ids(first), ...[...second.keys()].filter((id) => !firstIds.has(id))]
  const tables = []
  for (const id of order) {
    const [x, m, t] = [A.get(id), M.get(id), T.get(id)]
    if (!x) tables.push(m ?? t)
    else if (!m) t && !same(t, x) && tables.push(t)
    else if (!t) !same(m, x) && tables.push(m)
    else {
      const name = pick3(x.name, m.name, t.name)
      if (m.csvy === x.csvy || t.csvy === x.csvy || m.csvy === t.csvy) tables.push({ id, name, csvy: pick3(x.csvy, m.csvy, t.csvy) })
      else {
        const choice = await ask(name)
        if (choice !== 'mine') tables.push({ id, name, csvy: t.csvy })
        if (choice === 'mine') tables.push({ id, name, csvy: m.csvy })
        if (choice === 'both') {
          let copyName = `${name} (my copy)`
          for (let i = 2; [...M.values(), ...T.values(), ...tables].some((o) => o.name.toLowerCase() === copyName.toLowerCase()); i++) copyName = `${name} (my copy ${i})`
          tables.push({ id: newTableId(), name: copyName, csvy: m.csvy })
        }
      }
    }
  }
  // Apps as one list: the side that changed it (mine where both did), as the plain base file's parts.
  return copy({ base: mergeFields(a?.base, mine.base, theirs.base), tables, apps: same(mine.apps ?? [], a?.apps ?? []) ? (theirs.apps ?? []) : mine.apps })
}

// --- Encrypt this base…, Decrypt… --------------------------------------------------
// Encrypt: { left } while its file is picked (ServerPathDialog), then { key, left } while its passphrase is chosen.
const encryptStep = ref(null)
/** The plain base, packed into the new encrypted file key with pass; then the encrypted base opens. */
async function encryptWith(pass) {
  const key = encryptStep.value.key
  const problem = headerProblem(base.value)
  if (problem) throw new Error(problem)
  for (const app of apps.values()) await app.flush()
  const list = []
  const from = [props.baseKey]
  for (const t of tables.value) {
    const csvy = await apps.get(t.id)?.fileText()
    if (csvy == null) continue
    list.push({ id: newTableId(), name: t.name, csvy })
    from.push(t.path)
  }
  // The apps go inside the encrypted file too, and their plain files are offered for deletion with the rest.
  const appList = []
  for (const a of base.value.apps ?? []) {
    let html
    try {
      html = appHtml.value[a.path]?.html ?? (await server.readFile(a.path))
    } catch {
      continue
    }
    appList.push({ id: newTableId(), ...appFields(a), html })
    from.push(a.path)
  }
  const names = new Set(list.map((t) => t.name))
  const { tables: _, apps: _a, ...obj } = baseObject({ ...base.value, links: (base.value.links ?? []).filter((p) => p.every((s) => names.has(s.table))), tables: [], apps: [] })
  const salt = newSalt()
  const cryptoKey = await deriveKey(pass, salt)
  if ((await server.listFiles()).some((f) => f.key === key)) throw new Error(`${key} already exists on the server. Pick another name.`)
  await server.writeFile(key, await seal({ base: obj, tables: list, apps: appList }, cryptoKey, salt))
  remember(key, pass, salt, cryptoKey)
  encryptStep.value = null
  if (await leaveAll()) emit('open-base', key, { replaces: from })
}
// The note on what isn't encrypted, shown when an encrypted base opens until dismissed (it is in the base's menu too).
const refsNote = ref(false)
// After Encrypt this base…: the plain files still on the server, offered for deletion (a separate question).
const cleanup = ref(null)
const cleanupNote = ref('')
async function onCleanup(id) {
  const files = cleanup.value
  cleanup.value = null
  if (id !== 'delete') return
  const failed = []
  for (const key of files)
    try {
      await server.deleteFile(key)
    } catch (e) {
      if (e.status !== 404) failed.push(`${key} (${e.message})`)
    }
  cleanupNote.value = failed.length ? `Couldn’t delete ${failed.join(', ')}.` : `Deleted the plain base and its ${files.length - 1 === 1 ? 'table file' : `${files.length - 1} table files`}.`
  setTimeout(() => (cleanupNote.value = ''), 8000)
}

const decryptDialog = ref(false)
// The plain base just written by Decrypt…, for the question whether to open it.
const decrypted = ref('')
/** Decrypt…: the base written as a plain base file at key with a CSVY file per table beside it. The encrypted file stays. */
async function decryptTo(key) {
  for (const app of apps.values()) await app.flush()
  const c = await contentNow()
  const folder = key.split('/').slice(0, -1).join('/')
  const taken = new Set((await server.listFiles()).map((f) => f.key.toLowerCase()))
  const list = []
  for (const t of c.tables) {
    const stem = t.name.replace(/[/\\]/g, '-')
    let path = ''
    for (let i = 1; !path || taken.has(path.toLowerCase()); i++) path = `${folder ? `${folder}/` : ''}${i > 1 ? `${stem} ${i}` : stem}.csvy`
    taken.add(path.toLowerCase())
    list.push({ name: t.name, path, csvy: t.csvy })
  }
  const appList = []
  for (const a of c.apps ?? []) {
    const stem = a.name.replace(/[/\\]/g, '-')
    let path = ''
    for (let i = 1; !path || taken.has(path.toLowerCase()); i++) path = `${folder ? `${folder}/` : ''}${i > 1 ? `${stem} ${i}` : stem}.app.html`
    taken.add(path.toLowerCase())
    appList.push({ ...appFields(a), path, html: a.html })
  }
  for (const t of list) await server.writeFile(t.path, t.csvy)
  for (const a of appList) await server.writeFile(a.path, a.html)
  await server.writeFile(key, await writeBase({ ...base.value, tables: list, apps: appList }))
  decrypted.value = key
}
async function onDecrypted(id) {
  const key = decrypted.value
  decrypted.value = ''
  if (id === 'open') await openOtherBase(key)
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
  if (notepads.value && !(await notepads.value.leave())) return false
  for (const app of fileApps.values()) if (!(await app.leave())) return false
  for (const app of apps.values()) if (!(await app.leave())) return false
  await saving.catch(() => {})
  if (sealedBase && sealing && saveState.value.state !== 'saved') {
    try {
      await sealSave()
    } catch {
      return confirm(
        `${base.value?.name ?? props.baseKey} has changes that couldn’t be saved: ${saveState.value.error}. Leaving drops them. Leave anyway?`
      )
    }
  }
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
// On a desktop, a table with a row open in a window stays laid out too: the row is its grid's.
const offstage = (t) =>
  !shown(t) &&
  (paired.value.has(t.name) || wanted.value.has(t.name) || appTables.value.has(t.id) || (desktop.value && rowStack.value.some((l) => l.id === t.id)))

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
    /** The base's apps a Button field can open: [{ name, place: 'demand' | 'header' | 'view' }], on-demand ones first in the picker. */
    apps: () => baseApps.value.map((a) => ({ name: a.name, place: a.onDemand ? 'demand' : appViews(a, tableNames.value).length ? 'view' : 'header' })),
    /** A Button field pressed: the app it names, for its row (openButtonApp). */
    openApp: (request) => openButtonApp(id, request),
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
  if (desktop.value) return openRowWindow(t.id, row)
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
/** On a desktop, a row opened (from a table, a card or a link): a window of its own, or the one it has already. */
function openRowWindow(id, row) {
  const open = rowStack.value.find((l) => l.id === id && l.row === row)
  if (open) return desk.restore(`r${open.key}`)
  rowStack.value = [...rowStack.value, { key: nextLayer++, id, row }]
}
/** Close a layer: Esc or its ×, only the top one; a row deleted in it, or gone. */
const closeLayer = (key) => (rowStack.value = rowStack.value.filter((l) => l.key !== key))
const goLayer = (key, row) => (rowStack.value = rowStack.value.map((l) => (l.key === key ? { ...l, row } : l)))
// A table's layers, each with how many are on it.
const layersOf = (id) =>
  desktop.value
    ? rowStack.value.filter((l) => l.id === id).map((l) => ({ ...l, depth: 0, stacked: false }))
    : rowStack.value.map((l, i) => ({ ...l, depth: rowStack.value.length - 1 - i, stacked: i > 0 || !!apps.get(activeId.value)?.topRow() })).filter((l) => l.id === id)

// --- Edit details ------------------------------------------------------------
const details = ref(false)
/**
 * Edit details' Save: next is { name, icon, iconColor, background, tables: [{ id, name, path }], apps (applyApps) }. A
 * table whose
 * file changed is a new one (its App opens it); one taken out saves what's waiting first. The base file is written,
 * then shown; a failure throws for the dialog to say. A table that kept its file under a new name takes the base's reports
 * with it: their queries name it by its new name.
 */
async function applyDetails(next) {
  if (sealedBase) {
    const problem = headerProblem(next)
    if (problem) throw new Error(problem.replace(/\.$/, ''))
    // Tables added here: a new one, or a copy of a server file, each a table of its own inside the encrypted file.
    next = { ...next, tables: await Promise.all(next.tables.map(async (t) => (t.path ? t : { ...t, path: await newVaultTable(t.from) }))) }
  }
  const old = new Map(tables.value.map((t) => [t.id, t]))
  const list = next.tables.map((t) => (old.get(t.id)?.path === t.path ? { ...t } : { name: t.name, path: t.path, id: nextId++ }))
  const kept = new Set(list.map((t) => t.id))
  for (const t of tables.value)
    if (!kept.has(t.id) && apps.has(t.id) && !(await apps.get(t.id).leave())) throw new Error(`${t.path} has changes that aren’t saved`)
  // A file open in a window of its own that becomes a table saves first: the table's App reads it as saved (handOver).
  for (const f of files.value)
    if (list.some((t) => t.path === f.path) && !(await (fileApps.get(f.id)?.leave() ?? true))) throw new Error(`${f.path} has changes that aren’t saved`)
  const { tables: _, apps: appList, ...fields } = next
  // The apps' files first (new ones, HTML changed, renamed): the base file names them. Their viewOf names the tables as
  // they are named now.
  let baseAppsNext = appList ? await applyApps(appList) : base.value.apps
  let reports = base.value.reports
  let links = base.value.links
  for (const t of list) {
    const was = old.get(t.id)?.name
    if (!was || was === t.name) continue
    reports = reports.map((r) => ({ ...r, query: renameTable(r.query, was, t.name) }))
    links = renameLinks(links, was, t.name)
    if (!appList) baseAppsNext = renameAppViews(baseAppsNext, was, t.name)
  }
  // Links to a table taken out of the base go with it.
  const names = new Set(list.map((t) => t.name))
  links = links.filter((pair) => pair.every((s) => names.has(s.table)))
  const nextBase = { ...base.value, ...fields, reports, links, apps: baseAppsNext }
  if (sealedBase) {
    renameAttached(list)
    base.value = nextBase
    tables.value = list
    if (!kept.has(activeId.value)) activeId.value = list[0]?.id ?? null
    rowStack.value = rowStack.value.filter((l) => kept.has(l.id) || isFile(l.id))
    hub.relink()
    dropVaults()
    return sealSave()
  }
  const merged = await saveBase(nextBase, list)
  if (merged) return show(merged)
  renameAttached(list)
  base.value = nextBase
  tables.value = list
  if (!kept.has(activeId.value)) activeId.value = list[0]?.id ?? null
  rowStack.value = rowStack.value.filter((l) => kept.has(l.id) || isFile(l.id))
  hub.relink()
}

// --- SQL reports -------------------------------------------------------------
// The report open in the SQL popup: { index } in the base's reports, null for a new one not saved yet.
const sqlReport = ref(null)
// Each report opened anew (a desktop's window shows the one picked in its place).
let reportsOpened = 0
const openReport = (index) => {
  if (desktop.value) desk.restore('sql')
  sqlReport.value = { index, n: ++reportsOpened }
}
watch(sqlReport, (r) => r || desk.close('sql'))
/** The report open in a window stays the one it shows as the list changes beside it. */
function followReport(from, to = null) {
  const r = sqlReport.value
  if (!r || r.index === null) return
  const i = followIndex(r.index, from, to)
  if (i === null) sqlReport.value = null
  else r.index = i
}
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
  followReport(i)
  saveReportsSoon()
}
function moveReport(from, to) {
  const [r] = base.value.reports.splice(from, 1)
  base.value.reports.splice(to, 0, r)
  followReport(from, to)
  saveReportsSoon()
}
// A report's tables, each as its App has it now; the prompt's columns the same way.
const sqlTables = () => tables.value.map((t) => ({ name: t.name, source: () => apps.get(t.id).sqlSource() }))
const promptTables = () => tables.value.map((t) => ({ name: t.name, columns: apps.get(t.id)?.sqlColumns() ?? [] }))
const noData = () => ({ columns: [], rows: [], types: [] })

// --- Apps --------------------------------------------------------------------------
// The base file's apps (base.js readApps, apps.js, public/apps-guide.md): each an HTML file shown in a sandboxed frame.
// A base-level app (no viewOf) is a button in the header (AppButtons) that shows it in place of the table, or on a
// desktop an icon (before the tables') and a window; an app that is a view of tables is in those tables' view switchers
// and shows over their grid (App's view slot), told which table it shows (csvmax.context.table). Their HTML is read when
// one is first shown (a file on the server; in an encrypted base, from the vault, as its tables are). Frames stay
// mounted once opened (an app keeps its state while another shows), until its window closes. The bridge (appbridge.js)
// answers their calls from the tables' Apps and tells them of the tables' changes. Edit details' Apps tab manages them.
const baseApps = computed(() => base.value?.apps ?? [])
const tableNames = computed(() => tables.value.map((t) => t.name))
/** The base-level apps: views of none of the base's tables, and not on demand. */
const levelApps = computed(() => baseApps.value.filter((a) => !a.onDemand && !appViews(a, tableNames.value).length))
/** The apps that are views of table t, in the base's order. */
const viewsOf = (t) => baseApps.value.filter((a) => appViews(a, tableNames.value).includes(t.name))
// The header's order of the base-level apps for this page (paths): one picked from the dropdown of the rest goes first,
// so the one shown is always a button. [] for the base's own order, which comes back with a reload.
const sessionOrder = ref([])
const headerApps = computed(() => {
  const list = levelApps.value
  const first = sessionOrder.value.map((p) => list.find((a) => a.path === p)).filter(Boolean)
  return [...first, ...list.filter((a) => !first.includes(a))]
})
// The base-level app shown in tabs mode (its path), or ''.
const activeApp = ref('')
// The base-level apps whose frames are mounted, by path.
const openedApps = ref(new Set())
// By path: { html, error, stamp } once read (html null while it is read).
const appHtml = ref({})
const appKey = (a) => `a:${a.path}`
const appShown = (a) => (desktop.value ? desk.visible(appKey(a)) : a.path === activeApp.value)
// In the order they were opened, not the base's: reordering the apps moves no frame (which would load it again).
const openedList = computed(() => [...openedApps.value].map((p) => levelApps.value.find((a) => a.path === p)).filter(Boolean))
// Tables an app read as their view: laid out (offstage) from then on, so their grid is there for the next read.
const appTables = ref(new Set())
const bridge = createBridge({
  tables: () => tables.value,
  app: (id) => apps.get(id),
  /** Wait for t's grid (laid out offstage if need be), for its view; at once when it has none to wait for. */
  async grid(t) {
    const done = () => {
      const a = apps.get(t.id)
      return !a || a.noGrid() || a.gridReady()
    }
    if (done()) return
    if (!appTables.value.has(t.id)) appTables.value = new Set([...appTables.value, t.id])
    for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 50))
  },
  /** A row an app opened: its window on a desktop, else the row popup over the app (a fresh stack). */
  openRow(t, row) {
    if (desktop.value) return openRowWindow(t.id, row)
    rowStack.value = [{ key: nextLayer++, id: t.id, row }]
  },
  /** Why no app may edit: the demo, or a key the server says is read-only (whoami); '' when apps with edits: true may. */
  readOnly: () =>
    server.demo.value ? 'The demo is read-only: apps can’t change its tables.' : readOnlyKey.value ? 'This key is read-only: apps can’t change data with it.' : '',
  /** ⌘Z or redo pressed in an app's frame: in table t. */
  undo: (t, redo) => (redo ? apps.get(t.id)?.redo() : apps.get(t.id)?.undo()),
})
// Whether the server says this key only reads (GET /?whoami, asked when connecting, so known by now).
const readOnlyKey = ref(false)
server.serverInfo().then((info) => (readOnlyKey.value = info?.access === 'read-only'))
provide('appBridge', bridge)
// The theme, or the base's background with it, changed: the apps hear of it once the page has its new colors.
watch([theme, () => base.value?.background], () => nextTick(() => bridge.broadcast('theme', themeNow(theme.value))))

const stampOf = (entry) => (entry ? `${entry.size}\n${entry.uploaded}` : '')
/** An app's HTML, read (again with force). */
async function loadApp(a, force = false) {
  if (appHtml.value[a.path] && !force) return
  if (!appHtml.value[a.path]) appHtml.value = { ...appHtml.value, [a.path]: { html: null, error: '', stamp: '' } }
  let next
  try {
    const file = await server.fetchFile(a.path)
    next = file ? { html: file.content, error: '', stamp: stampOf(file.entry) } : { html: null, error: `${a.path} isn’t on the server.`, stamp: '' }
  } catch (e) {
    next = { html: null, error: `Couldn’t read ${a.path}: ${e.message}.`, stamp: '' }
  }
  appHtml.value = { ...appHtml.value, [a.path]: next }
}
/** An app's HTML for Edit details' Edit HTML…: read first when it wasn't; throws saying why it can't be. */
async function readAppHtml(a) {
  if (appHtml.value[a.path]?.html == null) await loadApp(a, true)
  const h = appHtml.value[a.path]
  if (h.html == null) throw new Error(h.error || `Couldn’t read ${a.path}`)
  return h.html
}
/** Back on the page: an app file changed elsewhere (an agent rewrote it) loads again. */
async function refreshApps() {
  if (sealedBase) return
  const read = baseApps.value.filter((a) => appHtml.value[a.path])
  if (!read.length) return
  const files = await server.listFiles()
  for (const a of read) {
    const entry = files.find((f) => f.key === a.path)
    if (stampOf(entry) !== appHtml.value[a.path].stamp) loadApp(a, true)
  }
}
/** Open a base-level app: shown in place of the table, or its window brought to the front. */
function openApp(path) {
  const a = levelApps.value.find((x) => x.path === path)
  if (!a) return
  openedApps.value = new Set([...openedApps.value, path])
  loadApp(a)
  if (!desktop.value) return void (activeApp.value = path)
  // As big as a table's window (openTable).
  desk.open(appKey(a), { w: 980, h: 600, fill: 0.82 })
  desk.restore(appKey(a))
}
/** The header's app buttons: promote when picked from the dropdown of the rest (it goes first, for this page). */
function pickApp(path, promote) {
  if (promote) sessionOrder.value = [path, ...headerApps.value.map((a) => a.path).filter((p) => p !== path)]
  openApp(path)
}
function closeApp(a) {
  desk.close(appKey(a))
  openedApps.value = new Set([...openedApps.value].filter((p) => p !== a.path))
  nextTick(() => desk.el.value?.querySelector(`[data-app-icon="${CSS.escape(a.path)}"]`)?.focus({ preventScroll: true }))
}
function onAppKey(e, a) {
  if (!escCloses(e)) return
  e.preventDefault()
  closeApp(a)
}
watchEffect(() => {
  for (const a of levelApps.value) desk.label(appKey(a), a.name, a.icon || 'app-window')
})
// A base-level app that left the base or became a view (here, or in a change merged from elsewhere) closes; the base's
// own order of them is back.
watch(
  () => levelApps.value.map((a) => a.path).join('\n'),
  () => {
    const paths = new Set(levelApps.value.map((a) => a.path))
    sessionOrder.value = []
    openedApps.value = new Set([...openedApps.value].filter((p) => paths.has(p)))
    if (activeApp.value && !paths.has(activeApp.value)) activeApp.value = ''
    for (const key of Object.keys(desk.wins)) if (key.startsWith('a:') && !paths.has(key.slice(2))) desk.close(key)
  }
)
// A table showing one of its apps as its view (its App says so with its tab): that app's HTML is read.
watch(
  () => tables.value.map((t) => `${t.id}:${tabs.value[t.id] ?? ''}`).join('\n') + baseApps.value.map((a) => a.path).join('\n'),
  () => {
    for (const t of tables.value) {
      const a = viewsOf(t).find((x) => x.name === tabs.value[t.id])
      if (a) loadApp(a)
    }
  },
  { immediate: true }
)
/** The app that is table t's view called name, or null. */
const viewApp = (t, name) => viewsOf(t).find((a) => a.name === name) ?? null
/** An app's file moved (renamed): what is kept for it by its path follows. */
function renameAppKey(from, to) {
  if (appHtml.value[from]) {
    const { [from]: kept, ...rest } = appHtml.value
    appHtml.value = { ...rest, [to]: kept }
  }
  if (openedApps.value.has(from)) openedApps.value = new Set([...openedApps.value].map((p) => (p === from ? to : p)))
  if (activeApp.value === from) activeApp.value = to
  if (desk.wins[`a:${from}`]) {
    desk.wins[`a:${to}`] = desk.wins[`a:${from}`]
    delete desk.wins[`a:${from}`]
  }
}
const baseFolder = () => props.baseKey.split('/').slice(0, -1).join('/')
const inFolder = (folder, name) => `${folder ? `${folder}/` : ''}${name}.app.html`

/**
 * Edit details' apps, written (before the base file): list is [{ path ('' for a new one), name, icon, viewOf, edits,
 * html (null when it wasn't changed) }] in their order. A new app's file is written next to the base file (in an
 * encrypted base, put in the vault); a changed HTML is written; a plain base's app renamed moves its file (in its own
 * folder). Resolves to the base's apps: entries; throws saying why one can't be written.
 */
async function applyApps(list) {
  const out = []
  let files = null
  const put = (path, html, entry) => (appHtml.value = { ...appHtml.value, [path]: { html, error: '', stamp: sealedBase ? '' : stampOf(entry) } })
  for (const a of list) {
    const fields = { name: a.name, icon: a.icon, viewOf: a.viewOf, onDemand: a.onDemand, edits: a.edits }
    let path = a.path
    if (!path) {
      if (sealedBase) {
        path = appVaultKey(newTableId())
        server.vaultPut(path, a.html, onVaultWrite)
        put(path, a.html)
      } else {
        path = inFolder(baseFolder(), a.name)
        const problem = server.keyProblem(path)
        if (problem) throw new Error(problem)
        files ??= await server.listFiles()
        if (files.some((f) => f.key.toLowerCase() === path.toLowerCase())) throw new Error(`${path} is already on the server: give ${a.name} another name`)
        put(path, a.html, await server.writeFile(path, a.html))
      }
      out.push(appEntry({ ...fields, path }))
      continue
    }
    if (a.html != null && a.html !== appHtml.value[path]?.html) put(path, a.html, await server.writeFile(path, a.html))
    // A plain base's app file is named after it: renamed, it moves (in its own folder).
    const was = baseApps.value.find((x) => x.path === path)
    if (!sealedBase && was && a.name !== was.name) {
      const to = inFolder(path.split('/').slice(0, -1).join('/'), a.name)
      if (to !== path) {
        const problem = server.keyProblem(to)
        if (problem) throw new Error(problem)
        await server.moveFile(path, to)
        const entry = (await server.listFiles()).find((f) => f.key === to)
        renameAppKey(path, to)
        if (appHtml.value[to]) appHtml.value = { ...appHtml.value, [to]: { ...appHtml.value[to], stamp: stampOf(entry) } }
        path = to
      }
    }
    out.push(appEntry({ ...fields, path }))
  }
  return out
}

// --- Apps a Button field opens ------------------------------------------------------
// A table's Button field with Open app (CsvTable compileButton) opens one of the base's apps for a row: on a desktop
// a window on it, in tabs a popup on a layer over the page (popupDesk), which leaves the page usable so another row's
// button opens another one beside it. Each knows its table, row, parameter and the row's values when it opened
// (csvmax.context's table, param and row); the same button of the same row brings its own back to the front instead
// of opening another. Its frame stays mounted while it is open (its state with it) and goes when it closes. Any app of
// the base can be opened so; On demand is the place for the ones only buttons open.
const popupDesk = createDesk()
// [{ key, path: the app's, tableId, row (Tabulator's), column: the Button's, param, data: { columns, values, id } }].
// Shallow: rows are compared by identity.
const buttonApps = shallowRef([])
let nextButtonApp = 1
const buttonDesk = () => (desktop.value ? desk : popupDesk)
const POPUP = { w: 760, h: 540 }
/** Where a popup's box goes: as big as POPUP, the first one in the middle of the page. */
function popupBox() {
  const el = popupDesk.el.value
  const W = el?.clientWidth || innerWidth
  const H = el?.clientHeight || innerHeight
  return { ...POPUP, start: { x: Math.max(16, Math.round((W - POPUP.w) / 2) - 30), y: Math.max(16, Math.round((H - POPUP.h) / 2) - 30) } }
}
const buttonBox = () => (desktop.value ? { w: 760, h: 540 } : popupBox())
const buttonApp = (b) => baseApps.value.find((a) => a.path === b.path) ?? null
/** A Button pressed in table id's row: request is { app: its name, param, row, id: its place in the file, column }. */
async function openButtonApp(id, { app: name, param, row, id: rowId, column }) {
  const t = tables.value.find((x) => x.id === id)
  const a = baseApps.value.find((x) => x.name === name)
  if (!t || !a) return
  const open = buttonApps.value.find((b) => b.path === a.path && b.tableId === id && b.row === row && b.column === column)
  if (open) return void buttonDesk().restore(open.key)
  loadApp(a)
  let data = null
  try {
    data = await bridge.row(t.name, rowId)
  } catch {}
  const key = `b${nextButtonApp++}`
  buttonApps.value = [...buttonApps.value, { key, path: a.path, tableId: id, row, column, param, data }]
  const d = buttonDesk()
  d.open(key, buttonBox())
  d.label(key, `${a.name} · ${param}`, a.icon || 'app-window')
}
function closeButtonApp(b) {
  buttonDesk().close(b.key)
  buttonApps.value = buttonApps.value.filter((x) => x !== b)
}
function onButtonAppKey(e, b) {
  if (!escCloses(e)) return
  e.preventDefault()
  closeButtonApp(b)
}
// Between a desktop and tabs (a small screen, or the layout): each one open gets a box on the other desk, as it was if
// it had one there.
watch(desktop, () => {
  const d = buttonDesk()
  for (const b of buttonApps.value)
    if (!d.has(b.key)) {
      d.open(b.key, buttonBox())
      d.label(b.key, `${buttonApp(b)?.name ?? ''} · ${b.param}`, buttonApp(b)?.icon || 'app-window')
    }
})
// One whose app or table left the base closes.
watch(
  () => [baseApps.value.map((a) => a.path).join('\n'), tables.value.map((t) => t.id).join(',')],
  () => {
    const gone = buttonApps.value.filter((b) => !buttonApp(b) || !tables.value.some((t) => t.id === b.tableId))
    for (const b of gone) closeButtonApp(b)
  }
)

// --- Open, close, disconnect ---------------------------------------------------
const openDialog = ref(false)
// In the demo, its picker of bases (DemoWelcome with picker, as App's with no base open) in place of the Open file
// dialog: the demo is for its bases. Closed without a pick, the base stays open (App's leaves the demo).
const demoPicker = ref(false)
function showOpen() {
  if (server.demo.value) demoPicker.value = true
  else openDialog.value = true
}
// New base… or New encrypted base…: 'base' or 'sealed' while its path is asked for.
const newBaseDialog = ref('')
async function openServerFile(key) {
  if (await leaveAll()) emit('leave', server.pagePath(key))
}
// --- Server files: from the connection box or Open file (on a remote server, server.js remoteFiles), the file manager
// in a window as big as a table's on a desktop, else its own page. ---
const FILES = 'files'
function openFiles() {
  if (!desktop.value) return void leaveAll().then((ok) => ok && location.assign(server.withLink(server.filesPath)))
  desk.open(FILES, { w: 980, h: 600, fill: 0.82 })
  desk.label(FILES, 'Server files', 'hard-drive')
  desk.restore(FILES)
}
function closeFiles() {
  desk.close(FILES)
}
function onFilesKey(e) {
  if (!escCloses(e)) return
  e.preventDefault()
  closeFiles()
}
// Notepads (Notepads.vue, loaded with the first): text files Server files opens in windows on the desktop, beside its own.
const Notepads = shallowRef(null)
const notepads = ref(null)
async function openNotepad(path, writable) {
  Notepads.value ??= (await import('./components/Notepads.vue')).default
  await nextTick()
  notepads.value?.show(path, writable)
}
/** A notepad saved its file: the base file or a table of it is read again as a change from elsewhere, and Server files' list. */
function onNoteSaved(path) {
  if (path === props.baseKey) syncBase()
  const t = tables.value.find((x) => x.path === path)
  if (t) apps.get(t.id)?.check()
  const f = files.value.find((x) => x.path === path)
  if (f) fileApps.get(f.id)?.check()
  filesWin.value?.reload()
}
const filesWin = ref(null)
/**
 * A table or base opened from Server files: this base's table in its window, another base, another CSV or CSVY file in
 * a window of its own (openFile), or (not on a desktop) the file on its own page.
 */
function openFromFiles(key) {
  const t = tables.value.find((x) => x.path === key)
  if (t) return openTable(t)
  if (server.isBase(key)) return openOtherBase(key)
  if (desktop.value && server.isTable(key)) return openFile(key)
  openServerFile(key)
}

// --- File windows: a CSV or CSVY file that isn't one of the base's tables, opened from Server files on a desktop, in a
// window as a table's ('f<id>' on the desk): its App (loose) has the table UI and saves to the file, without the base
// (no links, lookups or Button apps). Kept out of tables, so the base file, its snapshots, links, reports and apps never
// see them; ids come from the tables' counter, so a row window (rowStack) names one or the other. One window per file;
// closing it saves what's waiting and drops its App, as switching to tabs and leaving the base do. A file that becomes
// one of the base's tables (Edit details, or the base changed elsewhere) hands its window over to the table's.
const files = ref([])
const fileApps = new Map()
const setFileApp = (id, el) => (el ? fileApps.set(id, el) : fileApps.delete(id))
const fileSections = new Map()
const setFileSection = (id, el) => (el ? fileSections.set(id, el) : fileSections.delete(id))
const fileStates = ref({})
const fileKey = (f) => `f${f.id}`
const isFile = (id) => files.value.some((f) => f.id === id)
const fileShown = (f) => desktop.value && desk.visible(fileKey(f))
// A row of it open in a window keeps it laid out (the row is its grid's), as a table's.
const fileOffstage = (f) => desktop.value && !fileShown(f) && rowStack.value.some((l) => l.id === f.id)
const fileName = (f) => f.path.split('/').at(-1)
/** path in its window: opened, or restored and brought to the front, with the focus in it. */
function openFile(path) {
  let f = files.value.find((x) => x.path === path)
  if (!f) {
    files.value = [...files.value, { id: nextId++, path }]
    f = files.value.at(-1)
  }
  desk.open(fileKey(f), { w: 980, h: 600, fill: 0.82 })
  desk.restore(fileKey(f))
  nextTick(() => {
    const el = fileSections.get(f.id)
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  })
}
/** A file window closed: what's waiting saves first (or asks); false when it stays open. */
async function closeFile(f) {
  settle(fileSections.get(f.id))
  if (!(await (fileApps.get(f.id)?.leave() ?? true))) return false
  desk.close(fileKey(f))
  files.value = files.value.filter((x) => x.id !== f.id)
  rowStack.value = rowStack.value.filter((l) => l.id !== f.id)
  delete fileStates.value[f.id]
  // The focus back to Server files, where it was opened from (a table opened in its place takes it after).
  nextTick(() => desk.elOf(FILES)?.focus({ preventScroll: true }))
  return true
}
/** Every file window closed, each saving first: false when one stays open (and those after it). */
async function closeFileWindows() {
  for (const f of [...files.value]) if (!(await closeFile(f))) return false
  return true
}
function onFileKey(e, f) {
  if (!escCloses(e)) return
  e.preventDefault()
  closeFile(f)
}
watchEffect(() => {
  for (const f of files.value) desk.label(fileKey(f), fileName(f), 'table-2')
})
// A file that is now one of the base's tables: its window closes, saved, and the table's opens in its place.
watch(
  () => [tables.value.map((t) => t.path).join('\n'), files.value.map((f) => f.path).join('\n')],
  () => {
    for (const f of files.value)
      if (tables.value.some((t) => t.path === f.path))
        closeFile(f).then((ok) => {
          const t = ok && desktop.value && tables.value.find((x) => x.path === f.path)
          if (t) openTable(t)
        })
  }
)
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
  if (server.viaAccess.value) return server.logOutAccess()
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
  // An encrypted base's tables are in its file.
  ...(sealedBase ? [] : tables.value.filter((t) => ['saving', 'error'].includes(states.value[t.id])).map((t) => t.path)),
])
async function downloadUnsaved(key) {
  if (key !== props.baseKey) return tables.value.filter((t) => t.path === key).forEach((t) => apps.get(t.id)?.downloadUnsaved())
  const a = document.createElement('a')
  // An encrypted base downloads encrypted, as it would have been saved.
  const text = sealedBase ? await seal(await contentNow(), sealing.key, sealing.salt) : await writeBase(base.value)
  a.href = URL.createObjectURL(new Blob([text], { type: sealedBase ? 'text/plain' : 'text/yaml' }))
  a.download = key.split('/').at(-1)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function disconnectStopped() {
  server.disconnect()
  emit('leave', server.homePath)
}

// --- Reordering: a table's tab, or a desktop icon, dragged to another place --------------------------------------------
// The tables' order is the base file's tables: list (Edit details' Tables edits it too), so the tabs and the desktop's
// table icons always show the same order; the base-level apps' is their order in its apps: list, shown by the header's
// app buttons and the desktop's app icons. A drop saves the base file as any change here does (saveLive: merged with
// one made elsewhere, the encrypted file sealed again). Off where the base file can't be saved: the demo, a read-only
// key (whoami says so), npx csvmax stopped.
const writable = ref(false)
server.serverInfo().then((info) => (writable.value = info?.access !== 'read-only'))
const canArrange = computed(() => writable.value && !server.demo.value && !server.stopped.value)
/** Table id moved next to table refId (after it, or before it), and saved. */
function moveTable(id, refId, after) {
  const t = tables.value.find((x) => x.id === id)
  const list = tables.value.filter((x) => x.id !== id)
  const at = list.findIndex((x) => x.id === refId)
  if (!t || at < 0) return
  list.splice(at + (after ? 1 : 0), 0, t)
  if (list.every((x, i) => x === tables.value[i])) return
  tables.value = list
  saveLive().catch(() => {})
}
/** Base-level app path moved next to the one at refPath; the base's other apps (views, on demand) keep their places. */
function moveApp(path, refPath, after) {
  const level = levelApps.value.map((a) => a.path)
  const order = level.filter((p) => p !== path)
  const at = order.indexOf(refPath)
  if (at < 0 || !level.includes(path)) return
  order.splice(at + (after ? 1 : 0), 0, path)
  if (order.every((p, i) => p === level[i])) return
  const byPath = new Map(base.value.apps.map((a) => [a.path, a]))
  let k = 0
  base.value.apps = base.value.apps.map((a) => (level.includes(a.path) ? byPath.get(order[k++]) : a))
  saveLive().catch(() => {})
}
/** A desktop icon pressed: dragged within its own list (the apps' or the tables'), a click otherwise. */
function onIconDown(e, kind, id) {
  if (!canArrange.value) return
  const sel = kind === 'app' ? '[data-app-icon]' : '[data-table-icon]'
  const items = () => [...desk.el.value.querySelectorAll(`.icons ${sel}`)]
  listDrag(e, {
    item: e.currentTarget,
    items,
    vertical: true,
    drop: (from, to) => {
      const ref = items()[to]
      if (kind === 'app') moveApp(id, ref.dataset.appIcon, to > from)
      else moveTable(id, Number(ref.dataset.tableIcon), to > from)
    },
  })
}
// The tables' and apps' sections in a fixed order (opened first): a reorder moves no frame in the page, which would
// load its app again.
const sectionTables = computed(() => [...tables.value].sort((a, b) => a.id - b.id))

// The header's events, the same in every table's App and in the page without one.
const headerOn = {
  pick: (id) => {
    activeApp.value = ''
    activeId.value = id
  },
  edit: () => (details.value = true),
  'open-report': openReport,
  'new-report': () => openReport(null),
  layout: setLayout,
  'delete-report': deleteReport,
  'move-report': moveReport,
  'move-table': moveTable,
  'open-another': showOpen,
  close: closeBase,
  encrypt: () => (encryptStep.value = { left: tables.value.filter((t) => !apps.get(t.id)?.opened()).map((t) => t.name) }),
  decrypt: () => (decryptDialog.value = true),
}

// --- The page: URL, title, favicon, background ----------------------------------
watchEffect(() => {
  if (!base.value) return
  const t = active.value
  const q = new URLSearchParams()
  // An encrypted base's table by its id: its name is encrypted, and the URL goes to csvmax's own server on a reload.
  if (t) q.set('table', sealedBase ? sidOf(t.path) : t.name)
  // view=table too: without a view, a reload opens the table on its saved tab, which a read-only key never changes.
  // A table's App starts on Table and says when its tab changes.
  if (t) q.set('view', tabs.value[t.id] ?? 'table')
  const s = q.toString()
  const url = server.withLink(`${server.pagePath(props.baseKey)}${s ? `?${s}` : ''}`)
  if (url !== location.pathname + location.search) history.replaceState(history.state, '', url)
})
watchEffect(() => {
  document.title = base.value ? `${base.value.name}${active.value && !sealedBase ? ` · ${active.value.name}` : ''}` : 'csvmax'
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

// Server path images of the file or base open before (its tables keep them while this base is open: App loadText).
// Last, once everything load reaches is set up.
server.forgetImages()
load()

// Leaving the page with an encrypted base's changes not saved: they go now, and the browser asks meanwhile.
const onBeforeUnload = (e) => {
  if (notepads.value?.dirty()) e.preventDefault()
  if (saveState.value.state === 'saved' && !(sealedBase && Object.values(states.value).includes('saving'))) return
  if (sealedBase && sealing) sealSave().catch(() => {})
  e.preventDefault()
}
const onOnline = () => sealedBase && sealing && saveState.value.state === 'error' && sealSave().catch(() => {})
addEventListener('beforeunload', onBeforeUnload)
addEventListener('focus', syncBase)
addEventListener('online', onOnline)
document.addEventListener('visibilitychange', syncBase)
watch(server.stopped, (s) => s || onOnline())
// Signed in to Cloudflare Access again (AccessDialog): the same.
watch(server.accessEnded, (s) => s || onOnline())
onUnmounted(() => {
  smallQuery.removeEventListener('change', onSmall)
  deskObserver?.disconnect()
  dockObserver.disconnect()
  clearTimeout(reportsTimer)
  clearTimeout(sealTimer)
  if (sealedBase) for (const p of vaulted()) server.vaultDrop(p)
  removeEventListener('beforeunload', onBeforeUnload)
  removeEventListener('focus', syncBase)
  removeEventListener('online', onOnline)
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
  for (const key of Object.keys(desk.wins)) if (key.startsWith('t') && !ids.has(Number(key.slice(1)))) desk.close(key)
})
</script>

<template>
  <div class="base-app">
    <template v-if="base && tables.length">
      <!-- Desktop mode: the page's own header (in tabs, each table's App has it). -->
      <header v-if="desktop" class="desk-head">
        <BaseHeader
          :base="base"
          :base-key="baseKey"
          :tables="tables"
          :states="states"
          :columns="promptTables"
          :sealed="sealedBase"
          :layout="base.layout"
          desktop
          v-on="headerOn"
        />
        <div class="spacer" />
        <DemoBadge />
        <FullscreenButton />
        <button
          class="theme"
          role="switch"
          :aria-checked="theme === 'dark'"
          aria-label="Dark theme"
          :title="`${theme === 'dark' ? 'Dark' : 'Light'} theme — click for ${theme === 'dark' ? 'light' : 'dark'}`"
          @click="toggleTheme"
        >
          <span class="bullet" />{{ theme === 'dark' ? 'Dark' : 'Light' }}
        </button>
        <div class="marks"><span class="sq" /><span class="ci" /><span class="tri" /></div>
      </header>
      <!-- The tables: in tabs, the one picked fills the page; on a desktop, each open one is a window on it. -->
      <div
        :ref="(el) => (desk.el.value = el)"
        class="tables-host"
        :class="{ desk: desktop }"
        :style="desktop ? { '--dock-h': `${dockHeight}px` } : undefined"
        :tabindex="desktop ? -1 : undefined"
      >
        <div v-if="desktop" class="icons" role="list" aria-label="Apps and tables">
          <!-- The base-level apps, in their order, then the tables. -->
          <div v-for="a in levelApps" :key="a.path" role="listitem">
            <button
              class="table-icon"
              :class="{ open: desk.has(appKey(a)), arrange: canArrange }"
              :data-app-icon="a.path"
              :title="`${a.name} (app) — ${appShown(a) ? 'bring its window to the front' : desk.has(appKey(a)) ? 'restore its window' : 'open it in a window'}${canArrange ? '; drag to reorder' : ''}`"
              @pointerdown="onIconDown($event, 'app', a.path)"
              @click="openApp(a.path)"
            >
              <BaseIcon :icon="a.icon || 'app-window'" :color="base.iconColor" class="table-tile" />
              <span class="table-name">{{ a.name }}</span>
            </button>
          </div>
          <div v-for="t in tables" :key="t.id" role="listitem">
            <button
              :ref="(el) => setIcon(t.id, el)"
              class="table-icon"
              :class="{ open: desk.has(winKey(t)), arrange: canArrange }"
              :data-table-icon="t.id"
              :title="`${t.path} — ${shown(t) ? 'bring its window to the front' : desk.has(winKey(t)) ? 'restore its window' : 'open it in a window'}${canArrange ? '; drag to reorder' : ''}`"
              @pointerdown="onIconDown($event, 'table', t.id)"
              @click="openTable(t)"
            >
              <BaseIcon icon="table-2" :color="base.iconColor" class="table-tile" />
              <span class="table-name">{{ t.name }}</span>
              <span v-if="states[t.id] === 'saving' || states[t.id] === 'error'" class="mark" :class="states[t.id]" :title="states[t.id] === 'error' ? 'Not saved' : 'Saving…'" />
            </button>
          </div>
        </div>
        <section
          v-for="t in sectionTables"
          v-show="shown(t) || offstage(t)"
          :key="t.id"
          :ref="(el) => setSection(t.id, el)"
          class="table-win"
          :class="{ offstage: offstage(t), window: desktop && shown(t), front: desktop && desk.front(winKey(t)), max: desktop && desk.wins[winKey(t)]?.max }"
          :style="desktop && shown(t) ? desk.style(winKey(t)) : undefined"
          :role="desktop ? 'dialog' : undefined"
          :aria-label="desktop ? t.name : undefined"
          :tabindex="desktop ? -1 : undefined"
          :data-win="desktop ? winKey(t) : undefined"
          @pointerdown.capture="desktop && shown(t) && raiseTable(t)"
          @focusin="desktop && shown(t) && raiseTable(t)"
          @keydown="desktop && onTableKey($event, t)"
        >
          <template v-if="desktop">
            <WindowEdges v-if="!desk.wins[winKey(t)]?.max" :win-key="winKey(t)" />
            <div class="win-bar" @pointerdown="onBarDown($event, t)" @dblclick="onBarDouble($event, t)">
              <BaseIcon icon="table-2" :color="base.iconColor" class="win-tile" />
              <span class="win-title">{{ t.name }}</span>
              <span v-if="states[t.id] === 'saving' || states[t.id] === 'error'" class="mark" :class="states[t.id]" :title="states[t.id] === 'error' ? 'Not saved' : 'Saving…'" />
              <WindowControls :win-key="winKey(t)" maximize />
              <button class="win-close" :aria-label="`Close ${t.name}`" title="Close (Esc)" @click="closeTable(t)"><span class="x" /></button>
            </div>
          </template>
          <App
            :ref="(el) => setApp(t.id, el)"
            :table-key="t.path"
            :table-tab="t.id === firstId ? urlView : ''"
            :table-name="t.name"
            :base-tables="tables"
            :active="shown(t)"
            :offstage="offstage(t)"
            :links="contextOf(t)"
            :layers="layersOf(t.id)"
            :base-save="sealedBase ? saveState : null"
            :stack-depth="desktop ? 0 : rowStack.length"
            :desktop="desktop"
            :front="desktop && desk.front(winKey(t))"
            :views="viewsOf(t)"
            :icon-color="base.iconColor"
            @tab="(view) => (tabs[t.id] = view)"
            @state="(s) => (states[t.id] = s)"
            @moved="(from, to) => onMoved(t.id, to)"
            @edit-base="details = true"
            @open-dialog="showOpen"
            @disconnect="disconnect"
            @close-layer="closeLayer"
            @go-layer="goLayer"
            @own-row="rowStack = []"
            @open-row="(row) => openRowWindow(t.id, row)"
            @touch="(kind) => bridge.touched(t.name, kind)"
          >
            <template #header>
              <BaseHeader
                :base="base"
                :base-key="baseKey"
                :tables="tables"
                :active-id="activeId"
                :states="states"
                :columns="promptTables"
                :sealed="sealedBase"
                :layout="base.layout"
                :small="small"
                :active-app="activeApp"
                :arrange="canArrange"
                v-on="headerOn"
              />
            </template>
            <template #apps>
              <AppButtons :apps="headerApps" :active="activeApp" :small="small" :color="base.iconColor" @pick="pickApp" />
            </template>
            <template #view="{ view: name, shown: seen }">
              <AppFrame
                v-if="viewApp(t, name)"
                :app="viewApp(t, name)"
                :html="appHtml[viewApp(t, name).path]?.html ?? null"
                :error="appHtml[viewApp(t, name).path]?.error ?? ''"
                :base-name="base.name"
                :table="t.name"
                :shown="seen"
                @press="desktop && raiseTable(t)"
                @retry="loadApp(viewApp(t, name), true)"
                @edit="details = 'apps'"
              />
            </template>
          </App>
        </section>
        <!-- Files Server files opened that aren't the base's tables: a window each on a desktop, hidden (kept) in tabs. -->
        <section
          v-for="f in files"
          v-show="fileShown(f) || fileOffstage(f)"
          :key="f.id"
          :ref="(el) => setFileSection(f.id, el)"
          class="table-win"
          :class="{ offstage: fileOffstage(f), window: fileShown(f), front: desk.front(fileKey(f)), max: desk.wins[fileKey(f)]?.max }"
          :style="fileShown(f) ? desk.style(fileKey(f)) : undefined"
          role="dialog"
          :aria-label="fileName(f)"
          tabindex="-1"
          :data-win="fileKey(f)"
          @pointerdown.capture="fileShown(f) && desk.raise(fileKey(f))"
          @focusin="fileShown(f) && desk.raise(fileKey(f))"
          @keydown="desktop && onFileKey($event, f)"
        >
          <WindowEdges v-if="!desk.wins[fileKey(f)]?.max" :win-key="fileKey(f)" />
          <div class="win-bar" @pointerdown="!$event.target.closest('button') && desk.grab($event, fileKey(f))" @dblclick="!$event.target.closest('button') && desk.toggleMax(fileKey(f))">
            <BaseIcon icon="table-2" :color="base.iconColor" class="win-tile" />
            <span class="win-title" :title="f.path">{{ fileName(f) }}</span>
            <span v-if="fileStates[f.id] === 'saving' || fileStates[f.id] === 'error'" class="mark" :class="fileStates[f.id]" :title="fileStates[f.id] === 'error' ? 'Not saved' : 'Saving…'" />
            <WindowControls :win-key="fileKey(f)" maximize />
            <button class="win-close" :aria-label="`Close ${fileName(f)}`" title="Close (Esc)" @click="closeFile(f)"><span class="x" /></button>
          </div>
          <App
            :ref="(el) => setFileApp(f.id, el)"
            :table-key="f.path"
            loose
            :active="fileShown(f)"
            :offstage="fileOffstage(f)"
            :layers="desktop ? layersOf(f.id) : []"
            :desktop="desktop"
            :front="desktop && desk.front(fileKey(f))"
            :icon-color="base.iconColor"
            @state="(s) => (fileStates[f.id] = s)"
            @moved="(from, to) => (f.path = to)"
            @open-dialog="showOpen"
            @disconnect="disconnect"
            @close-layer="closeLayer"
            @go-layer="goLayer"
            @open-row="(row) => openRowWindow(f.id, row)"
          />
        </section>
        <!-- The apps opened: in tabs, the one picked fills the page under its own header; on a desktop, each a window. -->
        <section
          v-for="a in openedList"
          v-show="appShown(a)"
          :key="a.path"
          class="table-win app-win"
          :class="{ window: desktop && appShown(a), front: desktop && desk.front(appKey(a)), max: desktop && desk.wins[appKey(a)]?.max }"
          :style="desktop && appShown(a) ? desk.style(appKey(a)) : undefined"
          :role="desktop ? 'dialog' : undefined"
          :aria-label="desktop ? a.name : undefined"
          :tabindex="desktop ? -1 : undefined"
          :data-win="desktop ? appKey(a) : undefined"
          @pointerdown.capture="desktop && appShown(a) && desk.raise(appKey(a))"
          @focusin="desktop && appShown(a) && desk.raise(appKey(a))"
          @keydown="desktop && onAppKey($event, a)"
        >
          <template v-if="desktop">
            <WindowEdges v-if="!desk.wins[appKey(a)]?.max" :win-key="appKey(a)" />
            <div class="win-bar" @pointerdown="!$event.target.closest('button') && desk.grab($event, appKey(a))" @dblclick="!$event.target.closest('button') && desk.toggleMax(appKey(a))">
              <BaseIcon :icon="a.icon || 'app-window'" :color="base.iconColor" class="win-tile" />
              <span class="win-title">{{ a.name }}</span>
              <WindowControls :win-key="appKey(a)" maximize />
              <button class="win-close" :aria-label="`Close ${a.name}`" title="Close (Esc)" @click="closeApp(a)"><span class="x" /></button>
            </div>
          </template>
          <header v-else class="desk-head app-head">
            <BaseHeader
              :base="base"
              :base-key="baseKey"
              :tables="tables"
              :active-id="activeId"
              :states="states"
              :columns="promptTables"
              :sealed="sealedBase"
              :layout="base.layout"
              :small="small"
              :active-app="activeApp"
              :arrange="canArrange"
              v-on="headerOn"
            />
            <div class="spacer" />
            <DemoBadge />
            <AppButtons :apps="headerApps" :active="activeApp" :small="small" :color="base.iconColor" @pick="pickApp" />
            <FullscreenButton />
            <button class="theme" role="switch" :aria-checked="theme === 'dark'" aria-label="Dark theme" @click="toggleTheme">
              <span class="bullet" />{{ theme === 'dark' ? 'Dark' : 'Light' }}
            </button>
            <div class="marks"><span class="sq" /><span class="ci" /><span class="tri" /></div>
          </header>
          <div class="app-body">
            <AppFrame
              :app="a"
              :html="appHtml[a.path]?.html ?? null"
              :error="appHtml[a.path]?.error ?? ''"
              :base-name="base.name"
              :shown="appShown(a)"
              @press="desktop && desk.raise(appKey(a))"
              @retry="loadApp(a, true)"
              @edit="details = 'apps'"
            />
          </div>
        </section>
        <section
          v-if="desktop && desk.has(FILES)"
          v-show="desk.visible(FILES)"
          class="table-win app-win window"
          :class="{ front: desk.front(FILES), max: desk.wins[FILES]?.max }"
          :style="desk.style(FILES)"
          role="dialog"
          aria-label="Server files"
          tabindex="-1"
          :data-win="FILES"
          @pointerdown.capture="desk.raise(FILES)"
          @focusin="desk.raise(FILES)"
          @keydown="onFilesKey"
        >
          <WindowEdges v-if="!desk.wins[FILES]?.max" :win-key="FILES" />
          <div class="win-bar" @pointerdown="!$event.target.closest('button') && desk.grab($event, FILES)" @dblclick="!$event.target.closest('button') && desk.toggleMax(FILES)">
            <BaseIcon icon="hard-drive" :color="base.iconColor" class="win-tile" />
            <span class="win-title">Server files</span>
            <WindowControls :win-key="FILES" maximize />
            <button class="win-close" aria-label="Close Server files" title="Close (Esc)" @click="closeFiles"><span class="x" /></button>
          </div>
          <div class="app-body"><FileManager ref="filesWin" @open="openFromFiles" @notepad="openNotepad" /></div>
        </section>
        <!-- Apps Button fields opened: windows on a desktop, popups on a layer over the page in tabs. -->
        <DeskScope :desk="desktop ? desk : popupDesk">
          <div :ref="(el) => (popupDesk.el.value = el)" :class="desktop ? 'button-apps' : 'popup-layer'">
            <section
              v-for="b in buttonApps"
              v-show="buttonDesk().visible(b.key)"
              :key="b.key"
              class="table-win app-win window button-app"
              :class="{ front: buttonDesk().front(b.key), max: buttonDesk().wins[b.key]?.max }"
              :style="buttonDesk().style(b.key)"
              role="dialog"
              :aria-label="`${buttonApp(b)?.name} · ${b.param}`"
              tabindex="-1"
              :data-win="b.key"
              @pointerdown.capture="buttonDesk().raise(b.key)"
              @focusin="buttonDesk().raise(b.key)"
              @keydown="onButtonAppKey($event, b)"
            >
              <WindowEdges v-if="!buttonDesk().wins[b.key]?.max" :win-key="b.key" />
              <div class="win-bar" @pointerdown="!$event.target.closest('button') && buttonDesk().grab($event, b.key)" @dblclick="!$event.target.closest('button') && buttonDesk().toggleMax(b.key)">
                <BaseIcon :icon="buttonApp(b)?.icon || 'app-window'" :color="base.iconColor" class="win-tile" />
                <span class="win-title">{{ buttonApp(b)?.name }} <span class="win-param">· {{ b.param }}</span></span>
                <WindowControls v-if="desktop" :win-key="b.key" maximize />
                <button class="win-close" :aria-label="`Close ${buttonApp(b)?.name}`" title="Close (Esc)" @click="closeButtonApp(b)"><span class="x" /></button>
              </div>
              <div class="app-body">
                <AppFrame
                  v-if="buttonApp(b)"
                  :app="buttonApp(b)"
                  :html="appHtml[b.path]?.html ?? null"
                  :error="appHtml[b.path]?.error ?? ''"
                  :base-name="base.name"
                  :table="tables.find((t) => t.id === b.tableId)?.name ?? ''"
                  :param="b.param"
                  :row="b.data"
                  :shown="buttonDesk().visible(b.key)"
                  @press="buttonDesk().raise(b.key)"
                  @retry="loadApp(buttonApp(b), true)"
                  @edit="details = 'apps'"
                />
              </div>
            </section>
          </div>
        </DeskScope>
        <!-- Notepads Server files opened: hidden (not closed) while a small screen shows tabs. -->
        <component :is="Notepads" v-if="Notepads" v-show="desktop" ref="notepads" :desk="desk" :color="base.iconColor" @saved="onNoteSaved" />
        <div v-if="desktop && desk.docked().length" ref="dock" class="dock" role="list" aria-label="Minimized windows">
          <div v-for="key in desk.docked()" :key="key" role="listitem">
            <button class="dock-bar" :title="`${desk.wins[key].title} — restore`" @click="desk.restore(key)">
              <BaseIcon :icon="desk.wins[key].icon || 'table-2'" :color="base.iconColor" class="dock-tile" />
              <span class="dock-title">{{ desk.wins[key].title }}</span>
            </button>
          </div>
        </div>
      </div>
      <footer v-if="desktop" class="desk-foot">
        <span class="hint">Click an icon to open it{{ canArrange ? ', drag it to reorder' : '' }} · Drag a window by its title bar (double-click it to maximize), resize it from its edges</span>
        <div class="spacer" />
        <ServerConnect @disconnect="disconnect" @server-files="openFiles" />
      </footer>
    </template>

    <!-- No table to show: the base is opening, couldn't be read, or lists none yet. -->
    <div v-else class="shell">
      <header>
        <BaseHeader v-if="base" :base="base" :base-key="baseKey" :columns="promptTables" :sealed="sealedBase" v-on="headerOn" />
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
          <template v-else-if="unlock && !base">
            <p class="lead">{{ unlock.mode === 'new' ? 'Creating' : 'Locked:' }} {{ unlock.info.name || baseKey }}</p>
            <p>{{ unlock.mode === 'new' ? 'Choose its passphrase to create it.' : 'This base is encrypted. Its passphrase opens it in this tab.' }}</p>
            <div class="actions">
              <button class="primary" @click="unlock = { ...unlock, closed: false }">Enter the passphrase…</button>
              <button @click="showOpen">{{ server.demo.value ? 'Open another base…' : 'Open another base or file…' }}</button>
            </div>
          </template>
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
            <p v-if="sealedBase">Its tables are kept inside its encrypted file. Make one, or copy CSVY files from the server, in Edit details.</p>
            <p v-else>A table is a CSVY file on your server. Add some in Edit details.</p>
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
      :sealed="sealedBase"
      :action="applyDetails"
      :apps="baseApps"
      :read-html="readAppHtml"
      :columns="promptTables"
      :start="details === 'apps' ? 'apps' : 'details'"
      @close="details = false"
    />
    <SqlDialog
      v-if="sqlReport && base"
      :key="`${desktop}:${sqlReport.n}`"
      :window-key="desktop ? 'sql' : ''"
      :source="noData"
      :tables="sqlTables"
      :report="sqlReport.index === null ? null : base.reports[sqlReport.index]"
      :columns="promptTables"
      :prompt="baseSqlPrompt"
      :server-save="saveState"
      @save="saveReport"
      @close="sqlReport = null"
    />
    <ConfirmDialog
      v-if="switchBack"
      title="Close all windows and switch to tabs?"
      text="Each table keeps its edits and undo history; only the windows close. Everyone who opens this base sees it as tabs."
      :buttons="[
        { id: 'cancel', label: 'Cancel' },
        { id: 'switch', label: 'Close all windows and switch to tabs', primary: true },
      ]"
      cancel="cancel"
      @answer="onSwitchBack"
    />
    <OpenDialog
      v-if="openDialog"
      in-base
      :open-key="baseKey"
      @server-files="openFiles"
      @open-server="openServerFile"
      @open-base="openOtherBase"
      @new-base="newBaseDialog = 'base'"
      @new-sealed-base="newBaseDialog = 'sealed'"
      @close="openDialog = false"
    />
    <DemoWelcome v-if="demoPicker" picker @open-base="openOtherBase" @close="demoPicker = false" />
    <ServerPathDialog v-if="newBaseDialog" :mode="newBaseDialog" :action="(key) => openOtherBase(key, true)" @close="newBaseDialog = ''" />
    <!-- Encrypted bases: the passphrase, the question for a table changed on both sides, Encrypt this base…, Decrypt…. -->
    <PassphraseDialog
      v-if="unlock && !unlock.closed"
      :mode="unlock.mode"
      :info="unlock.info"
      :file-key="baseKey"
      :action="withPassphrase"
      @close="onUnlockClose"
    />
    <ConfirmDialog
      v-if="question"
      :title="['', question.name, ' was changed here and elsewhere']"
      wide
      text="Another tab or device saved this encrypted base while you edited the same table here. The other tables were brought together by themselves. Which version of this table stays?"
      :buttons="[
        { id: 'theirs', label: 'Keep theirs' },
        { id: 'mine', label: 'Keep mine' },
        { id: 'both', label: 'Keep both (mine as a copy)', primary: true },
      ]"
      @answer="answer"
    />
    <ServerPathDialog
      v-if="encryptStep && !encryptStep.key"
      mode="sealed"
      encrypt
      :name="base?.name ?? ''"
      :folder="baseKey.split('/').slice(0, -1).join('/')"
      :action="(key) => (encryptStep = { ...encryptStep, key })"
      @close="encryptStep?.key || (encryptStep = null)"
    />
    <PassphraseDialog
      v-if="encryptStep?.key"
      mode="new"
      purpose="encrypt"
      :info="base ?? {}"
      :file-key="encryptStep.key"
      :left="encryptStep.left"
      :action="encryptWith"
      @close="encryptStep = null"
    />
    <ConfirmDialog
      v-if="cleanup"
      :title="['Delete the plain base ', cleanup[0], ' and its tables’ files?']"
      :text="`The encrypted base is saved and open. The plain base it was made from is still on the server, readable: ${cleanup.join(', ')}. Delete those ${cleanup.length} files? This can’t be undone.`"
      :buttons="[
        { id: 'keep', label: 'Keep them' },
        { id: 'delete', label: `Delete ${cleanup.length} files`, primary: true },
      ]"
      cancel="keep"
      focus="keep"
      @answer="onCleanup"
    />
    <ServerPathDialog
      v-if="decryptDialog"
      mode="decrypt"
      :name="base?.name ?? ''"
      :folder="baseKey.split('/').slice(0, -1).join('/')"
      :action="decryptTo"
      @close="decryptDialog = false"
    />
    <ConfirmDialog
      v-if="decrypted"
      :title="['Decrypted to ', decrypted, '']"
      text="The plain base and its tables are on the server now, readable by anyone who can read the server. The encrypted base stays as it is."
      :buttons="[
        { id: 'stay', label: 'Stay here' },
        { id: 'open', label: 'Open the plain base', primary: true },
      ]"
      cancel="stay"
      @answer="onDecrypted"
    />
    <p v-if="cleanupNote" class="cleanup-note" role="status">{{ cleanupNote }}</p>
    <div v-if="refsNote && base" class="refs-note" role="note">
      <Icon name="lock" class="lock" />
      <p>
        <strong>Encrypted base.</strong> Its tables and settings are encrypted in this browser and saved as one file.
        <strong>Not encrypted:</strong> files on the server its tables point to (Server path images, Markdown and other
        files, which are read and saved as they are), and the base’s name, icon and colors. Lose the passphrase and the
        data is lost.
      </p>
      <button type="button" @click="refsNote = false">Got it</button>
    </div>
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
.refs-note {
  position: fixed;
  left: 16px;
  bottom: 44px;
  z-index: 60;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  max-width: min(560px, calc(100vw - 32px));
  padding: 10px 12px;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-size: 13px;
  line-height: 1.45;
}
.refs-note p { margin: 0; }
.refs-note .lock { flex: none; margin-top: 2px; font-size: 15px; }
.refs-note button { flex: none; padding: 4px 12px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font: inherit; }
.refs-note button:hover { background: var(--hover); }
.cleanup-note {
  position: fixed;
  right: 16px;
  bottom: 44px;
  z-index: 60;
  margin: 0;
  padding: 8px 12px;
  border: 1px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-size: 13px;
}
/* A linked table while another shows: laid out (its grid builds and keeps up), never seen or reached. */
.table-win.offstage { position: absolute; inset: 0; z-index: -1; visibility: hidden; opacity: 0; pointer-events: none; }
.tables-host { position: relative; height: 100%; }
.table-win { height: 100%; }

/* --- Desktop mode --- */
.base-app:has(> .desk-head) { display: flex; flex-direction: column; background: var(--bg); }
.desk-head {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  min-height: 56px;
  padding: 16px 20px 0;
  border-bottom: 2px solid var(--edge);
}
.desk-head .theme { margin-right: 12px; }
.marks { display: flex; gap: 6px; align-items: center; padding-bottom: 12px; }
.sq { width: 12px; height: 12px; background: var(--red); }
.ci { width: 12px; height: 12px; background: var(--blue); border-radius: 50%; }
.tri { width: 12px; height: 12px; background: var(--yellow); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
/* The desktop: its windows' z-indexes stay inside it (isolation), and nothing of them outside it (overflow). */
.tables-host.desk { flex: 1; min-height: 0; height: auto; overflow: hidden; isolation: isolate; background: var(--bg); outline: none; }
.icons {
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(auto-fill, 112px);
  grid-auto-columns: 104px;
  gap: 4px;
  height: 100%;
  padding: 16px 12px;
  box-sizing: border-box;
}
.table-icon {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  width: 100%;
  height: 108px;
  padding: 10px 6px 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink);
}
.table-icon:hover { background: var(--hover); }
.table-icon.arrange { touch-action: none; }
.table-icon:focus-visible { outline: 2px solid var(--blue); outline-offset: -2px; }
.table-icon.open { border-color: var(--line); }
.table-icon.open::after { content: ''; position: absolute; top: 6px; right: 8px; width: 6px; height: 6px; border-radius: 50%; background: var(--ink); }
.table-tile { font-size: 46px; }
.table-name {
  display: -webkit-box;
  max-width: 100%;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  text-align: center;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.table-icon > .mark { position: absolute; top: 6px; left: 8px; }
/* A table's window: placed by the desk (inline left, top, width, height, z-index); its App under the title bar. */
.table-win.window {
  position: absolute;
  display: flex;
  flex-direction: column;
  border: 2px solid var(--win-back);
  background: var(--bg);
  outline: none;
  box-shadow: var(--win-shadow-back);
}
.table-win.window.front { border-color: var(--win-front); box-shadow: var(--win-shadow-front); }
.table-win.window > :deep(.app) { flex: 1; min-height: 0; height: auto; overflow: hidden; }
.win-bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 9px;
  height: 38px;
  padding: 0 6px 0 12px;
  border-bottom: 2px solid var(--edge);
  background: var(--surface);
  cursor: move;
  touch-action: none;
  user-select: none;
}
/* Maximized: no frame or shadow, since its edges meet the desktop's own (the header's rule above it), which would double them. */
.table-win.window.max { border: none; box-shadow: none; }
.table-win.window.max .win-bar { cursor: default; }
.table-win.window:not(.front) .win-bar { border-bottom-color: var(--line); color: var(--muted-2); }
.win-tile { font-size: 20px; }
.win-title { flex: 1; min-width: 0; overflow: hidden; font-weight: 600; letter-spacing: 0.01em; text-overflow: ellipsis; white-space: nowrap; }
.win-close { display: grid; flex: none; place-items: center; width: 30px; height: 28px; padding: 0; border: none; background: transparent; color: inherit; }
.win-close:hover { background: var(--hover); }
/* Minimize and Maximize sit flush against the ×, as one group: cancel the bar's gap between them. */
.win-controls + .win-close { margin-left: -9px; }
.x { position: relative; width: 12px; height: 12px; }
.x::before, .x::after { content: ''; position: absolute; inset: 5px -1px; background: currentColor; transform: rotate(45deg); }
.x::after { transform: rotate(-45deg); }
.mark { flex: none; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid currentColor; opacity: 0.7; }
.mark.error { border: none; border-radius: 0; background: var(--red); opacity: 1; }
/* The dock: minimized windows' bars from the desktop's bottom right leftward, more rows upward; over every window. */
.dock {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 2147483000;
  display: flex;
  flex-flow: row-reverse wrap-reverse;
  gap: 6px;
  padding: 8px;
  pointer-events: none;
}
.dock-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 200px;
  height: 36px;
  padding: 0 12px 0 8px;
  border: 2px solid var(--win-back);
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--win-shadow-back);
  pointer-events: auto;
}
.dock-bar:hover { border-color: var(--win-front); background: var(--hover); }
.dock-bar:focus-visible { outline: 2px solid var(--blue); outline-offset: 1px; }
.dock-tile { font-size: 20px; }
.dock-title { flex: 1; min-width: 0; overflow: hidden; font-size: 13px; font-weight: 600; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
.desk-foot {
  display: flex;
  align-items: center;
  gap: 18px;
  min-height: 45px;
  padding: 6px 20px;
  border-top: 2px solid var(--edge);
}
.desk-foot .hint { color: var(--muted-2); font-size: 13px; }
:global(html.desk-dragging), :global(html.desk-dragging *) { user-select: none !important; }
.shell { display: flex; flex-direction: column; height: 100%; background: var(--bg); }
/* An app: its frame under its title bar (a window) or the base's header (a tab). */
.app-win { display: flex; flex-direction: column; background: var(--bg); }
.app-body { position: relative; flex: 1; min-height: 0; }
/* Apps Button fields opened: on a desktop its windows (the wrapper takes no part in their stacking); in tabs a layer
   over the page, over the row popup (so a button pressed there shows its app) and under dialogs; only its popups take presses. */
.button-apps { display: contents; }
.popup-layer { position: absolute; inset: 0; z-index: 9050; overflow: hidden; pointer-events: none; }
.popup-layer > .button-app { pointer-events: auto; }
.win-param { color: var(--muted-2); font-weight: 400; }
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
