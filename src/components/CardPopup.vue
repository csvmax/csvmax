<script>
// The title that stands for a row's number ("Row #N", as in the table's row-number column) instead of a column, in
// the settings as fields (App's cardSettings, Customize cards, Customize popup).
export const ROW_TITLE = '#row'
// What can be an opened card's main content and main image (Customize cards and Customize popup list these).
export const canBeMain = (c) => c.kind === 'markdown' || c.kind === 'longtext' || (c.kind === 'serverpath' && c.pick === 'markdown')
export const canBeImage = (c) => c.kind === 'url' || (c.kind === 'serverpath' && c.pick === 'images')
</script>

<script setup>
import { ref, shallowRef, computed, watch, watchEffect, nextTick, onMounted, onUnmounted, defineAsyncComponent, inject } from 'vue'
import { Icon } from '../icons.js'
import { NO_FILL } from '../pickers.js'
import { Reader, loadReader } from '../reader.js'
import { connection, listFiles, readFile, readValue, writeFile, pickPath, pathKey, pathValues, firstValue, isUrlValue, keyProblem, isMarkdownKey } from '../server.js'
import MainImage from './MainImage.vue'
import WindowControls from './WindowControls.vue'
import WindowEdges from './WindowEdges.vue'
import { escCloses } from '../windows.js'

// A Server path field's files under its chip, fetched with the first popup that has one.
const PathPreview = defineAsyncComponent(() => import('./PathPreview.vue'))

// The rich reader (ComarkReader) is fetched with the first popup that has Markdown; until then Markdown
// fields show as their cells do.
const ComarkReader = shallowRef(Reader)

// A gallery card opened: every field of its row, each as the grid shows it and
// edited with the grid's editors (CsvTable's gallery API): typed fields with
// their pickers, chips with their options, Markdown, URLs and text as their
// source in a text box; formula columns only show. A click on a value edits
// it. ← and → go to the previous and next card, Esc closes. With a Markdown
// or Long text column as the main content, it reads like a document: that column rendered
// by ComarkReader on the left (other Markdown fields are drawn by it too) (Edit switches it to its source, in a box as
// tall as the reader), the other fields beside it. The popup always fits the
// window: header and footer stay, the reader and the fields scroll each on
// their own. Other text boxes grow to fit their whole text.
// Delete card, at the bottom, deletes the row (one ⌘Z); GalleryView then
// shows the next card. App opens a table row in it too (noun 'row'): the same
// popup, stepping through the table's rows. Its title is the title column's text, or "Row #N" (the row-number
// column's N) with Row number as the title or an empty one. Customize popup, at the bottom right, picks the
// title, main content and main image: one setting with Customize cards, for the table's row popup too, each
// change one ⌘Z ('customize' with { title | main | image: a field, ROW_TITLE or null }, App's setCard).
// A Server path field picks its path in the path picker and shows the file under its chip (PathPreview). A
// Server path column to Markdown files as the main content shows the file it names: Edit edits that file, and
// Done writes it to the server once, after checking it wasn't changed there meanwhile (else asking: reload
// theirs, overwrite, or save mine as a copy, which the cell then names). A main image (Customize cards) tops the
// fields sidebar, or without main content has a sidebar of its own; a click opens it full size.
// Customize popup's Size and Zoom are the popup's own (not the table's or the Gallery's text size): small is
// the popup's normal width, medium wider and large nearly the whole window, each shrinking to fit the window;
// zoom scales everything in it (CSS zoom on the header, content and footer).
const props = defineProps({
  api: { type: Object, required: true },
  // The row open (Tabulator's internal one), and the rows the gallery shows, in order.
  row: { type: Object, required: true },
  rows: { type: Array, required: true },
  tick: { type: Number, default: 0 },
  // { title, fields, main, image } as columns' fields (title may be ROW_TITLE); see GalleryView.
  settings: { type: Object, required: true },
  // What the rows are called in the header and footer: 'card' in the Gallery, 'row' from the table.
  noun: { type: String, default: 'card' },
  // { size: 'small' | 'medium' | 'large', zoom, zooms: the zoom steps }, App's for every file: Customize popup's
  // Size and Zoom ('display' with { size } or { zoom }).
  display: { type: Object, required: true },
  // In a base, the table the row is in: the title reads "Authors · Terry Pratchett".
  context: { type: String, default: '' },
  // Popups stacked on this one (a linked row opened from it, BaseApp's rowStack): a covered popup moves up and
  // shrinks a little per layer, peeking out behind the top one, and takes no clicks or keys.
  depth: { type: Number, default: 0 },
  // Opened on top of another popup.
  stacked: Boolean,
  // On a base's desktop (BaseApp, windows.js): the row's window, by its key there. It is moved by its header,
  // resized by its edges, comes to the front when clicked, and leaves the page usable around it; Esc closes it
  // only when pressed in it. owner: its table's key, for App's ⌘Z there.
  windowKey: { type: String, default: '' },
  owner: { type: String, default: '' },
})
const emit = defineEmits(['go', 'delete', 'close', 'customize', 'display'])

const dialog = ref(null)
const textBox = ref(null)
/** A press on the header, not on its buttons: the window moves with the pointer. */
function onBarDown(e) {
  if (props.windowKey && !e.target.closest('button, a, input, select, textarea')) desk.grab(e, props.windowKey)
}
// The field being edited, the row it is on, and a text box's text.
const editing = ref(null)
let editRow = null
const draft = ref('')
let cancelled = false
// Field → the element a typed or chips editor goes into.
const slots = new Map()

