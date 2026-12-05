<script setup>
import { ref, computed, watch, reactive, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import * as server from '../server.js'
import { theme, toggleTheme } from '../theme.js'
import { Icon } from '../icons.js'
import {
  ask, notify, status, formatSize, formatDate, isImagePath, isTextPath, opensInCsvmax, fileIcon, baseName, parentOf, pathProblem,
  useListing, searchWords, uploadFiles, entryFiles, optimizeOn, setOptimize,
} from '../files.js'
import AskDialog from './AskDialog.vue'
import FileView from './FileView.vue'
import FileThumb from './FileThumb.vue'
import PublicLink from './PublicLink.vue'
import ServerConnect from './ServerConnect.vue'
import Notepads from './Notepads.vue'
import { createDesk } from '../windows.js'

const PathPicker = defineAsyncComponent(() => import('./PathPicker.vue'))
const HistoryDialog = defineAsyncComponent(() => import('./HistoryDialog.vue'))
// Loaded, with its WebAssembly codecs, only when it opens.
const ImageDialog = defineAsyncComponent(() => import('./ImageDialog.vue'))

// Server files: Highland's file manager (its ui/src/App.vue) in csvmax, over the server it is connected to, only a
// remote one (server.js remoteFiles). page: the whole page at /app/server-files (Root), with a header and the
// folder or file in the URL; else a base's desktop window (BaseApp), where it keeps its place itself. A CSV or CSVY
// file or a base opens in csvmax (open, with its key: the page goes there, a window's base decides; a plain base file
// asks first, as it can be edited as text instead); anything else opens here (FileView). A text file's notepad icon
// opens it in a notepad window (Notepads): on the page, windows over the file list; in a base, the desktop's
// (notepad, with whether the key can write).
const props = defineProps({ page: Boolean })
const emit = defineEmits(['open', 'notepad'])

const root = ref(null)
const info = ref(null) // GET /?whoami
const remote = ref(null) // null while asked
const writable = computed(() => info.value?.access === 'read-write')
const links = computed(() => writable.value && info.value?.modules?.public === true)
const keepsHistory = computed(() => info.value?.modules?.history === true)
// Add image…: a read-write key on a server that keeps binary files (not a Highland space with its binary module off).
const addsImages = computed(() => writable.value && info.value?.modules?.binary === true)

// --- Where we are: a folder ('' or ending in '/') or a file, in the page's URL (page) ---
const split = (path) => (path === '' || path.endsWith('/') ? { folder: path, file: null } : { folder: parentOf(path), file: path })
const route = ref(split(props.page ? (server.filesRoute(location.pathname) ?? '') : ''))
const fileView = ref(null)

/** Goes to a folder or a file, asking first when the open file has unsaved changes. */
async function go(path) {
  if (!(await leaveFile())) return false
  route.value = split(path)
  if (props.page && location.pathname !== server.filesPage(path)) history.pushState(null, '', server.withLink(server.filesPage(path)))
  return true
}
async function leaveFile() {
  if (!fileView.value?.dirty) return true
  const a = await ask({ title: 'Discard unsaved changes?', message: `${route.value.file} has changes that aren’t saved.`, buttons: [{ id: 'discard', label: 'Discard changes', danger: true }] })
  return !!a
}
function onPopState() {
  const next = split(server.filesRoute(location.pathname) ?? '')
  if (fileView.value?.dirty && next.file !== route.value.file && !confirm('Discard unsaved changes?')) {
    history.pushState(null, '', server.withLink(server.filesPage(route.value.file)))
    return
  }
  route.value = next
}
const onBeforeUnload = (e) => (fileView.value?.dirty || notepads.value?.dirty()) && e.preventDefault()

// --- The files, and the folders made here that have nothing in them yet (a folder exists while it holds files) ---
const made = reactive(new Set())
const madeFolders = computed(() => new Set(made))
const editMade = (fn) => {
  const next = [...made].flatMap((f) => fn(f) ?? [])
  made.clear()
  next.forEach((f) => made.add(f))
}
const newFile = ref('') // a file being created: it exists once saved
const { files, loaded, listError, byPath, publicThrough, allFolders, entriesIn, search, ...listing } = useListing(madeFolders)
async function reload() {
  await listing.reload()
  const present = new Set(shown.value.map((e) => e.path))
  selected.value = new Set([...selected.value].filter((p) => present.has(p)))
}
const entries = computed(() => entriesIn(route.value.folder))

// --- Quick search: names and paths anywhere on the server, folders too. The results stand in for the folder. ---
const query = ref('')
const searchBox = ref(null)
const words = computed(() => searchWords(query.value))
const searching = computed(() => !route.value.file && words.value.length > 0)
const results = computed(() => (searching.value ? search(words.value) : []))
const shown = computed(() => (searching.value ? results.value : entries.value))
watch(words, () => (selected.value = new Set()))
function openResult(e) {
  query.value = ''
  openEntry(e)
}
const clearSearch = () => (query.value = '')
// "/" focuses the box, unless typing somewhere or a dialog is open; Escape in it brings the folder back.
function onKeydown(e) {
  if (route.value.file || !remote.value || document.querySelector('dialog[open]')) return
  if ((!props.page && !root.value?.contains(e.target)) || notes?.el.value?.contains(e.target)) return
  const typing = e.target.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')
  if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault()
    searchBox.value?.focus()
  } else if (e.key === 'Escape' && query.value && (!typing || e.target === searchBox.value)) {
    e.stopPropagation()
    clearSearch()
    searchBox.value?.blur()
  }
}
const crumbs = computed(() => {
  const parts = route.value.folder.split('/').filter(Boolean)
  return parts.map((name, i) => ({ name, path: parts.slice(0, i + 1).join('/') + '/' }))
})
const copiedPath = ref(false)
let copiedTimer
async function copyPath() {
  const path = '/' + (route.value.file || route.value.folder)
  try {
    await navigator.clipboard.writeText(path)
  } catch {
    return notify(`Couldn’t copy; the path is ${path}`, 'error')
  }
  copiedPath.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copiedPath.value = false), 1500)
}
watch(() => route.value.file || route.value.folder, () => (copiedPath.value = false))
const folderExists = computed(() => !route.value.folder || allFolders.value.includes(route.value.folder))
const openInfo = computed(() => (route.value.file ? (byPath.value.get(route.value.file) ?? null) : null))
const isNewFile = computed(() => !!route.value.file && route.value.file === newFile.value)
const fileReady = computed(() => !!openInfo.value || isNewFile.value)
const fileMissing = computed(() => route.value.file && loaded.value && !listError.value && !fileReady.value)

