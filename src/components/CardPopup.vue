<script setup>
import { ref, shallowRef, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { Icon } from '../icons.js'
import { NO_FILL } from '../pickers.js'
import { Reader, loadReader } from '../reader.js'

// The rich reader (ComarkReader) is fetched with the first popup that has Markdown; until then Markdown
// fields show as their cells do.
const ComarkReader = shallowRef(Reader)

// A gallery card opened: every field of its row, each as the grid shows it and
// edited with the grid's editors (CsvTable's gallery API): typed fields with
// their pickers, chips with their dictionary, Markdown, URLs and text as their
// source in a text box; formula columns only show. A click on a value edits
// it. ← and → go to the previous and next card, Esc closes. With a Markdown
// or Long text column as the main content, it reads like a document: that column rendered
// by ComarkReader on the left (other Markdown fields are drawn by it too) (Edit switches it to its source, in a box as
// tall as the reader), the other fields beside it. The popup always fits the
// window: header and footer stay, the reader and the fields scroll each on
// their own. Other text boxes grow to fit their whole text.
// Delete card, at the bottom, deletes the row (one ⌘Z); GalleryView then
// shows the next card. App opens a table row in it too (noun 'row'): the same
// popup, stepping through the table's rows, titled "Row #N" without a Gallery.
const props = defineProps({
  api: { type: Object, required: true },
  // The row open (Tabulator's internal one), and the rows the gallery shows, in order.
  row: { type: Object, required: true },
  rows: { type: Array, required: true },
  tick: { type: Number, default: 0 },
  // { title, fields, main } as columns' fields; see GalleryView.
  settings: { type: Object, required: true },
  // What the rows are called in the header and footer: 'card' in the Gallery, 'row' from the table.
  noun: { type: String, default: 'card' },
  // A title instead of the title column's text ("Row #N"), or null.
  title: { type: String, default: null },
})
const emit = defineEmits(['go', 'delete', 'close'])

const dialog = ref(null)
const textBox = ref(null)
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
      return { ...c, text, node: text ? props.api.value(props.row, c.field) : null }
    })
})
watch(
  () => columns.value.some((c) => c.kind === 'markdown'),
  (md) => md && !ComarkReader.value && loadReader().then((r) => (ComarkReader.value = r), () => {}),
  { immediate: true }
)
const mainText = computed(() => (props.tick, main.value ? props.api.text(props.row, main.value.field) : ''))
// Where the main content's source was left: Edit on the same card goes back to that caret and scroll.
let mainPlace = null
const reader = ref(null)
let readerTop = 0
const heading = computed(() => {
  props.tick
  if (props.title !== null) return props.title
  return props.settings.title ? props.api.text(props.row, props.settings.title).split('\n')[0] : ''
})
const Noun = computed(() => props.noun[0].toUpperCase() + props.noun.slice(1))
const index = computed(() => props.rows.indexOf(props.row))

// A node from the API in its place.
const vNode = {
  mounted: (el, { value }) => el.replaceChildren(value),
  updated: (el, { value, oldValue }) => value !== oldValue && el.replaceChildren(value),
}

/** Typed and chips fields edit in the grid's own editor; others (and text with line breaks) in a text box. */
const domEditor = (c) => (c.kind === 'typed' || c.kind === 'chips') && !props.api.text(props.row, c.field).includes('\n')

async function startEdit(c, e) {
  if (c.kind === 'formula' || editing.value === c.field) return
  // A link opens itself, and a <details> section's summary opens the section (click or Enter).
  if (e?.target.closest?.('a[href], summary')) return
  if (e?.type === 'keydown') e.preventDefault()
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
    editor.input.className = 'field-input'
    slot.replaceChildren(editor.input)
    editor.focus()
  } else {
    draft.value = props.api.text(editRow, c.field)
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
  if (index.value >= 0 && next) emit('go', next)
}

function onKey(e) {
  if (e.defaultPrevented) return
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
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
    for (const el of dialog.value?.querySelectorAll('.content, .reader-body, .fields') ?? []) el.scrollTo(0, 0)
  }
)

// The width changes how a box's text wraps.
const resized = () => fit()
onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', resized)
  dialog.value?.focus({ preventScroll: true })
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', resized)
})