const columns = computed(() => (props.tick, props.api.columns()))
const main = computed(() => columns.value.find((c) => c.field === props.settings.main) ?? null)
const fields = computed(() => {
  props.tick
  return columns.value
    .filter((c) => c !== main.value)
    .map((c) => {
      const text = props.api.text(props.row, c.field)
      return { ...c, text, node: props.api.shows(props.row, c.field) ? props.api.value(props.row, c.field, Infinity, true) : null }
    })
})
watch(
  () => columns.value.some((c) => c.kind === 'markdown' || c.kind === 'serverpath'),
  (md) => md && !ComarkReader.value && loadReader().then((r) => (ComarkReader.value = r), () => {}),
  { immediate: true }
)
const mainText = computed(() => (props.tick, main.value ? props.api.text(props.row, main.value.field) : ''))
const image = computed(() => columns.value.find((c) => c.field === props.settings.image) ?? null)
const imageText = computed(() => (props.tick, image.value ? props.api.text(props.row, image.value.field) : ''))
// An image open full size over the popup (its address), or ''.
const full = ref('')
const desk = inject('desk', null)
/** The window's size when it opens: as the popup's Size would draw it, wider with main content or a main image. */
function windowSize() {
  const k = { small: 1, medium: 1.2, large: 1.45 }[props.display.size] ?? 1
  return { w: (main.value ? 1040 : image.value ? 880 : 600) * k, h: (main.value ? 720 : 640) * k }
}
watch(
  () => props.windowKey,
  (key) => key && desk?.open(key, windowSize()),
  { immediate: true, flush: 'sync' }
)

// --- The main content as a server file -------------------------------------
const mainIsFile = computed(() => main.value?.kind === 'serverpath')
// The first file when the cell has several.
const mainKey = computed(() => (mainIsFile.value ? firstValue(mainText.value) : ''))
// The file the main content names: { key, state, text, entry, error }. state: 'none' (no path), 'notmd' (a path
// not ending in .md, never read), 'offline', 'loading', 'ok', 'missing' or 'error'; entry its { size, uploaded } as read (null while missing), which the
// check before a save compares with the server's.
const file = ref(null)
let fileRun = 0
async function loadFile() {
  const n = ++fileRun
  const key = mainKey.value
  const set = (f) => n === fileRun && (file.value = { key, text: '', entry: null, error: '', ...f })
  if (!mainIsFile.value) return (file.value = null)
  if (!key) return set({ state: 'none' })
  if (!isMarkdownKey(key)) return set({ state: 'notmd' })
  if (isUrlValue(key)) {
    // A public URL: read without the token, and not edited here (it names no path to write to).
    set({ state: 'loading' })
    try {
      return set({ state: 'ok', text: await readValue(key), url: true })
    } catch (e) {
      return set({ state: e.status === 404 ? 'missing' : 'error', error: e.message, url: true })
    }
  }
  if (!connection.value) return set({ state: 'offline' })
  set({ state: 'loading' })
  try {
    // The list first: the text read after it is never older than the entry.
    const entry = (await listFiles()).find((f) => f.key === key) ?? null
    if (!entry) return set({ state: 'missing' })
    set({ state: 'ok', entry, text: await readFile(key) })
  } catch (e) {
    set({ state: e.status === 404 ? 'missing' : 'error', error: e.message })
  }
}
watch([mainKey, mainIsFile, connection], loadFile, { immediate: true })
// While the file is edited: why the last save failed, a save under way, and the server's newer entry when it
// changed there too ({ entry, copy: the copy's path while saving mine as a copy, or null }).
const fileError = ref('')
const fileSaving = ref(false)
const fileConflict = ref(null)
const editingFile = computed(() => mainIsFile.value && editing.value === main.value.field)

/** Done on the file: write it if it changed, unless the server's copy changed since it was read (then ask). */
async function saveFile(force = false) {
  const f = file.value
  if (!f || fileSaving.value) return
  fileError.value = ''
  if (f.entry && draft.value === f.text) return closeFile()
  fileSaving.value = true
  try {
    if (!force) {
      const entry = (await listFiles()).find((x) => x.key === f.key) ?? null
      const same = f.entry ? entry?.size === f.entry.size && entry?.uploaded === f.entry.uploaded : !entry
      if (!same) return void (fileConflict.value = { entry, copy: null })
    }
    const info = await writeFile(f.key, draft.value)
    file.value = { ...f, state: 'ok', text: draft.value, entry: info, error: '' }
    fileConflict.value = null
    closeFile()
  } catch (e) {
    fileError.value = `Not saved: ${e.message}.`
  } finally {
    fileSaving.value = false
  }
}
/** Leave the file's editor (saved, or given up), back to where the reader was. */
function closeFile() {
  const t = textBox.value
  if (t) mainPlace = { row: editRow, field: main.value.field, start: t.selectionStart, end: t.selectionEnd, scroll: t.scrollTop }
  editing.value = null
  fileError.value = ''
  fileConflict.value = null
  nextTick(() => reader.value && (reader.value.scrollTop = readerTop))
  refocus()
}
async function reloadTheirs() {
  await loadFile()
  closeFile()
}
function startCopy() {
  const [, dir = '', base = '', ext = ''] = file.value.key.match(/^(?:(.*)\/)?(.*?)(\.[^./]*)?$/) ?? []
  fileConflict.value = { ...fileConflict.value, copy: `${dir ? `${dir}/` : ''}${base} copy${ext || '.md'}` }
}
/** Save mine as a copy: my text goes to a new file, and the cell names it from now on (one ⌘Z in the table). */
async function saveCopy() {
  const key = pathKey(fileConflict.value.copy)
  fileError.value = keyProblem(key)
  if (fileError.value) return
  fileSaving.value = true
  try {
    if ((await listFiles()).some((f) => f.key === key)) return void (fileError.value = `${key} already exists. Pick another name.`)
    const info = await writeFile(key, draft.value)
    file.value = { key, state: 'ok', text: draft.value, entry: info, error: '' }
    // In place of the first file, the others kept.
    props.api.edit(editRow, main.value.field, [key, ...pathValues(props.api.text(editRow, main.value.field)).slice(1)].join('\n'))
    closeFile()
  } catch (e) {
    fileError.value = `Not saved: ${e.message}.`
  } finally {
    fileSaving.value = false
  }
}
/** Before leaving the card or the popup with the file edited and not saved: ask. */
const leaveFile = () =>
  !editingFile.value || draft.value === file.value?.text || confirm(`Discard your changes to ${file.value.key}? They aren’t saved to the server.`)