const plainBase = (path) => /\.base\.yaml$/i.test(path)
/** A row clicked: a folder opens, a table or a base opens in csvmax (a plain base file asks), anything else here. */
async function openEntry(e) {
  if (!e.folder && plainBase(e.path)) {
    const a = await ask({
      title: `Open ${e.name}`,
      message: 'Open it as a base in CSVmax, or edit its YAML in a notepad window.',
      buttons: [
        { id: 'text', label: 'Edit as text' },
        { id: 'base', label: 'Open base', primary: true },
      ],
    })
    if (a?.button === 'text') openNotepad(e.path)
    else if (a?.button === 'base') emit('open', e.path)
    return
  }
  if (!e.folder && opensInCsvmax(e.path)) return emit('open', e.path)
  go(e.path)
}

// --- Notepads: on the page a desk of its own, a layer over the list; in a base, BaseApp's desktop (emit) ---
const notes = props.page ? createDesk() : null
const notepads = ref(null)
function openNotepad(path) {
  if (!props.page) return emit('notepad', path, writable.value)
  notepads.value?.show(path, writable.value)
}
/** A notepad saved its file: the list shows its size and time, and the file shown here its text (unless edited). */
function onNoteSaved(path) {
  reload()
  if (route.value.file === path && !fileView.value?.dirty) fileView.value?.reload()
}
defineExpose({ reload: () => remote.value && reload() })
// A table or base named in the URL (a link from elsewhere): csvmax opens it.
watch(() => route.value.file, (f) => f && opensInCsvmax(f) && emit('open', f), { immediate: true })

// --- Selection ---
const selected = ref(new Set())
const toggle = (path) => {
  const s = new Set(selected.value)
  s.has(path) ? s.delete(path) : s.add(path)
  selected.value = s
}
const allSelected = computed(() => shown.value.length > 0 && shown.value.every((e) => selected.value.has(e.path)))
const toggleAll = () => (selected.value = allSelected.value ? new Set() : new Set(shown.value.map((e) => e.path)))
const selectedEntries = computed(() => shown.value.filter((e) => selected.value.has(e.path)))
watch(() => route.value.folder, () => (selected.value = new Set()))

// --- Changing files: everything goes through the server's bulk request, a 409's conflicts offered as overwrite ---
const failureText = (e) => (e.body?.failures ? e.body.failures.map((f) => f.error).join(' ') : e.body?.results ? e.body.results.filter((r) => r.status !== 200).map((r) => r.error).join(' ') : e.message)
const describe = (list) => (list.length === 1 ? list[0].name : `${list.length} items`)
const fileCount = (list) => list.reduce((n, e) => n + (e.folder ? e.count : 1), 0)

/** Runs operations; a conflict asks whether to overwrite and runs them again if so. True when they ran. */
async function run(ops, verb) {
  if (!ops.length) return true
  try {
    await server.bulk(ops)
    return true
  } catch (e) {
    const conflicts = e.status === 409 ? (e.body?.failures ?? []).flatMap((f) => f.conflicts ?? []) : []
    if (!conflicts.length || ops.every((o) => o.overwrite)) {
      notify(`Nothing was ${verb}: ${failureText(e)}`, 'error')
      return false
    }
    const a = await ask({
      title: conflicts.length === 1 ? 'A file is already there' : `${conflicts.length} files are already there`,
      message: `Nothing was ${verb} yet. Overwrite replaces ${conflicts.length === 1 ? 'it' : 'them'} with the files you’re moving.`,
      list: conflicts,
      buttons: [{ id: 'overwrite', label: 'Overwrite', danger: true }],
    })
    if (!a) return false
    return run(ops.map((o) => (o.op === 'rename' ? { ...o, overwrite: true } : o)), verb)
  } finally {
    await reload()
  }
}