const setTextBox = (el) => el && (textBox.value = el)
const setSlot = (field) => (el) => (el ? slots.set(field, el) : slots.delete(field))
</script>

<template>
  <Teleport to="body">
    <div class="card-popup-backdrop" @mousedown.self="emit('close')">
      <div
        ref="dialog"
        class="card-popup"
        :class="{ reader: !!main }"
        role="dialog"
        aria-modal="true"
        :aria-label="heading || Noun"
        tabindex="-1"
      >
        <header>
          <h2 :class="{ untitled: !heading }">{{ heading || 'Untitled' }}</h2>
          <span class="pos">{{ index >= 0 ? `${(index + 1).toLocaleString()} of ${rows.length.toLocaleString()}` : 'Not shown by the filters' }}</span>
          <button class="nav" :title="`Previous ${noun} (←)`" :aria-label="`Previous ${noun}`" :disabled="index <= 0" @click="go(-1)"><Icon name="chevron-left" /></button>
          <button class="nav" :title="`Next ${noun} (→)`" :aria-label="`Next ${noun}`" :disabled="index < 0 || index >= rows.length - 1" @click="go(1)"><Icon name="chevron-right" /></button>
          <button class="close" title="Close (Esc)" aria-label="Close" @click="emit('close')"><span class="x" /></button>
        </header>
        <div class="content">
          <div class="page">
          <section v-if="main" class="main">
            <div class="main-bar">
              <span class="label">{{ main.title }}</span>
              <button
                v-if="editing === main.field"
                class="edit on"
                title="Save (⌘Enter)"
                @mousedown.prevent
                @click="finish(main.field, draft)"
              >
                Done
              </button>
              <button v-else class="edit" :title="main.kind === 'markdown' ? 'Edit the Markdown source' : 'Edit the text'" @click="startEdit(main)">Edit</button>
            </div>
            <textarea
              v-if="editing === main.field"
              :ref="setTextBox"
              v-model="draft"
              id="card-main"
              name="card-main"
              class="source"
              :class="{ mono: main.kind === 'markdown' }"
              spellcheck="false"
              v-bind="NO_FILL"
              :aria-label="main.kind === 'markdown' ? `${main.title} (Markdown)` : main.title"
              @keydown="onTextKey($event, main)"
              @blur="onTextBlur(main)"
            />
            <!-- Kept while editing, so Done comes back to where the reader was. -->
            <div v-show="editing !== main.field" ref="reader" class="reader-body">
              <div v-if="main.kind !== 'markdown' && mainText" class="plain-main">{{ mainText }}</div>
              <component :is="ComarkReader" v-else-if="mainText && ComarkReader" :source="mainText" />
              <p v-else class="reader-empty">Nothing written yet. <button class="link" @click="startEdit(main)">Write it</button></p>
            </div>
          </section>
          <dl class="fields">
            <div v-for="c in fields" :key="c.field" class="field" :class="{ editing: editing === c.field, readonly: c.kind === 'formula' }">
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
                  :tabindex="c.kind === 'formula' ? -1 : 0"
                  :title="c.kind === 'formula' ? 'Formula column: worked out, not edited' : 'Click to edit'"
                  @click="startEdit(c, $event)"
                  @keydown.enter="startEdit(c, $event)"
                >
                  <component :is="ComarkReader" v-if="c.kind === 'markdown' && c.text && ComarkReader" :source="c.text" class="field-md">
                    <div v-node="c.node" />
                  </component>
                  <div v-else-if="c.node" v-node="c.node" />
                  <span v-else class="empty">—</span>
                </div>
              </dd>
            </div>
          </dl>
          </div>
        </div>
        <footer>
          <button class="delete" :title="noun === 'card' ? `Delete this card's row (⌘Z to undo)` : 'Delete this row (⌘Z to undo)'" @click="emit('delete', row)">Delete {{ noun }}</button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* Without the row's minmax(0, 1fr), the grid's auto row grew as tall as the popup's whole content, so
   its height of 100% meant that row, and the popup was centred in it, far down the page. */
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
h2.untitled { color: var(--muted); font-style: italic; font-weight: 400; }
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
footer { flex: none; display: flex; padding: 8px 14px; border-top: 1px solid var(--line); }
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
  .main { flex: none; }
  .source { flex: none; height: max(60vh, 240px); }
  .card-popup.reader { height: auto; }
}
</style>