function close() {
  if (leaveFile()) emit('close')
}

/** A Server path field (or the main content's path): picked in the path picker, then written as a table edit. */
async function pickFor(c) {
  const row = props.row
  const start = props.api.text(row, c.field)
  const text = await pickPath(start, props.api.pathOptions(c.field))
  if (text !== null && text !== start) props.api.edit(row, c.field, text)
  refocus()
}
// Where the main content's source was left: Edit on the same card goes back to that caret and scroll.
let mainPlace = null
const reader = ref(null)
let readerTop = 0
const heading = computed(() => {
  props.tick
  const t = props.settings.title
  const text = t && t !== ROW_TITLE ? props.api.text(props.row, t).split('\n')[0].trim() : ''
  const n = props.api.position(props.row)
  return text || (n ? `Row #${n}` : Noun.value)
})
// The window's bar, for when it is minimized.
watchEffect(() => props.windowKey && desk?.label(props.windowKey, props.context ? `${props.context} · ${heading.value}` : heading.value, 'notebook'))

// --- Customize popup ---------------------------------------------------------
const customizing = ref(false)
const customizer = ref(null)
const label = (c) => c.title || `Column ${columns.value.indexOf(c) + 1}`
const mainColumns = computed(() => columns.value.filter(canBeMain))
const imageColumns = computed(() => columns.value.filter(canBeImage))
// Esc closes the menu (not the popup); ⌘Z and ⌘Y undo and redo here too, a pick in a list included.
function onCustomizeKey(e) {
  if (e.key === 'Escape') {
    if (!customizing.value) return
    e.preventDefault()
    e.stopPropagation()
    customizing.value = false
    customizer.value?.querySelector('.customize-btn')?.focus()
    return
  }
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return
  const k = e.key.toLowerCase()
  if (k === 'z') e.shiftKey ? props.api.redo() : props.api.undo()
  else if (k === 'y') props.api.redo()
  else return
  e.preventDefault()
}
const SIZES = [
  { id: 'small', label: 'Small' },
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
]
/** One zoom step smaller (-1) or larger (1), or back to 100% (0). */
function setZoom(step) {
  const zooms = props.display.zooms
  const i = zooms.indexOf(props.display.zoom)
  emit('display', { zoom: step === 0 ? 1 : zooms[Math.min(Math.max(i + step, 0), zooms.length - 1)] })
}
const customizeOutside = (e) => customizer.value && !customizer.value.contains(e.target) && (customizing.value = false)
const Noun = computed(() => props.noun[0].toUpperCase() + props.noun.slice(1))
const index = computed(() => props.rows.indexOf(props.row))

// A node from the API in its place.
const vNode = {
  mounted: (el, { value }) => el.replaceChildren(value),
  updated: (el, { value, oldValue }) => value !== oldValue && el.replaceChildren(value),
}

/** Typed and chips fields edit in the grid's own editor; others (and text with line breaks) in a text box. */
// Formula and Auto-number fields only show: csvmax writes them. So does a link field outside its base (fixed).
const fixed = (c) => c.kind === 'formula' || c.kind === 'autonumber' || c.fixed

// A link field's values are one per line: its picker takes them all.
const domEditor = (c) => c.kind === 'link' || ((c.kind === 'typed' || c.kind === 'chips') && !props.api.text(props.row, c.field).includes('\n'))

/**
 * A Checkbox or Rating field: a click on its box toggles it, a click on a star rates (the same star again clears it);
 * with the field focused, Space or Enter toggles and 0–9 rate. Written at once, no editor.
 */
function markKey(c, e) {
  if (fixed(c) || e.metaKey || e.ctrlKey || e.altKey) return
  if (c.kind === 'checkbox' && (e.key === ' ' || e.key === 'Enter')) props.api.mark(props.row, c.field, null)
  else if (c.kind === 'rating' && /^[0-9]$/.test(e.key)) props.api.mark(props.row, c.field, Number(e.key), false)
  else return
  e.preventDefault()
  e.stopPropagation()
}

async function startEdit(c, e) {
  if (fixed(c) || editing.value === c.field) return
  if (c.kind === 'checkbox' || c.kind === 'rating') {
    if (e?.type === 'keydown') return markKey(c, e)
    const star = e?.target.closest?.('.star')
    if (c.kind === 'rating' && star) props.api.mark(props.row, c.field, Number(star.dataset.star))
    // The box, or anywhere on the line: the box is small, and the field holds nothing else.
    else if (c.kind === 'checkbox') props.api.mark(props.row, c.field, null)
    return
  }
  // A link opens itself, and a <details> section's summary opens the section (click or Enter).
  if (e?.target.closest?.('a[href], summary')) return
  if (e?.type === 'keydown') e.preventDefault()
  if (c.kind === 'serverpath' && c !== main.value) return pickFor(c)
  if (c === main.value && file.value?.url) return
  editing.value = c.field
  editRow = props.row
  cancelled = false
  if (c === main.value) readerTop = reader.value?.scrollTop ?? 0
  await nextTick()
  if (domEditor(c)) {
    const slot = slots.get(c.field)
    const editor = props.api.editor(editRow, c.field, {
      anchor: slot,
      save: (text) => finish(c.field, text),
      cancel: () => finish(c.field, null),
    })
    editor.input.classList.add('field-input')
    slot.replaceChildren(editor.input)
    editor.focus()
  } else {
    draft.value = c === main.value && mainIsFile.value ? file.value?.text ?? '' : props.api.text(editRow, c.field)
    await nextTick()
    const t = textBox.value
    if (!t) return
    if (c === main.value) {
      const place = mainPlace?.row === editRow && mainPlace.field === c.field ? mainPlace : { start: 0, end: 0, scroll: 0 }
      t.focus({ preventScroll: true })
      t.setSelectionRange(place.start, place.end)
      t.scrollTop = place.scroll
    } else {
      t.focus()
      t.setSelectionRange(draft.value.length, draft.value.length)
      fit()
    }
  }
}