async function rename(entry) {
  const a = await ask({
    title: `Rename ${entry.folder ? 'folder' : 'file'}`,
    message: 'Type a new name, or a path such as archive/notes.md to move it as well.',
    input: entry.name,
    buttons: [{ id: 'rename', label: 'Rename', primary: true }],
  })
  if (!a?.value || a.value === entry.name) return
  const target = parentOf(entry.path) + a.value.replace(/^\/+|\/+$/g, '')
  const problem = pathProblem(target)
  if (problem) return notify(problem, 'error')
  await moveTo([{ ...entry, to: target + (entry.folder ? '/' : '') }], 'renamed')
}

/** Moves entries, each with its `to`. Folders with nothing in them yet move only here. */
async function moveTo(list, verb = 'moved') {
  list = list.filter((e) => e.to !== e.path)
  if (!list.length) return
  const ops = list.filter((e) => !e.empty).map((e) => ({ op: 'rename', from: e.path, to: e.to }))
  if (!(await run(ops, verb))) return
  editMade((f) => {
    const e = list.find((e) => e.folder && f.startsWith(e.path))
    return e ? e.to + f.slice(e.path.length) : f
  })
  for (const e of list.filter((e) => e.folder && e.empty)) made.add(e.to)
  selected.value = new Set()
  notify(`${describe(list)} ${verb}`)
  const open = route.value.file && list.find((e) => (e.folder ? route.value.file.startsWith(e.path) : e.path === route.value.file))
  if (open) go(open.to + (open.folder ? route.value.file.slice(open.path.length) : ''))
}

// Move…: csvmax's Server path picker, folders only (PathPicker's moving), for these entries.
const moving = ref(null)
function pickedFolder(target) {
  const list = moving.value
  moving.value = null
  if (target === null) return
  const dir = target ? `${server.pathKey(target)}/` : ''
  const problem = dir && pathProblem(dir.slice(0, -1))
  if (problem) return notify(problem, 'error')
  moveTo(list.map((e) => ({ ...e, to: dir + e.name + (e.folder ? '/' : '') })))
}

async function remove(list) {
  const n = fileCount(list)
  const a = await ask({
    title: `Delete ${describe(list)}?`,
    message: n ? `${n} file${n === 1 ? '' : 's'} will be deleted${keepsHistory.value ? '. Text files keep their earlier versions for 30 days (History).' : ' for good. This can’t be undone.'}` : 'The folder is empty.',
    list: list.length > 1 ? list.map((e) => e.path) : null,
    buttons: [{ id: 'delete', label: 'Delete', danger: true }],
  })
  if (!a) return
  if (!(await run(list.filter((e) => !e.empty).map((e) => ({ op: 'delete', path: e.path })), 'deleted'))) return
  editMade((f) => (list.some((e) => e.folder && f.startsWith(e.path)) ? null : f))
  selected.value = new Set()
  notify(`Deleted ${describe(list)}`)
  if (route.value.file && list.some((e) => (e.folder ? route.value.file.startsWith(e.path) : e.path === route.value.file))) go(route.value.folder)
}

async function askName(title, placeholder) {
  const a = await ask({ title, input: '', placeholder, buttons: [{ id: 'ok', label: 'Create', primary: true }] })
  if (!a?.value) return null
  const path = route.value.folder + a.value.replace(/^\/+|\/+$/g, '')
  const problem = pathProblem(path)
  if (problem) return notify(problem, 'error'), null
  return path
}
async function createFolder() {
  const path = await askName('New folder', 'Folder name')
  if (!path) return
  made.add(path + '/')
  notify(`Made ${path}/. It’s kept on the server once a file is in it.`)
}
async function createFile() {
  const path = await askName('New file', 'notes.md')
  if (!path) return
  if (byPath.value.has(path)) return notify(`${path} already exists.`, 'error')
  if (opensInCsvmax(path)) return notify('Make tables and bases in CSVmax: Open file → New file… or New base….', 'error')
  newFile.value = path
  go(path)
}
function onSaved(result) {
  if (newFile.value === result.key) newFile.value = ''
  reload()
}

// --- Uploads: files and whole folders, by picker, drag and drop or paste; one image through Add image ---
const filePicker = ref(null)
const folderPicker = ref(null)
/** Uploads [{ path, file }] (paths relative to base); images that land in a public folder open the Uploaded view. */
async function upload(items, base = route.value.folder) {
  if (!writable.value || !items.length) return
  const written = await uploadFiles(items.map((i) => ({ ...i, path: base + i.path })), (path) => byPath.value.has(path))
  if (!written.length) return
  await reload()
  const publicImages = written.filter((i) => isImagePath(i.path) && publicThrough(parentOf(i.path)))
  if (publicImages.length && links.value && addsImages.value) showUploaded(publicImages)
}
/** Opens Add image's Uploaded view with the public links of images uploaded into a public folder. */
async function showUploaded(images) {
  try {
    const found = await Promise.all(images.map((i) => server.publicLink(i.path)))
    const items = images.map((i, k) => ({ ...found[k], path: i.path, blob: i.file })).filter((i) => i.public)
    items.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }))
    if (!items.length) return
    imageFile.value = null
    uploadedImages.value = items
    imageOpen.value = true
  } catch (e) {
    notify(`Uploaded, but their public links couldn’t be read: ${e.message}`, 'error')
  }
}
// Add image (ImageDialog): Add image…, or one image dropped or pasted, which it optimizes with its own codecs; Optimize
// images is for the other uploads.
const imageFile = ref(null)
const imageOpen = ref(false)
const uploadedImages = ref(null) // opens it in its Uploaded view
function openImage(file = null) {
  imageFile.value = file
  uploadedImages.value = null
  imageOpen.value = true
}
const optimizable = (file) => /^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(file.type)
function onPicked(e, folder) {
  const items = [...e.target.files].map((file) => ({ path: folder ? file.webkitRelativePath : file.name, file }))
  e.target.value = ''
  upload(items)
}
const dragging = ref(0)
const canDrop = computed(() => writable.value && !route.value.file)
function onDragEnter(e) {
  if (canDrop.value && !imageOpen.value && e.dataTransfer?.types.includes('Files')) dragging.value++
}
function onDragLeave() {
  if (dragging.value) dragging.value--
}
async function onDrop(e) {
  if (!dragging.value) return
  dragging.value = 0
  // Entries are taken before anything is awaited: the drop's data goes away after this event.
  const dropped = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean)
  const plain = [...e.dataTransfer.files]
  // One image (not a folder) opens Add image; without entries the files are all there is.
  if (plain.length === 1 && dropped.every((d) => d.isFile) && optimizable(plain[0]) && addsImages.value) return openImage(plain[0])
  const items = dropped.length ? (await Promise.all(dropped.map((d) => entryFiles(d)))).flat() : plain.map((file) => ({ path: file.name, file }))
  upload(items)
}
// Pasted files are uploaded into the folder shown; one image (a screenshot: pasted-<time>.png) opens Add image.
function onPaste(e) {
  if (!writable.value || route.value.file || !remote.value || imageOpen.value || e.target.closest?.('input, textarea, dialog')) return
  if (!props.page && !root.value?.contains(e.target)) return
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')
  const named = (file) => (file.name && file.name !== 'image.png' ? file : new File([file], `pasted-${stamp}.${file.type.split('/')[1] || 'png'}`, { type: file.type }))
  const pasted = [...(e.clipboardData?.files ?? [])].map(named)
  if (!pasted.length) return
  e.preventDefault()
  if (pasted.length === 1 && optimizable(pasted[0]) && addsImages.value) return openImage(pasted[0])
  upload(pasted.map((file) => ({ path: file.name, file })))
}

async function download(entry) {
  try {
    const href = URL.createObjectURL(await server.readBlob(entry.path))
    Object.assign(document.createElement('a'), { href, download: entry.name }).click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  } catch (e) {
    notify(`Couldn’t download ${entry.name}: ${e.message}`, 'error')
  }
}

// History… (csvmax's HistoryDialog): a file's key while it is open.
const historyOf = ref('')
function onRestored() {
  if (historyOf.value === route.value.file) fileView.value?.reload()
  reload()
}

onMounted(async () => {
  if (props.page) addEventListener('popstate', onPopState)
  addEventListener('beforeunload', onBeforeUnload)
  addEventListener('paste', onPaste)
  addEventListener('keydown', onKeydown)
  status.value = null
  remote.value = await server.remoteFiles()
  if (!remote.value) return
  info.value = await server.serverInfo()
  await reload()
})
onUnmounted(() => {
  removeEventListener('popstate', onPopState)
  removeEventListener('beforeunload', onBeforeUnload)
  removeEventListener('paste', onPaste)
  removeEventListener('keydown', onKeydown)
})

// The page's title: Server files · host · the open file (starred while unsaved) or folder.
const title = computed(() => {
  const { file, folder } = route.value
  const last = file ? (fileView.value?.dirty ? '*' : '') + baseName(file) : folder && baseName(folder)
  return ['Server files', server.host.value, last].filter(Boolean).join(' · ')
})
watch(title, (t) => props.page && (document.title = t), { immediate: true })

const totals = computed(() => {
  if (searching.value) return `${results.value.length} result${results.value.length === 1 ? '' : 's'} on ${server.host.value}`
  const list = entries.value
  const nf = list.filter((e) => !e.folder).length
  const nd = list.length - nf
  return [nd && `${nd} folder${nd === 1 ? '' : 's'}`, `${nf} file${nf === 1 ? '' : 's'}`, formatSize(list.reduce((s, e) => s + e.size, 0))].filter(Boolean).join(' · ')
})
const dismiss = () => (status.value = null)
function disconnect() {
  if (server.viaAccess.value) return server.logOutAccess()
  server.disconnect()
  location.assign(server.homePath)
}
</script>