function finish(field, text) {
  if (editing.value !== field) return
  // The main content's file is written by Done (⌘Enter) only; Esc gives up.
  if (field === main.value?.field && mainIsFile.value) return text === null ? closeFile() : saveFile()
  const row = editRow
  if (field === main.value?.field && textBox.value) {
    const t = textBox.value
    mainPlace = { row, field, start: t.selectionStart, end: t.selectionEnd, scroll: t.scrollTop }
  }
  editing.value = null
  if (text !== null && text !== props.api.text(row, field)) props.api.edit(row, field, text)
  if (field === main.value?.field) nextTick(() => reader.value && (reader.value.scrollTop = readerTop))
  refocus()
}

/** Keys come back to the popup for ← and →, unless the focus moved on to something else in it. */
function refocus() {
  setTimeout(() => {
    const a = document.activeElement
    if (!a || a === document.body || !a.isConnected) dialog.value?.focus({ preventScroll: true })
  })
}

// A text box: Enter saves (Shift+Enter or Alt+Enter for a line break); in Markdown Enter is a line break
// and ⌘Enter or Ctrl+Enter saves. Esc gives up, leaving the field: blur saves.
function onTextKey(e, c) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    cancelled = true
    finish(c.field, null)
    return
  }
  if (e.key !== 'Enter') return
  // Markdown and the main content take Enter as a line break; Text always saves on Enter (it is one line).
  const md = c.kind === 'markdown' || c === main.value
  const line = c.kind === 'text' || c.kind === 'email'
  if (md ? e.metaKey || e.ctrlKey : line || (!e.shiftKey && !e.altKey)) {
    e.preventDefault()
    finish(c.field, draft.value)
  } else if (!md && e.altKey) {
    e.preventDefault()
    textBox.value.setRangeText('\n', textBox.value.selectionStart, textBox.value.selectionEnd, 'end')
    draft.value = textBox.value.value
    fit()
  }
}
function onTextBlur(c) {
  // The file stays in its editor until Done or Esc: nothing is written on the way.
  if (c === main.value && mainIsFile.value) return
  if (!cancelled) finish(c.field, draft.value)
}
/** A field's text box as tall as its text, borders included, so it never scrolls inside (the main content's fills the reader instead). */
function fit() {
  const t = textBox.value
  if (!t?.isConnected || t.classList.contains('source')) return
  const page = t.closest('.fields, .content')
  const keep = page?.scrollTop
  t.style.height = 'auto'
  t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`
  if (page) page.scrollTop = keep
}

function go(step) {
  const next = props.rows[index.value + step]
  if (index.value >= 0 && next && leaveFile()) emit('go', next)
}

function onKey(e) {
  if (e.defaultPrevented || props.depth) return
  // A window: only the keys pressed in it, and Esc only when nothing in it took it.
  if (props.windowKey) {
    if (!dialog.value?.contains(e.target)) return
    if (e.key === 'Escape' && !full.value && !escCloses(e)) return
  }
  if (full.value) {
    if (e.key === 'Escape') {
      e.preventDefault()
      full.value = ''
    }
    return
  }
  if (e.target.closest?.('input, textarea, select, [contenteditable], dialog')) return
  if (e.key === 'Escape') {
    e.preventDefault()
    close()
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    go(e.key === 'ArrowLeft' ? -1 : 1)
  }
}

// Another card: its fields start out shown, not edited.
watch(
  () => props.row,
  () => {
    editing.value = null
    fileError.value = ''
    fileConflict.value = null
    full.value = ''
    for (const el of dialog.value?.querySelectorAll('.content, .reader-body, .fields') ?? []) el.scrollTo(0, 0)
  }
)

// Uncovered again (the popup on it closed): the keys come back here.
watch(
  () => props.depth,
  (d) => !d && nextTick(() => dialog.value?.focus({ preventScroll: true }))
)

// The width changes how a box's text wraps.
const resized = () => fit()
onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', resized)
  document.addEventListener('pointerdown', customizeOutside)
  dialog.value?.focus({ preventScroll: true })
})
onUnmounted(() => {
  if (props.windowKey) desk?.close(props.windowKey)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', resized)
  document.removeEventListener('pointerdown', customizeOutside)
})

const setTextBox = (el) => el && (textBox.value = el)
const setSlot = (field) => (el) => (el ? slots.set(field, el) : slots.delete(field))
</script>

<template>
  <Teleport :to="windowKey ? desk.el.value : 'body'">
    <div class="card-popup-backdrop" :class="{ stacked, 'in-stack': stacked || depth > 0, windowed: !!windowKey }" :inert="depth > 0" @mousedown.self="close">
      <div
        ref="dialog"
        class="card-popup"
        :class="[`size-${display.size}`, { reader: !!main, 'with-image': !main && !!image, window: !!windowKey, front: windowKey && desk.front(windowKey) }]"
        :style="{ '--pz': display.zoom, transform: depth ? `translateY(${-36 * depth}px) scale(${1 - 0.06 * depth})` : '', ...(windowKey ? desk.style(windowKey) : {}) }"
        role="dialog"
        :aria-modal="windowKey ? undefined : 'true'"
        :aria-label="heading"
        :data-owner="owner || undefined"
        :data-win="windowKey || undefined"
        tabindex="-1"
        @pointerdown.capture="windowKey && desk.raise(windowKey)"
        @focusin="windowKey && desk.raise(windowKey)"
      >
        <WindowEdges v-if="windowKey" :win-key="windowKey" />
        <header @pointerdown="onBarDown">
          <h2><template v-if="context"><span class="context">{{ context }}</span> · </template>{{ heading }}</h2>
          <span class="pos">{{ index >= 0 ? `${(index + 1).toLocaleString()} of ${rows.length.toLocaleString()}` : 'Not shown by the filters' }}</span>
          <button class="nav" :title="`Previous ${noun} (←)`" :aria-label="`Previous ${noun}`" :disabled="index <= 0" @click="go(-1)"><Icon name="chevron-left" /></button>
          <button class="nav" :title="`Next ${noun} (→)`" :aria-label="`Next ${noun}`" :disabled="index < 0 || index >= rows.length - 1" @click="go(1)"><Icon name="chevron-right" /></button>
          <WindowControls v-if="windowKey" :win-key="windowKey" :size="[32, 30]" />
          <button class="close" title="Close (Esc)" aria-label="Close" @click="close"><span class="x" /></button>
        </header>
        <div class="content">
          <div class="page">
          <aside v-if="!main && image" class="image-side">
            <MainImage :kind="image.kind" :value="imageText" @open="(src) => (full = src)" />
          </aside>
          <section v-if="main" class="main">
            <div class="main-bar">
              <span class="label">{{ main.title }}</span>
              <button
                v-if="mainIsFile"
                class="file-path mono"
                :title="mainKey ? `${mainKey} — pick another file` : 'Pick a Markdown file'"
                :disabled="editing === main.field"
                @click="pickFor(main)"
              >
                {{ mainKey || 'Pick a file…' }}
              </button>
              <button
                v-if="editing === main.field"
                class="edit on"
                title="Save"
                :disabled="fileSaving"
                @mousedown.prevent
                @click="finish(main.field, draft)"
              >
                {{ fileSaving ? 'Saving…' : 'Done' }}
              </button>
              <button
                v-else
                class="edit"
                :title="file?.url ? 'A public URL is read here, not edited: edit the file on the server' : mainIsFile ? 'Edit the Markdown file; Done saves it to the server' : main.kind === 'markdown' ? 'Edit the Markdown source' : 'Edit the text'"
                :disabled="mainIsFile && (file?.url || !['ok', 'missing'].includes(file?.state))"
                @click="startEdit(main)"
              >
                Edit
              </button>
            </div>
            <div v-if="editingFile && (fileError || fileConflict)" class="file-note" role="alert">
              <template v-if="fileConflict">
                <p>
                  <span class="mono">{{ file.key }}</span>
                  {{ fileConflict.entry ? 'was saved from somewhere else since it was read here.' : 'is gone from the server since it was read here.' }}
                  Your text is still here.
                </p>
                <div v-if="fileConflict.copy !== null" class="copy">
                  <input v-model="fileConflict.copy" v-bind="NO_FILL" name="file-copy" class="mono" aria-label="Path of the copy" spellcheck="false" @keydown.enter.prevent="saveCopy" />
                  <button :disabled="fileSaving" @click="fileConflict.copy = null">Back</button>
                  <button class="primary" :disabled="fileSaving" @click="saveCopy">Save copy</button>
                </div>
                <div v-else class="choices">
                  <button :disabled="fileSaving" @click="reloadTheirs">Reload theirs (discard my edits)</button>
                  <button :disabled="fileSaving" @click="saveFile(true)">Overwrite with mine</button>
                  <button class="primary" :disabled="fileSaving" @click="startCopy">Save mine as a copy…</button>
                </div>
              </template>
              <p v-if="fileError" class="bad"><span class="dot" />{{ fileError }}</p>
            </div>
            <textarea
              v-if="editing === main.field"
              :ref="setTextBox"
              v-model="draft"
              id="card-main"
              name="card-main"
              class="source"
              :class="{ mono: main.kind === 'markdown' || mainIsFile }"
              spellcheck="false"
              v-bind="NO_FILL"
              :aria-label="main.kind === 'markdown' || mainIsFile ? `${main.title} (Markdown)` : main.title"
              @keydown="onTextKey($event, main)"
              @blur="onTextBlur(main)"
            />
            <!-- Kept while editing, so Done comes back to where the reader was. -->
            <div v-show="editing !== main.field" ref="reader" class="reader-body">
              <template v-if="mainIsFile">
                <p v-if="file?.state === 'none'" class="reader-empty">No file picked. <button class="link" @click="pickFor(main)">Pick a Markdown file</button></p>
                <p v-else-if="file?.state === 'notmd'" class="reader-empty">
                  <span class="mono">{{ file.key }}</span> isn’t a Markdown file: only a path ending in .md shows here.
                  <button class="link" @click="pickFor(main)">Pick a Markdown file</button>
                </p>
                <p v-else-if="file?.state === 'offline'" class="reader-empty">Connect a folder or server to read <span class="mono">{{ file.key }}</span>.</p>
                <p v-else-if="file?.state === 'loading'" class="reader-empty">Loading <span class="mono">{{ file.key }}</span>…</p>
                <p v-else-if="file?.state === 'missing'" class="flag">
                  <span class="dot" />Missing: <span class="mono">{{ file.key }}</span> isn’t on the server.
                  <button v-if="!file.url" class="link" @click="startEdit(main)">Write it</button>
                </p>
                <p v-else-if="file?.state === 'error'" class="flag"><span class="dot" />Couldn’t read {{ file.key }}: {{ file.error }}.</p>
                <component :is="ComarkReader" v-else-if="file?.text && ComarkReader" :source="file.text" />
                <p v-else class="reader-empty">Nothing written yet. <button class="link" @click="startEdit(main)">Write it</button></p>
              </template>
              <div v-else-if="main.kind !== 'markdown' && mainText" class="plain-main">{{ mainText }}</div>
              <component :is="ComarkReader" v-else-if="mainText && ComarkReader" :source="mainText" />
              <p v-else class="reader-empty">Nothing written yet. <button class="link" @click="startEdit(main)">Write it</button></p>
            </div>
          </section>
          <div class="fields">
          <MainImage v-if="main && image" class="top-image" :kind="image.kind" :value="imageText" @open="(src) => (full = src)" />
          <dl>
            <div v-for="c in fields" :key="c.field" class="field" :class="{ editing: editing === c.field, readonly: fixed(c) }">
              <dt>
                <span v-if="c.kind === 'formula'" class="formula-mark" title="Formula column">ƒ</span>{{ c.title || 'Untitled' }}
                <span v-if="!c.visible" class="hidden-mark" title="Hidden in the table (Columns menu)">hidden in table</span>
              </dt>
              <dd>
                <template v-if="editing === c.field">
                  <div v-if="domEditor(c)" :ref="setSlot(c.field)" class="slot" />
                  <textarea
                    v-else
                    :ref="setTextBox"
                    v-model="draft"
                    :id="`card-field-${c.field}`"
                    name="card-field"
                    class="field-input"
                    :class="{ mono: c.kind === 'markdown' }"
                    rows="1"
                    spellcheck="false"
                    v-bind="NO_FILL"
                    :aria-label="c.title"
                    @input="fit"
                    @keydown="onTextKey($event, c)"
                    @blur="onTextBlur(c)"
                  />
                  <span v-if="c.kind === 'markdown'" class="tip">Markdown · ⌘Enter saves · Esc cancels</span>
                </template>
                <div
                  v-else
                  class="value"
                  :tabindex="fixed(c) ? -1 : 0"
                  :class="{ mark: c.kind === 'checkbox' || c.kind === 'rating' }"
                  :title="c.kind === 'button' ? 'Button column: worked out, not edited' : c.kind === 'formula' ? 'Formula column: worked out, not edited' : c.kind === 'autonumber' ? 'Auto-number: given when the row is added, not edited' : c.kind === 'checkbox' ? 'Click, Space or Enter to toggle' : c.kind === 'rating' ? 'Click a star, or press 1–9; 0 clears' : 'Click to edit'"
                  @click="startEdit(c, $event)"
                  @keydown.enter="startEdit(c, $event)"
                  @keydown="(c.kind === 'checkbox' || c.kind === 'rating') && $event.key !== 'Enter' && markKey(c, $event)"
                >
                  <component :is="ComarkReader" v-if="c.kind === 'markdown' && c.text && ComarkReader" :source="c.text" class="field-md">
                    <div v-node="c.node" />
                  </component>
                  <div v-else-if="c.node" v-node="c.node" />
                  <span v-else class="empty">—</span>
                  <!-- Not the main image's own field, the image being on top already, unless it has several files. -->
                  <PathPreview v-if="c.kind === 'serverpath' && c.text.trim() && (c.field !== image?.field || pathValues(c.text).length > 1)" :path="c.text" :pick="c.pick" @open="(src) => (full = src)" />
                </div>
              </dd>
            </div>
          </dl>
          </div>
          </div>
        </div>
        <div v-if="full" class="full-image" title="Close (Esc)" @click="full = ''">
          <img :src="full" alt="" referrerpolicy="no-referrer" />
        </div>
        <footer>
          <button class="delete" :title="noun === 'card' ? `Delete this card's row (⌘Z to undo)` : 'Delete this row (⌘Z to undo)'" @click="emit('delete', row)">Delete {{ noun }}</button>
          <div ref="customizer" class="customizer" @keydown="onCustomizeKey">
            <button
              class="customize-btn"
              :class="{ on: customizing }"
              aria-haspopup="dialog"
              :aria-expanded="customizing"
              title="Choose the title, main content, main image, size and zoom, for the Gallery and the table's row popup"
              @click="customizing = !customizing"
            >
              Customize popup<span class="caret" />
            </button>
            <div v-if="customizing" class="customize-menu" role="dialog" aria-label="Customize popup">
              <label class="pick">
                <span>Title</span>
                <select :value="settings.title ?? ROW_TITLE" v-bind="NO_FILL" @change="emit('customize', { title: $event.target.value })">
                  <option :value="ROW_TITLE">Row number</option>
                  <option v-for="c in columns" :key="c.field" :value="c.field">{{ label(c) }}</option>
                </select>
              </label>
              <label class="pick" :title="mainColumns.length ? '' : 'Make a column Markdown, Long text, or Server path to Markdown files (Edit field…) to use it here'">
                <span>Main content</span>
                <select :value="settings.main ?? ''" v-bind="NO_FILL" :disabled="!mainColumns.length" @change="emit('customize', { main: $event.target.value || null })">
                  <option value="">None</option>
                  <option v-for="c in mainColumns" :key="c.field" :value="c.field">{{ label(c) }}</option>
                </select>
              </label>
              <label class="pick" :title="imageColumns.length ? '' : 'Make a column URL, or Server path to images (Edit field…), to use it here'">
                <span>Main image</span>
                <select :value="settings.image ?? ''" v-bind="NO_FILL" :disabled="!imageColumns.length" @change="emit('customize', { image: $event.target.value || null })">
                  <option value="">None</option>
                  <option v-for="c in imageColumns" :key="c.field" :value="c.field">{{ label(c) }}</option>
                </select>
              </label>
              <div class="pick">
                <span>Size</span>
                <div class="sizes" role="radiogroup" aria-label="Popup size">
                  <button
                    v-for="z in SIZES"
                    :key="z.id"
                    role="radio"
                    :aria-checked="display.size === z.id"
                    :aria-label="`${z.label} popup`"
                    :title="`${z.label} popup`"
                    :class="{ on: display.size === z.id }"
                    @click="emit('display', { size: z.id })"
                  >
                    {{ z.label[0] }}
                  </button>
                </div>
              </div>
              <div class="pick">
                <span>Zoom</span>
                <div class="zoom" role="group" aria-label="Popup zoom">
                  <button title="Smaller" aria-label="Smaller" :disabled="display.zoom === display.zooms[0]" @click="setZoom(-1)"><span class="minus" /></button>
                  <button class="level" title="Reset to 100%" @click="setZoom(0)">{{ Math.round(display.zoom * 100) }}%</button>
                  <button title="Larger" aria-label="Larger" :disabled="display.zoom === display.zooms.at(-1)" @click="setZoom(1)"><span class="plus" /></button>
                </div>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* Without the row's minmax(0, 1fr), the grid's auto row grew as tall as the popup's whole content, so
   its height of 100% meant that row, and the popup was centered in it, far down the page. */
.card-popup-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9000;
  display: grid;
  /* A row as tall as the window, so the popup's max-height of 100% holds and it scrolls inside. */
  grid-template-rows: minmax(0, 1fr);
  /* The same across: an auto column would grow to a wide table or diagram and push the popup off the right. */
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  padding: 24px;
  background: color-mix(in srgb, var(--bg) 60%, transparent);
}
.card-popup-backdrop .card-popup { transition: transform 0.15s ease; transform-origin: top center; }
/* Popups in a stack line up at the top, so each covered one peeks out above the one on it. */
.card-popup-backdrop.in-stack { place-items: start center; padding-top: 72px; }
/* A popup on another one: its lighter backdrop dims the ones under it, a little more per layer (they add up). */
.card-popup-backdrop.stacked { background: color-mix(in srgb, var(--bg) 35%, transparent); }
/* A window on a base's desktop: no backdrop, placed by the desk (inline left, top, width, height, z-index). */
.card-popup-backdrop.windowed { display: contents; }
.context { color: var(--muted-2); }
.card-popup {
  display: flex;
  flex-direction: column;
  width: min(640px, 100%);
  max-height: min(820px, 100%);
  min-height: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  outline: none;
}
.card-popup.reader { width: min(1180px, 100%); height: min(820px, 100%); }
.card-popup.with-image { width: min(980px, 100%); }
/* Size: small is the widths above; medium wider; large nearly the whole window. Each fits the window. */
.card-popup.size-medium { width: min(960px, 100%); max-height: min(960px, 100%); }
.card-popup.size-medium.with-image { width: min(1180px, 100%); }
.card-popup.size-medium.reader { width: min(1320px, 100%); height: min(960px, 100%); }
/* Never smaller than medium, where 92% of the window is less than it. */
.card-popup.size-large { width: min(max(92vw, 1320px), 100%); height: min(max(92vh, 960px), 100%); max-height: none; }
/* A window on a base's desktop (windowKey): its box is the desk's, its header the title bar it is moved by. */
.card-popup.window {
  position: absolute;
  max-width: none;
  max-height: none;
  border-color: var(--win-back);
  box-shadow: var(--win-shadow-back);
}
.card-popup.window.front { border-color: var(--win-front); box-shadow: var(--win-shadow-front); }
.card-popup.window > header { cursor: move; touch-action: none; user-select: none; }
.card-popup.window:not(.front) h2 { color: var(--muted-2); }
/* Zoom: everything in the popup, not its frame (its size is the Size's). */
.card-popup > :is(header, .content, footer) { zoom: var(--pz, 1); }
/* Without main content, the main image in a sidebar of its own on the left; with it, on top of the fields. */
.image-side {
  flex: 0 0 340px;
  min-width: 0;
  padding: 16px 20px;
  border-right: 1px solid var(--line);
  background: var(--bg);
}
.top-image { margin: 8px 0 4px; }
.fields dl { margin: 0; }
/* An image open full size over the popup; a click or Esc closes it. */
.full-image {
  position: fixed;
  inset: 0;
  z-index: 9100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: color-mix(in srgb, #000 78%, transparent);
  cursor: zoom-out;
}
.full-image img { max-width: 100%; max-height: 100%; object-fit: contain; }
.file-path {
  flex: 1;
  min-width: 0;
  margin: 0 12px;
  padding: 2px 6px;
  overflow: hidden;
  border: 1px solid transparent;
  background: none;
  color: var(--muted-2);
  font-size: 12px;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.file-path:hover:not(:disabled) { border-color: var(--line); color: var(--ink); }
.file-note { flex: none; display: flex; flex-direction: column; gap: 8px; margin: 0 24px 10px; padding: 10px 12px; border: 1px solid var(--edge); border-left: 4px solid var(--red); background: var(--bg); font-size: 13px; }
.file-note p { margin: 0; }
.file-note .choices, .file-note .copy { display: flex; flex-wrap: wrap; gap: 8px; }
.file-note .copy input { flex: 1; min-width: 200px; padding: 4px 8px; border: 1px solid var(--edge); border-radius: 0; background: var(--surface); color: var(--ink); }
.file-note button { padding: 4px 12px; border: 1px solid var(--edge); background: transparent; white-space: nowrap; }
.file-note button:hover:not(:disabled) { background: var(--hover); }
.file-note button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.file-note button:disabled, .edit:disabled { opacity: 0.6; cursor: default; }
.bad, .flag { display: flex; align-items: baseline; gap: 8px; margin: 0; color: color-mix(in srgb, var(--red) 80%, var(--ink)); }
.flag { flex-wrap: wrap; }
.dot { flex: none; width: 9px; height: 9px; background: var(--red); }
header {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 12px 12px 20px;
  border-bottom: 1px solid var(--line);
}
h2 {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 18px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pos { margin-right: 6px; color: var(--muted-2); font-size: 13px; white-space: nowrap; }
header button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--line);
  background: transparent;
  font-size: 18px;
  line-height: 1;
}
header button:hover:not(:disabled) { background: var(--hover); border-color: var(--edge); }
header button:disabled { color: var(--muted); cursor: default; }
header .close { border: none; }
.win-controls + .close { margin-left: -6px; }
.x { position: relative; width: 12px; height: 12px; }
.x::before, .x::after {
  content: '';
  position: absolute;
  inset: 5px -1px;
  background: currentColor;
  transform: rotate(45deg);
}
.x::after { transform: rotate(-45deg); }
/* Between the header and the footer. Without main content it scrolls; with it, the reader and the fields
   beside it scroll each on their own. */
.content { flex: 1; min-height: 0; overflow: auto; }
.page { display: flex; min-height: 100%; }
.reader .content { overflow: hidden; }
.reader .page { height: 100%; }
.reader .fields { overflow: auto; }
.fields {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 8px 20px 20px;
}
.reader .fields {
  flex: 0 0 340px;
  border-left: 1px solid var(--line);
  background: var(--bg);
}
.field { padding: 8px 0; }
.field + .field { border-top: 1px solid var(--line-soft); }
dt {
  display: flex;
  align-items: baseline;
  gap: 2px;
  margin-bottom: 4px;
  color: var(--muted-2);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.formula-mark { margin-right: 4px; color: var(--blue); font-family: Georgia, serif; font-style: italic; text-transform: none; }
[data-theme='dark'] .formula-mark { color: #8fb0ef; }
.hidden-mark { margin-left: 6px; padding: 0 4px; border: 1px solid var(--line); font-weight: 400; letter-spacing: 0; text-transform: none; }
dd { margin: 0; font-size: 14px; }
.value {
  min-height: 26px;
  padding: 3px 6px;
  margin: 0 -6px;
  border: 1px solid transparent;
  cursor: text;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.value:hover { border-color: var(--line); }
.value:focus-visible { outline: 2px solid var(--blue); outline-offset: -2px; }
.value.mark { cursor: default; }
.readonly .value { cursor: default; }
.readonly .value:hover { border-color: transparent; }
.empty { color: var(--muted); }
/* A Markdown field: the document's own spacing, not the box's kept line breaks. */
.value .field-md { white-space: normal; }
.field-input,
.slot :deep(.field-input) {
  display: block;
  width: calc(100% + 12px);
  margin: 0 -6px;
  padding: 3px 6px;
  border: 1px solid var(--blue);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  line-height: 1.45;
  resize: none;
  outline: none;
}
.slot :deep(.field-input.cell-invalid) { background: var(--invalid); }
/* A chips field's editor shows its chips; its popup is on <body>. */
.slot :deep(.chip-face) { display: flex; min-height: calc(1.45em + 8px); }
textarea.field-input { overflow: hidden; }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
.tip { display: block; margin-top: 3px; color: var(--muted); font-size: 11.5px; }

.main { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; }
.main-bar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 24px 6px;
}
.main-bar .label { color: var(--muted-2); font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
.edit {
  padding: 4px 14px;
  border: 1px solid var(--edge);
  background: transparent;
  font-weight: 600;
}
.edit:hover { background: var(--hover); }
.edit.on { background: var(--fill); color: var(--fill-ink); }
.reader-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 4px 24px 28px;
  font-size: 15px;
  line-height: 1.6;
}
/* The source fills the reader's place, down to the footer; long text scrolls inside it. */
.source {
  display: block;
  flex: 1;
  min-height: 0;
  overflow: auto;
  margin: 0 24px 24px;
  padding: 10px 12px;
  border: 1px solid var(--blue);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
  line-height: 1.55;
  resize: none;
  outline: none;
}
footer { flex: none; display: flex; align-items: center; justify-content: space-between; padding: 8px 14px; border-top: 1px solid var(--line); }
/* Customize popup: its button at the bottom right, the menu opening upwards from it. */
.customizer { position: relative; }
.customize-btn { display: flex; align-items: center; gap: 8px; padding: 4px 10px; border: 1px solid var(--line); background: transparent; font-size: 13px; }
.customize-btn:hover, .customize-btn.on { background: var(--hover); border-color: var(--edge); }
.caret { width: 9px; height: 7px; background: currentColor; clip-path: polygon(0 0, 100% 0, 50% 100%); }
.customize-menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 6px);
  z-index: 2;
  display: flex;
  flex-direction: column;
  width: 300px;
  padding: 8px 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  font-size: 13px;
}
.pick { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 4px 14px; }
.pick > span { font-weight: 600; white-space: nowrap; }
.pick select { min-width: 0; max-width: 160px; padding: 4px 6px; border: 1px solid var(--edge); border-radius: 0; background: var(--surface); color: var(--ink); font: inherit; }
.pick select:disabled { opacity: 0.5; }
.sizes, .zoom { display: flex; border: 1px solid var(--edge); }
:is(.sizes, .zoom) button { display: grid; place-items: center; min-width: 30px; height: 26px; padding: 0 7px; border: none; background: transparent; font-size: 12px; font-weight: 600; }
:is(.sizes, .zoom) button + button { border-left: 1px solid var(--line); }
:is(.sizes, .zoom) button:hover:not(:disabled) { background: var(--hover); }
.sizes button.on, .sizes button.on:hover { background: var(--fill); color: var(--fill-ink); }
.zoom .level { min-width: 52px; font-weight: 400; border-right: 1px solid var(--line); }
.zoom button:disabled { color: var(--muted); cursor: default; }
.minus, .plus { position: relative; width: 10px; height: 10px; }
.minus::before, .plus::before, .plus::after { content: ''; position: absolute; inset: 4px 0; background: currentColor; }
.plus::after { inset: 0 4px; }
.delete { padding: 4px 6px; border: none; background: none; color: var(--red); font-size: 13px; font-weight: 600; }
.delete:hover { background: color-mix(in srgb, var(--red) 10%, transparent); }
.reader-empty { margin: 0; color: var(--muted-2); }
/* Long text as the main content: its line breaks kept, in reading width. */
.plain-main { max-width: 72ch; font-size: 15px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.link { padding: 0; border: none; background: none; color: var(--link); text-decoration: underline; }

/* Narrow: the fields go under the reader and the two scroll as one page. */
@media (max-width: 760px) {
  .page { flex-direction: column; }
  .reader .content { overflow: auto; }
  .reader .page { height: auto; }
  .reader :is(.fields, .reader-body) { flex: none; overflow: visible; }
  .reader .fields { border-left: none; border-top: 1px solid var(--line); }
  .image-side { flex: none; border-right: none; border-bottom: 1px solid var(--line); }
  .main { flex: none; }
  .source { flex: none; height: max(60vh, 240px); }
  .card-popup.reader { height: auto; }
}
</style>