<template>
  <div ref="root" class="files-app" :class="{ page }" @dragenter.prevent="onDragEnter" @dragover.prevent @dragleave="onDragLeave" @drop.prevent="onDrop">
    <header v-if="page">
      <a class="back" :href="server.withLink(server.homePath)" aria-label="Back to CSVmax" title="Back to CSVmax: close Server files"><Icon name="arrow-left" /><span class="strut">&#8203;</span></a>
      <span v-if="info && !writable" class="ro" title="This key can list and read files, but not change them"><Icon name="lock" />Read-only</span>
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
      <div class="marks"><span class="sq" /><span class="ci" /><span class="tri" /></div>
    </header>

    <main v-if="remote === false" class="list-pane">
      <div class="empty">
        <p class="lead">Server files is for a remote server</p>
        <p v-if="server.connection.value?.local">This folder’s files are on this computer: open them from Open file, or in your own file manager.</p>
        <p v-else-if="server.demo.value">The demo’s files open from its picker of bases.</p>
        <p v-else-if="server.connection.value">{{ server.host.value }} doesn’t answer GET /?whoami, so CSVmax can’t manage its files here.</p>
        <p v-else>Connect to your server (CSVmax’s own, or Highland) to manage its files here.</p>
        <a :href="server.withLink(server.homePath)">Open CSVmax</a>
      </div>
    </main>

    <template v-else-if="remote">
      <nav class="bar" aria-label="Folder">
        <ol class="crumbs">
          <li><a class="root" :href="server.filesPage('')" :title="`Every file on ${server.host.value}`" @click.prevent="go('')"><Icon name="hard-drive" />Server files</a></li>
          <li v-for="c in crumbs" :key="c.path"><Icon name="chevron-right" class="sep-icon" /><a :href="server.filesPage(c.path)" @click.prevent="go(c.path)">{{ c.name }}</a></li>
          <li v-if="route.file"><Icon name="chevron-right" class="sep-icon" /><span class="mono here">{{ baseName(route.file) }}</span></li>
        </ol>
        <button v-if="route.file || route.folder" class="copy-path" :title="'Copy /' + (route.file || route.folder)" @click="copyPath">
          <Icon :name="copiedPath ? 'check' : 'copy'" /> {{ copiedPath ? 'Copied' : 'Copy path' }}
        </button>
        <div class="spacer" />
        <template v-if="!route.file">
          <label class="search">
            <Icon name="search" />
            <input ref="searchBox" v-model="query" type="search" placeholder="Search the server" :aria-label="`Search files and folders on ${server.host.value}`" spellcheck="false" autocomplete="off" />
            <kbd v-if="!query" aria-hidden="true">/</kbd>
          </label>
          <template v-if="selected.size && writable">
            <span class="count">{{ selected.size }} selected</span>
            <button @click="moving = selectedEntries"><Icon name="move" /> Move…</button>
            <button class="danger" @click="remove(selectedEntries)"><Icon name="trash" /> Delete…</button>
            <button @click="selected = new Set()">Clear</button>
          </template>
          <template v-else-if="writable">
            <button @click="createFolder"><Icon name="folder-plus" /> New folder</button>
            <button @click="createFile"><Icon name="file-plus" /> New file</button>
            <span class="div" />
            <button @click="filePicker.click()"><Icon name="upload" /> Upload files</button>
            <button @click="folderPicker.click()"><Icon name="upload" /> Upload folder</button>
            <button v-if="addsImages" class="primary" title="Optimize an image (format, quality, size) and upload it here" @click="openImage()"><Icon name="file-image" /> Add image…</button>
          </template>
          <button class="icon-only" title="Reload the list" aria-label="Reload" @click="reload"><Icon name="refresh" /></button>
        </template>
        <button v-else @click="go(route.folder)"><Icon name="chevron-left" /> Back to folder</button>
        <input ref="filePicker" type="file" multiple hidden @change="onPicked($event, false)" />
        <input ref="folderPicker" type="file" webkitdirectory hidden @change="onPicked($event, true)" />
      </nav>
      <div class="work">
        <FileView
          v-if="route.file && fileReady && !opensInCsvmax(route.file)"
          :key="route.file"
          ref="fileView"
          :path="route.file"
          :info="openInfo"
          :writable="writable"
          :history="keepsHistory"
          :links="links"
          @saved="onSaved"
          @public="reload"
          @history="historyOf = route.file"
          @rename="rename({ path: route.file, name: baseName(route.file), folder: false })"
          @delete="remove([{ path: route.file, name: baseName(route.file), folder: false }])"
        />

        <main v-else class="list-pane">
          <p v-if="fileMissing" class="empty">
            <span class="lead">No file at <span class="mono">{{ route.file }}</span></span>It may have been moved, renamed or deleted.
            <a :href="server.filesPage(route.folder)" @click.prevent="go(route.folder)">Open {{ route.folder || server.host.value }}</a>
          </p>
          <p v-else-if="listError" class="empty error"><span class="dot" />Couldn’t list the files: {{ listError }}</p>
          <div v-else-if="loaded && searching && !results.length" class="empty">
            <p class="lead">Nothing matches “{{ query.trim() }}”</p>
            <p>Names and paths anywhere on {{ server.host.value }} are searched. <a href="#" @click.prevent="clearSearch">Back to {{ route.folder ? '/' + route.folder : server.host.value }}</a> (Escape)</p>
          </div>
          <div v-else-if="loaded && !shown.length" class="empty">
            <p class="lead">{{ folderExists ? 'Nothing here yet' : 'No such folder' }}</p>
            <p v-if="writable">Drop files or folders here, or use Upload. {{ route.folder ? 'The folder is kept once a file is in it.' : '' }}</p>
            <p v-else>This server has no files {{ route.folder ? 'in this folder' : 'yet' }}.</p>
          </div>
          <table v-else-if="loaded" class="files">
            <thead>
              <tr>
                <th v-if="writable" class="pick"><input type="checkbox" :checked="allSelected" aria-label="Select all" @change="toggleAll" /></th>
                <th class="name-col">Name</th>
                <th class="num">Size</th>
                <th class="date">Modified</th>
                <th class="row-actions"><span class="sr">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="e in shown" :key="e.path" :class="{ sel: selected.has(e.path) }">
                <td v-if="writable" class="pick"><input type="checkbox" :checked="selected.has(e.path)" :aria-label="`Select ${e.name}`" @change="toggle(e.path)" /></td>
                <td class="name-col">
                  <a
                    class="entry"
                    :href="e.folder || !opensInCsvmax(e.path) ? server.filesPage(e.path) : server.pagePath(e.path)"
                    :title="e.folder || !opensInCsvmax(e.path) ? undefined : plainBase(e.path) ? `Open ${e.name} as a base, or edit it as text` : `Open ${e.name} in CSVmax`"
                    @click.prevent="searching ? openResult(e) : openEntry(e)"
                  >
                    <Icon v-if="e.folder" name="folder" class="kind folder" />
                    <FileThumb v-else-if="isImagePath(e.name)" :path="e.path" :uploaded="e.uploaded" />
                    <Icon v-else :name="fileIcon(e.name)" class="kind" />
                    <span class="entry-name">{{ e.name }}</span>
                    <Icon v-if="e.public && links" name="globe" class="globe" :title="e.via ? `Public through folder /${e.via}` : 'Public link on'" />
                    <span v-if="searching" class="where mono">/{{ parentOf(e.path) }}</span>
                    <span v-if="e.folder" class="meta">{{ e.empty ? 'empty, until a file goes in' : `${e.count} file${e.count === 1 ? '' : 's'}` }}</span>
                  </a>
                </td>
                <td class="num">{{ e.empty ? '' : formatSize(e.size) }}</td>
                <td class="date">{{ e.uploaded ? formatDate(e.uploaded) : '' }}</td>
                <td class="row-actions">
                  <button
                    v-if="!e.folder && isTextPath(e.name)"
                    class="act"
                    :title="writable ? 'Edit in a notepad window' : 'Open in a notepad window (read-only)'"
                    aria-label="Notepad"
                    @click="openNotepad(e.path)"
                  >
                    <Icon name="notepad-text" />
                  </button>
                  <button v-if="!e.folder" class="act" title="Download" aria-label="Download" @click="download(e)"><Icon name="download" /></button>
                  <button v-if="!e.folder && keepsHistory && !isImagePath(e.name)" class="act" title="History" aria-label="History" @click="historyOf = e.path"><Icon name="history" /></button>
                  <template v-if="writable">
                    <span v-if="e.folder && !e.empty && links" class="act-wrap"><PublicLink :path="e.path" compact @change="reload" /></span>
                    <span v-else-if="!e.folder && links" class="act-wrap"><PublicLink :path="e.path" compact @change="reload" /></span>
                    <button class="act" title="Rename" aria-label="Rename" @click="rename(e)"><Icon name="pencil" /></button>
                    <button class="act" title="Move" aria-label="Move" @click="moving = [e]"><Icon name="move" /></button>
                    <button class="act danger" title="Delete" aria-label="Delete" @click="remove([e])"><Icon name="trash" /></button>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="empty">Loading…</p>
        </main>
        <!-- The page's notepads: windows over the list or the file shown. -->
        <div v-if="notes" :ref="(el) => (notes.el.value = el)" class="notepad-layer">
          <Notepads ref="notepads" :desk="notes" own @saved="onNoteSaved" />
        </div>
      </div>

      <footer class="status">
        <span class="meta">{{ route.file ? route.file : totals }}</span>
        <span v-if="status" :class="status.kind === 'error' ? 'error' : 'ok'" role="status">
          <span :class="status.kind === 'error' ? 'dot' : status.kind === 'busy' ? 'ring' : 'tick'" />{{ status.text }}
          <button v-if="status.kind === 'error'" class="dismiss" aria-label="Dismiss" @click="dismiss"><Icon name="close" /></button>
        </span>
        <div class="spacer" />
        <span v-if="!writable" class="hint">Read-only key: you can open and download files.</span>
        <template v-else-if="!route.file">
          <label class="optimize" title="At most 2560 px, recompressed, location and other metadata removed">
            <input type="checkbox" :checked="optimizeOn" @change="setOptimize($event.target.checked)" /> Optimize images
          </label>
          <span class="hint">Drop files or folders anywhere to upload{{ addsImages ? '; drop or paste one image to optimize it' : '' }}</span>
        </template>
        <ServerConnect v-if="page" @disconnect="disconnect" />
      </footer>
    </template>
    <p v-else class="empty">Loading…</p>

    <div v-if="dragging" class="drop">Drop to upload into {{ route.folder || server.host.value }}</div>

    <PathPicker
      v-if="moving"
      pick="folders"
      :value="new Set(moving.map((e) => parentOf(e.path))).size === 1 ? parentOf(moving[0].path).replace(/\/$/, '') : ''"
      :moving="describe(moving)"
      :blocked="moving.filter((e) => e.folder).map((e) => e.path.slice(0, -1))"
      @done="pickedFolder"
    />
    <ImageDialog
      v-if="imageOpen"
      :file="imageFile"
      :folder="route.folder"
      :exists="(path) => byPath.has(path)"
      :via="publicThrough(route.folder)"
      :uploaded="uploadedImages"
      :links="links"
      @close="imageOpen = false"
      @uploaded="reload"
    />
    <HistoryDialog v-if="historyOf" :name="historyOf" @restored="onRestored" @close="historyOf = ''" />
    <AskDialog />
  </div>
</template>

<style scoped>
.files-app { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--bg); color: var(--ink); }
header { display: flex; align-items: flex-end; gap: 4px; min-height: 56px; padding: 16px 20px 0; border-bottom: 2px solid var(--edge); }
.spacer { flex: 1; }
/* Back to csvmax (/app): a square button as tall as the theme switch, clear of the header's rule as it is (as the
   Full screen button is in App's header). */
.back { display: flex; align-items: center; margin: 0 4px 8px 0; padding: 5px 7px; border: 1px solid var(--edge); color: var(--ink); font-size: 13px; text-decoration: none; }
.back .icon { font-size: 15px; }
.strut { width: 0; }
.back:hover { background: var(--hover); }
.ro { display: flex; align-items: center; gap: 6px; margin: 0 0 9px 6px; padding: 3px 9px; border: 1px solid var(--edge); font-size: 12.5px; font-weight: 600; }
.theme { display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 5px 10px; margin: 0 12px 8px 0; border: 1px solid var(--edge); background: transparent; color: var(--ink); }
.theme:hover { background: var(--hover); }
.bullet { width: 10px; height: 10px; border-radius: 50%; background: var(--ink); }
.marks { display: flex; gap: 6px; align-items: center; padding-bottom: 12px; }
.sq { width: 12px; height: 12px; background: var(--red); }
.ci { width: 12px; height: 12px; background: var(--blue); border-radius: 50%; }
.tri { width: 12px; height: 12px; background: var(--yellow); clip-path: polygon(50% 0, 100% 100%, 0 100%); }

.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 49px; padding: 8px 20px; border-bottom: 1px solid var(--line); background: var(--bg); }
button { font: inherit; color: var(--ink); }
.bar button { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border: none; background: transparent; white-space: nowrap; }
.bar button:hover { background: var(--hover); }
.bar button.primary { margin-left: 6px; padding: 5px 14px; font-weight: 600; background: var(--fill); color: var(--fill-ink); }
.bar button.primary:hover { background: var(--red); color: #fff; }
.bar button.danger:hover { color: var(--red); }
.bar .icon-only { padding: 5px 8px; font-size: 15px; }
.bar .copy-path { padding: 3px 8px; color: var(--muted-2); font-size: 12px; }
.bar .copy-path:hover { color: var(--ink); }
.search { position: relative; display: flex; align-items: center; margin-right: 8px; color: var(--muted-2); }
.search > .icon { position: absolute; left: 8px; pointer-events: none; }
.search input { width: 240px; padding: 5px 28px; border: 1px solid var(--edge); border-radius: 0; background: var(--surface); color: var(--ink); font: inherit; font-size: 13.5px; }
.search input::placeholder { color: var(--muted); }
.search input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.search kbd { position: absolute; right: 7px; padding: 0 5px; border: 1px solid var(--line); color: var(--muted-2); font: 11px 'JetBrains Mono', ui-monospace, monospace; pointer-events: none; }
.div { width: 1px; height: 18px; background: var(--edge); margin: 0 6px; }
.count { margin-right: 6px; padding: 3px 9px; background: var(--sel); font-weight: 600; font-size: 13px; }
.crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin: 0; padding: 0; list-style: none; font-weight: 600; }
.crumbs li { display: flex; align-items: center; gap: 2px; }
.crumbs a { padding: 3px 6px; color: var(--ink); text-decoration: none; }
.crumbs .root { display: flex; align-items: center; gap: 7px; }
.crumbs .root .icon { font-size: 17px; }
.crumbs a:hover { background: var(--hover); }
.sep-icon { color: var(--muted); }
.here { padding: 3px 6px; font-weight: 500; font-size: 13px; }

.work { position: relative; display: flex; flex: 1; flex-direction: column; min-height: 0; }
/* The page's notepad windows (Notepads): over the list or the file shown, under the bar and the status line. */
.notepad-layer { position: absolute; inset: 0; z-index: 40; overflow: hidden; isolation: isolate; pointer-events: none; }
.list-pane { position: relative; flex: 1; min-height: 0; overflow: auto; background: var(--surface); }
.files { width: 100%; border-collapse: collapse; }
.files th { position: sticky; top: 0; z-index: 1; padding: 8px 10px; border-bottom: 1px solid var(--edge); background: var(--surface); color: var(--muted-2); font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-align: left; text-transform: uppercase; }
.files td { padding: 3px 10px; border-bottom: 1px solid var(--line-soft); white-space: nowrap; }
.files tr:hover td { background: var(--hover); }
.files tr.sel td { background: var(--sel); }
.pick { width: 38px; padding-left: 20px !important; }
.pick input { accent-color: var(--blue); }
.name-col { width: 100%; max-width: 0; }
.entry { display: flex; align-items: center; gap: 10px; min-height: 36px; color: var(--ink); text-decoration: none; }
.entry:hover .entry-name { text-decoration: underline; }
.entry-name { overflow: hidden; text-overflow: ellipsis; }
.kind { width: 34px; font-size: 18px; color: var(--muted-2); }
.kind.folder { color: var(--ink); }
.kind.folder :deep(path) { fill: var(--yellow); }
.files .meta { color: var(--muted); font-size: 12px; }
.files .where { flex: none; max-width: 45%; overflow: hidden; color: var(--muted); font-size: 12px; text-overflow: ellipsis; }
.num { text-align: right !important; color: var(--muted-2); font-size: 13px; font-variant-numeric: tabular-nums; }
.date { color: var(--muted-2); font-size: 13px; }
.globe { flex: none; color: var(--blue); font-size: 14px; }
[data-theme='dark'] .globe { color: var(--link); }
.row-actions { width: 1%; padding-right: 20px !important; text-align: right !important; }
.act { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: none; background: transparent; color: var(--muted-2); opacity: 0; vertical-align: middle; }
tr:hover .act, .act:focus-visible { opacity: 1; }
.act-wrap { display: inline-flex; vertical-align: middle; opacity: 0; }
tr:hover .act-wrap, .act-wrap:focus-within, .act-wrap:has(.panel) { opacity: 1; }
.act:hover { background: color-mix(in srgb, var(--ink) 10%, transparent); color: var(--ink); }
.act.danger:hover { color: var(--red); }
@media (hover: none) { .act, .act-wrap { opacity: 1; } }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.empty { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; margin: 0; padding: 24px; color: var(--muted-2); text-align: center; }
.empty p { margin: 0; }
.empty a { color: var(--link); }
.empty .lead { margin-bottom: 4px; color: var(--ink); font-size: 18px; font-weight: 600; }
.empty.error { flex-direction: row; gap: 8px; color: var(--red); }

.status { display: flex; flex-wrap: wrap; align-items: center; column-gap: 18px; row-gap: 6px; min-height: 45px; padding: 10px 20px; border-top: 2px solid var(--edge); background: var(--bg); font-size: 13px; }
.files-app:not(.page) .status { border-top-width: 1px; border-top-color: var(--line); }
.error, .ok { display: flex; align-items: center; gap: 8px; min-width: 0; }
.error { color: var(--red); }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.tick { flex: none; width: 10px; height: 10px; background: var(--blue); border-radius: 50%; }
.ring { flex: none; width: 10px; height: 10px; border: 1.5px solid var(--muted); border-radius: 50%; }
.dismiss { display: inline-flex; padding: 2px; border: none; background: none; color: inherit; }
.meta { color: var(--muted-2); }
.hint { color: var(--muted); }
.optimize { display: flex; align-items: center; gap: 6px; color: var(--muted-2); }
.optimize input { accent-color: var(--blue); }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.drop { position: absolute; inset: 8px; z-index: 50; display: grid; place-items: center; border: 2px dashed var(--edge); background: color-mix(in srgb, var(--bg) 85%, transparent); font-size: 18px; font-weight: 600; pointer-events: none; }

@media (max-width: 760px) {
  header { padding: 12px 12px 0; }
  .theme { margin-right: 0; }
  .theme-label, .marks, .hint, .date, .div { display: none; }
  .bar, .status { padding-left: 12px; padding-right: 12px; }
}
</style>
