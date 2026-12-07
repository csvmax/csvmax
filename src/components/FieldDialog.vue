<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import FormatFields from './FormatFields.vue'
import ChipFields from './ChipFields.vue'
import FormulaFields from './FormulaFields.vue'
import ButtonFields from './ButtonFields.vue'
import { TYPES, LINK_TYPES, ROLLUPS, ROLLUP_NUMBERS, PATH_PICKS, describe, defaultEntry, kindOf, showChoices, typeLabel } from '../types.js'
import { NO_FILL } from '../pickers.js'
import { pickPath, connection } from '../server.js'
import { Icon } from '../icons.js'

// Field settings: everything about a column in one dialog. Its name on top (focused and selected, so a
// double-click on a header and typing renames it), the field types by family on the left, and the picked
// type's settings on the right: a value type's format with what applying it does to the cells, a Chips
// column's options, a formula. Changing a column to or from Formula asks first. Saving emits
// { name, entry, edit }: entry the column's type (types.js columnType, null for Text), edit the cell changes
// renaming or taking out chips options makes, as confirmed.
const props = defineProps({
  name: { type: String, default: '' },
  // The type picked first: the column's own, or one suggested for it (Review suggestions); null for Text.
  entry: { type: Object, default: null },
  // The column's type now, null for Text (and for a new formula column).
  current: { type: Object, default: null },
  // A new formula column, not yet in the table.
  isNew: { type: Boolean, default: false },
  // Without a header row a file column's name is its letter.
  renamable: { type: Boolean, default: true },
  // Names other columns have.
  taken: { type: Array, default: () => [] },
  // Settings a value type starts with for this column's cells, by type (FormatFields starts).
  starts: { type: Object, default: () => ({}) },
  // How many of the column's cells have text, for the Data → Formula question.
  filled: { type: Number, default: 0 },
  // How many paths in the column aren't public URLs yet, for the Store public URLs question.
  privatePaths: { type: Number, default: 0 },
  // A value type → what applying it would do: { changed, failed, samples: [[from, to]], bad }, or null; for
  // Auto-number also { problems (why it can't be one), more, filled (empty cells it numbers), first, next }.
  preview: { type: Function, required: true },
  // Chips: multi → [[value, cells]] most used first; multi → the options it starts with ([{ name, color }]: its own,
  // then values cells hold that aren't options yet); (values, multi) → cells holding them; whether lists are likely.
  counts: { type: Function, required: true },
  chipOptions: { type: Function, required: true },
  usage: { type: Function, required: true },
  multiGuess: { type: Boolean, default: false },
  // Formula: column names to click, the AI prompt, refs, whether formula.js is in, its preview and examples.
  formulaNames: { type: Array, default: () => [] },
  formulaPrompt: { type: Function, required: true },
  refer: { type: Function, required: true },
  formulaReady: { type: Boolean, default: false },
  previewFormula: { type: Function, required: true },
  // formula → [[value, count]]: the chips its results give, for its Chips format (CsvTable formulaChips).
  formulaChips: { type: Function, required: true },
  examples: { type: Function, required: true },
  // Button: (entry) → its first rows' buttons (CsvTable previewButton), and the base's apps it can open (null outside a base).
  previewButton: { type: Function, required: true },
  buttonApps: { type: Array, default: null },
  // In a base's CSVY table (CsvTable linkInfo), else null and no Link, Lookup or Rollup: { me (this table), tables
  // (the others a link can name), columnsOf(table), links ([{ field, table }]: this table's link columns), first
  // (the column is the first, which names the rows), preview(table) → { count, samples }: rows a link creates there }.
  linkInfo: { type: Object, default: null },
})
const emit = defineEmits(['save', 'close', 'load-formulas'])

const dialog = ref(null)
const nameInput = ref(null)
const chipPanel = ref(null)
const formulaPanel = ref(null)
const buttonPanel = ref(null)
const name = ref(props.name)
const kind = ref(props.entry?.type ?? 'text')
// The value type picked, with its format; FormatFields keeps one per type while switching.
const valueEntry = ref(kindOf(props.entry) ? props.entry : null)
const isValue = (type) => !!kindOf({ type })
const sidebar = computed({
  get: () => (isValue(kind.value) ? valueEntry.value : { type: kind.value }),
  set: (v) => {
    kind.value = v.type
    if (isValue(v.type)) valueEntry.value = v
    if (v.type === 'formula' || v.type === 'button') emit('load-formulas')
  },
})
const start = (type) => (props.entry?.type === type ? props.entry : props.current?.type === type ? props.current : null)
const chipStart = start('chips') ?? { ...defaultEntry('chips'), multi: props.multiGuess }
const formulaStart = start('formula') ?? defaultEntry('formula')
const buttonStart = start('button') ?? defaultEntry('button')
// The types offered: Link, Lookup and Rollup only in a base's CSVY table.
// A new Link, Lookup or Rollup column ("+") picks among those three.
const types =
  props.isNew ? TYPES.filter((t) => LINK_TYPES.includes(t.value)) : props.linkInfo ? TYPES : TYPES.filter((t) => !LINK_TYPES.includes(t.value))
// A new column from "+" is a formula (its formula alone) or one of the link types (with the list).
const newFormula = props.isNew && props.entry?.type === 'formula'
// A new Button column: its settings alone, as a new formula column.
const newButton = props.isNew && props.entry?.type === 'button'

// Link: the other table and the paired column there (named after this table, its rows). Lookup and Rollup: the link
// column, the other table's column read through it, and a rollup's function.
const linkStart = start('link') ?? defaultEntry('link')
const linkTable = ref(linkStart.table || props.linkInfo?.tables[0] || '')
const linkField = ref(linkStart.field || props.linkInfo?.me || '')
// Bumped once the other table's grid is built (prepare: a table not linked yet isn't), so its rows and columns are known.
const builtTick = ref(0)
watch(
  () => kind.value === 'link' && linkTable.value,
  async (t) => {
    if (t && props.linkInfo && (await props.linkInfo.prepare(t))) builtTick.value++
  },
  { immediate: true }
)
const linkPreview = computed(() => (builtTick.value, kind.value === 'link' && linkTable.value && props.current?.type !== 'link' ? props.linkInfo.preview(linkTable.value) : null))
const readStart = start('lookup') ?? start('rollup') ?? defaultEntry('rollup')
const readLink = ref(readStart.link || props.linkInfo?.links[0]?.field || '')
const readField = ref(readStart.field || '')
const readFn = ref(start('rollup')?.fn ?? 'count')
// A rollup's Show decimals, for its numbers (Sum, Average, Min, Max): null shows them all.
const readShow = ref(start('rollup')?.showDecimals ?? null)
/** A rollup's entry as picked: Show decimals only when set, and only for its numbers. */
const rollupEntry = () => ({
  type: 'rollup',
  link: readLink.value,
  field: readFn.value === 'count' ? '' : readField.value,
  fn: readFn.value,
  after: null,
  ...(readShow.value !== null && ROLLUP_NUMBERS.includes(readFn.value) ? { showDecimals: readShow.value } : {}),
})
const readColumns = computed(() => {
  const l = props.linkInfo?.links.find((x) => x.field === readLink.value)
  return l ? props.linkInfo.columnsOf(l.table) : []
})
const linkProblem = computed(() => {
  const info = props.linkInfo
  if (!info) return ''
  if (kind.value === 'link') {
    if (info.first) return 'The first column names this table’s rows, so it can’t be a link. Pick another column.'
    if (!info.tables.length) return 'A link names rows of another CSVY table of this base, and it has none yet. Add one in Edit details.'
    if (!linkField.value.trim()) return `Name the column in ${linkTable.value} that links back.`
    builtTick.value
    const taken = props.current?.type === 'link' && props.current.table === linkTable.value ? [] : info.columnsOf(linkTable.value)
    if (taken.includes(linkField.value.trim())) return `${linkTable.value} already has a column “${linkField.value.trim()}”. Pick another name.`
  }
  if (kind.value === 'lookup' || kind.value === 'rollup') {
    if (!info.links.length) return 'Lookups and rollups read through a link column of this table, and it has none yet. Make one first.'
    if ((kind.value === 'lookup' || readFn.value !== 'count') && !readField.value) return 'Pick the column to read.'
  }
  return ''
})
// Server path: which files its picker offers.
const pathStart = start('serverpath') ?? defaultEntry('serverpath')
const pathPick = ref(pathStart.pick)
// Several paths per cell, one per line; and public URLs instead of paths.
const pathMulti = ref(pathStart.multi)
const pathPublic = ref(pathStart.public)
// Where the uploader (UploadDialog) opens for this column ('' for the cell's or the column's folder), and whether editing a
// cell opens it instead of the picker.
const uploadFolder = ref(pathStart.uploadFolder)
const uploadFirst = ref(pathStart.uploadFirst)
/** Upload folder's Pick…: the path picker, folders only. */
async function pickUploadFolder() {
  const picked = await pickPath(uploadFolder.value, { pick: 'folders' })
  if (picked !== null) uploadFolder.value = picked
}

const wasFormula = computed(() => props.current?.type === 'formula' || props.current?.type === 'button' || props.isNew)
const result = computed(() => (isValue(kind.value) && !wasFormula.value ? props.preview(valueEntry.value) : null))
// Making a column Auto-number needs every filled cell a whole number, each in one row; a formula column's
// results go through Number first.
const toAuto = computed(() => kind.value === 'autonumber' && props.current?.type !== 'autonumber')
const refused = computed(
  () => (toAuto.value && (wasFormula.value || !!result.value?.problems.length)) || !!linkProblem.value || (kind.value === 'chips' && !!chipPanel.value?.problem) || (kind.value === 'formula' && !!formulaPanel.value?.problem) || (kind.value === 'button' && !!buttonPanel.value?.problem)
)
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

const nameError = computed(() => {
  if (!props.renamable) return ''
  if (!name.value.trim() && (kind.value === 'formula' || kind.value === 'button' || props.isNew)) return 'Give the column a name.'
  if (name.value !== props.name && props.taken.includes(name.value)) return 'Another column has this name.'
  return ''
})

// What the text types do, in a line or two.
const ABOUT = {
  text: 'One line of text: Enter saves. Line breaks a cell already has are kept, and show as spaces.',
  longtext: 'Text over several lines: Shift+Enter starts a new line, and it wraps in Medium and Tall rows. It can be an opened card’s main content in the Gallery.',
  markdown: 'Cells are Markdown, shown rendered: bold, links, lists, headings; tables, code and diagrams as chips. Shift+Enter starts a new line. It can be an opened card’s main content.',
  url: 'Cells show as links that open in a new tab: web addresses (a bare example.com gets https://) and email addresses. Text that isn’t one is marked.',
  email: 'Cells are email addresses, shown as mailto: links. Text that isn’t one address is marked.',
  button: 'A button in each row, worked out like a formula and not in the file: it opens the row’s URL in a new tab, or (in a base) one of its apps for the row.',
  checkbox: 'A box to tick. A click on it, Space or Enter toggles it; cells are written in the style below, and a blank cell is unchecked. True / false, yes / no, 1 / 0, x and ✓ are read in any style.',
  rating: 'Stars, written as a whole number from 1 to the most below (blank for none). Click a star to set it and the same star again to clear it; keys 1–9 set the selected cells, 0 or Delete clears them.',
  autonumber: 'Whole numbers CSVmax writes: each new row gets the column’s largest number + 1 (1 when it has none). Cells can’t be edited; to change them, make the column a Number again.',
  link: 'Rows of another table of this base, by its first column, one per line. Its column there links back: a link made or removed on one side is on both.',
  lookup: 'The linked rows’ cells in a column of the other table, joined with commas. Worked out, not in the file.',
  rollup: 'A number or list worked out over the linked rows: Count, Sum, Average, Min, Max, or their cells as a list. Not in the file.',
  serverpath: 'A path to a file on your server, from its root (personal/books/notes/dune.md), shown as its name. Edited in a file picker or typed. A Markdown file can be an opened card’s main content, an image its main image.',
}

// The question before saving: { message, button, payload, back }, or null.
const confirming = ref(null)

function save() {
  if (nameError.value || confirming.value || refused.value) return
  let entry = null
  let edit = null
  let question = null
  if (kind.value === 'formula') entry = { type: 'formula', ...formulaPanel.value.commit() }
  else if (kind.value === 'button') entry = buttonPanel.value.commit()
  else if (kind.value === 'chips') ({ entry, edit, question } = chipPanel.value.commit())
  else if (isValue(kind.value)) entry = valueEntry.value
  else if (kind.value === 'serverpath') entry = {
      type: 'serverpath',
      pick: pathPick.value,
      multi: pathMulti.value,
      public: pathPublic.value,
      uploadFolder: uploadFolder.value.trim().replace(/^\/+|\/+$/g, ''),
      uploadFirst: uploadFirst.value,
    }
  else if (kind.value === 'link') entry = { type: 'link', table: linkTable.value, field: linkField.value.trim() }
  else if (kind.value === 'lookup') entry = { type: 'lookup', link: readLink.value, field: readField.value, after: null }
  else if (kind.value === 'rollup') entry = rollupEntry()
  else if (kind.value !== 'text') entry = { type: kind.value }
  const label = name.value || props.name || 'untitled'
  if (!props.isNew && props.current?.type !== 'formula' && kind.value === 'formula') {
    question = {
      message: `Make “${label}” a formula column? The column leaves the CSV file${props.filled ? `, with its ${plural(props.filled, 'filled cell')}` : ''}, and its cells show the formula’s results. ⌘Z brings it back.`,
      button: 'Make formula',
    }
  } else if (!props.isNew && !['formula', 'lookup', 'rollup', 'button'].includes(props.current?.type) && kind.value === 'button') {
    question = {
      message: `Make “${label}” a button column? The column leaves the CSV file${props.filled ? `, with its ${plural(props.filled, 'filled cell')}` : ''}, and its cells show a button per row. ⌘Z brings it back.`,
      button: 'Make button',
    }
  } else if ((props.current?.type === 'formula' || props.current?.type === 'button') && kind.value !== 'formula' && kind.value !== 'button') {
    question = {
      message: `Make “${label}” a ${typeLabel(kind.value)} column? Its ${props.current.type === 'button' ? 'buttons’ URLs or parameters' : 'results as shown now'} are written into the CSV file as cells you can edit, and the ${props.current.type} goes. ⌘Z brings it back.`,
      button: 'Write results',
    }
  }
  if (entry?.type === 'serverpath' && entry.public && !(props.current?.type === 'serverpath' && props.current.public) && props.privatePaths) {
    const n = plural(props.privatePaths, 'file')
    question = {
      message: `Make ${n} public? Each gets a public link on the server, and its URL replaces its path in “${label}”. Anyone with a link can open the file, without a key. ⌘Z puts the paths back, but the files stay public (turn links off on the server).`,
      button: `Make ${n} public`,
    }
  }
  const computedNow = ['formula', 'lookup', 'rollup', 'button'].includes(props.current?.type)
  if (!props.isNew && !computedNow && (kind.value === 'lookup' || kind.value === 'rollup') && props.current?.type !== 'link') {
    question = {
      message: `Make “${label}” a ${typeLabel(kind.value)} column? The column leaves the CSV file${props.filled ? `, with its ${plural(props.filled, 'filled cell')}` : ''}, and its cells are worked out through ${readLink.value}. ⌘Z brings it back.`,
      button: `Make ${typeLabel(kind.value).toLowerCase()}`,
    }
  }
  if (linkPreview.value?.count) {
    const n = plural(linkPreview.value.count, 'row')
    question = {
      message: `Make “${label}” a link to ${linkTable.value}? ${n} for values it doesn’t have yet ${linkPreview.value.count === 1 ? 'is' : 'are'} created there, and its column “${linkField.value.trim()}” links back. One ⌘Z undoes it all.`,
      button: `Create ${n} and link`,
    }
  }
  const payload = { name: props.renamable ? name.value : props.name, entry, edit }
  if (question) {
    // alt: a second answer, saving its own edit (Keep cells: an option renamed in the list only).
    confirming.value = { ...question, payload, alt: question.alt ? { button: question.alt.button, payload: { ...payload, edit: question.alt.edit } } : null }
    return
  }
  finish(payload)
}

function finish(payload) {
  emit('save', payload)
  dialog.value.close()
}

// Changed anything: typed, picked, or clicked a button among the settings (a type, Add value, a column name to put in).
const touched = ref(false)
function clicked(e) {
  if (e.target.closest('button') && !e.target.closest('.foot')) touched.value = true
}

/** A click outside or Esc: closes, after asking when something was changed; a second one closes. */
function askClose(e) {
  if (!touched.value || confirming.value?.discard) return dialog.value.close()
  e.preventDefault()
  confirming.value = { message: 'Discard your changes to this column?', button: 'Discard', discard: true }
}

function cancelQuestion() {
  confirming.value?.back?.()
  confirming.value = null
}

onMounted(async () => {
  dialog.value.showModal()
  if (kind.value === 'formula' || kind.value === 'button') emit('load-formulas')
  await nextTick()
  // A new formula column starts in its formula; showModal() put the focus on the first field.
  if (newFormula) dialog.value.querySelector('#formula-text')?.focus()
  else if (newButton) dialog.value.querySelector('.button-fields input, .button-fields textarea')?.focus()
  else if (props.renamable) {
    nameInput.value.focus()
    nameInput.value.select()
  } else dialog.value.querySelector('.type-list button.on')?.focus()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="field-dialog"
    aria-labelledby="field-dialog-title"
    @close="emit('close')"
    @cancel="askClose"
    @pointerdown.self="askClose"
  >
    <form method="dialog" @submit.prevent="save" @input="touched = true" @change="touched = true" @click="clicked">
      <div class="head">
        <h2 id="field-dialog-title">{{ newFormula ? 'New formula column' : newButton ? 'New button column' : isNew ? 'New column' : 'Field settings' }}</h2>
        <input
          id="field-name"
          ref="nameInput"
          v-model="name"
          v-bind="NO_FILL"
          class="name"
          name="field-name"
          spellcheck="false"
          aria-label="Field name"
          placeholder="Name"
          :disabled="!renamable"
          :title="renamable ? 'Field name' : 'Without a header row, columns are named by their letter'"
        />
      </div>
      <!-- Only the settings scroll: the name above and the buttons below stay in sight on a short screen. -->
      <div class="body">
      <p v-if="nameError" class="hint bad">{{ nameError }}</p>

      <!-- A new formula or button column has only the one type: its settings, without the type list. -->
      <ButtonFields
        v-if="newButton"
        ref="buttonPanel"
        :settings="buttonStart"
        :names="formulaNames"
        :refer="refer"
        :ready="formulaReady"
        :preview="previewButton"
        :apps="buttonApps"
        @submit="save"
      />
      <FormulaFields
        v-else-if="newFormula"
        ref="formulaPanel"
        :formula="formulaStart.formula"
        :format="formulaStart.format"
        :names="formulaNames"
        :prompt="formulaPrompt"
        :refer="refer"
        :ready="formulaReady"
        :preview="previewFormula"
        :chips="formulaChips"
        :examples="examples"
        @submit="save"
      />
      <FormatFields v-else v-model="sidebar" :types="types" :starts="starts" layout="sidebar">
        <div class="panel">
          <p v-if="ABOUT[kind]" class="about"><strong>{{ typeLabel(kind) }}</strong> · {{ ABOUT[kind] }}</p>
          <ChipFields v-if="kind === 'chips'" ref="chipPanel" :settings="chipStart" :options="chipOptions" :counts="counts" :usage="usage" />
          <ButtonFields
            v-else-if="kind === 'button'"
            ref="buttonPanel"
            :settings="buttonStart"
            :names="formulaNames"
            :refer="refer"
            :ready="formulaReady"
            :preview="previewButton"
            :apps="buttonApps"
            @submit="save"
          />
          <FormulaFields
            v-else-if="kind === 'formula'"
            ref="formulaPanel"
            :formula="formulaStart.formula"
            :format="formulaStart.format"
            :names="formulaNames"
            :prompt="formulaPrompt"
            :refer="refer"
            :ready="formulaReady"
            :preview="previewFormula"
            :chips="formulaChips"
            :examples="examples"
            @submit="save"
          />
          <div v-else-if="kind === 'serverpath'" class="picks" role="radiogroup" aria-labelledby="path-picks-title">
            <span id="path-picks-title" class="caption">Files to pick</span>
            <label v-for="p in PATH_PICKS" :key="p.value" class="pick" :class="{ on: pathPick === p.value }">
              <input v-model="pathPick" type="radio" name="path-pick" :value="p.value" />{{ p.label }}
            </label>
            <p class="muted">What the picker offers. Folders are the ones files are in. Cells can still hold any path typed by hand.</p>
            <label class="check">
              <input v-model="pathMulti" type="checkbox" name="path-multi" />
              <span><strong>Allow multiple</strong> Several files in a cell, one per line; cells show “<Icon name="paperclip" /> 3 files”, and the main image is the first.</span>
            </label>
            <!-- A local folder has no public links: hidden there, unless the column has it on, so it can be turned off. -->
            <label v-if="!connection?.local || pathPublic" class="check">
              <input v-model="pathPublic" type="checkbox" name="path-public" />
              <span>
                <strong>Store public URLs</strong> Files picked or uploaded are made public, and their public URL is written instead of the path, so
                they show without your key. Anyone with a link can open the file.
                <template v-if="current?.type === 'serverpath' && current.public && !pathPublic"> Turning it off keeps the URLs as they are.</template>
              </span>
            </label>
            <div class="upload-folder">
              <label for="upload-folder" class="caption">Upload folder</label>
              <div class="folder-row">
                <input id="upload-folder" v-model="uploadFolder" v-bind="NO_FILL" name="upload-folder" class="mono" spellcheck="false" placeholder="The cell’s folder, or the column’s" />
                <button type="button" class="pick-folder" @click="pickUploadFolder">Pick…</button>
              </div>
              <p class="muted">Where the uploader opens for this column. Empty: the folder of the cell’s first file, else the one the column’s files are in most.</p>
            </div>
            <label class="check">
              <input v-model="uploadFirst" type="checkbox" name="upload-first" />
              <span>
                <strong>Open uploader first</strong> Double-click, Enter or a click in the card popup opens the uploader in the Upload
                folder, to drop or upload a file into the cell; its “Pick or type a path” button goes back to the picker.
              </span>
            </label>
          </div>
          <div v-else-if="kind === 'link'" class="picks link-fields">
            <label class="row-field">
              <span class="caption">Rows of</span>
              <select v-model="linkTable" v-bind="NO_FILL" name="link-table" :disabled="!linkInfo.tables.length">
                <option v-for="t in linkInfo.tables" :key="t" :value="t">{{ t }}</option>
              </select>
            </label>
            <label class="row-field">
              <span class="caption">Its column that links back</span>
              <input v-model="linkField" v-bind="NO_FILL" name="link-field" spellcheck="false" :disabled="current?.type === 'link' && current.table === linkTable" />
            </label>
            <p v-if="linkProblem" class="bad"><span class="dot" />{{ linkProblem }}</p>
            <template v-else-if="linkPreview">
              <p v-if="linkPreview.count">
                Saving creates {{ plural(linkPreview.count, 'row') }} in {{ linkTable }} for values it doesn’t have yet<template v-if="linkPreview.samples.length">,
                like <span class="mono">{{ linkPreview.samples.join(', ') }}</span></template>.
              </p>
              <p v-else class="muted">Every value already names a row of {{ linkTable }}.</p>
              <p class="muted">Cells are written one value per line (a multi-select Chips column’s values too), and {{ linkTable }} gets the column “{{ linkField.trim() }}”. One ⌘Z undoes it all.</p>
            </template>
          </div>
          <div v-else-if="kind === 'lookup' || kind === 'rollup'" class="picks link-fields">
            <label class="row-field">
              <span class="caption">Through</span>
              <select v-model="readLink" v-bind="NO_FILL" name="read-link" :disabled="!linkInfo.links.length">
                <option v-for="l in linkInfo.links" :key="l.field" :value="l.field">{{ l.field }} ({{ l.table }})</option>
              </select>
            </label>
            <label v-if="kind === 'rollup'" class="row-field">
              <span class="caption">Function</span>
              <select v-model="readFn" v-bind="NO_FILL" name="read-fn">
                <option v-for="r in ROLLUPS" :key="r.value" :value="r.value">{{ r.label }}</option>
              </select>
            </label>
            <label v-if="kind === 'lookup' || readFn !== 'count'" class="row-field">
              <span class="caption">Column</span>
              <select v-model="readField" v-bind="NO_FILL" name="read-field" :disabled="!readColumns.length">
                <option value="" disabled>Pick a column</option>
                <option v-for="c in readColumns" :key="c" :value="c">{{ c }}</option>
              </select>
            </label>
            <label v-if="kind === 'rollup' && ROLLUP_NUMBERS.includes(readFn)" class="row-field">
              <span class="caption">Show decimals</span>
              <select v-model="readShow" v-bind="NO_FILL" name="read-show">
                <option :value="null">All</option>
                <option v-for="d in showChoices(null)" :key="d" :value="d">{{ d }}</option>
              </select>
            </label>
            <p v-if="kind === 'rollup' && ROLLUP_NUMBERS.includes(readFn)" class="muted">Show decimals rounds what cells show, to fewer decimals than the column it reads has.</p>
            <p v-if="linkProblem" class="bad"><span class="dot" />{{ linkProblem }}</p>
          </div>
          <p v-else-if="toAuto && wasFormula" class="effect bad">
            <span class="dot" />A formula’s results can’t become Auto-numbers here: make the column a Number first, then Auto-number.
          </p>
          <div v-else-if="toAuto && result" class="effect" aria-live="polite">
            <template v-if="result.problems.length">
              <p class="bad"><span class="dot" />Can’t make this an Auto-number column: every filled cell has to be a whole number, in one row only.</p>
              <ul class="problems">
                <li v-for="p in result.problems" :key="p">{{ p }}</li>
              </ul>
              <p v-if="result.more" class="muted">and {{ plural(result.more, 'more problem') }}</p>
            </template>
            <template v-else>
              <p v-if="result.filled">Applying numbers {{ plural(result.filled, 'empty cell') }} in file order, from {{ result.first }}.</p>
              <p v-else>Every filled cell has a whole number of its own; a new row gets {{ result.next }}.</p>
              <p v-if="result.samples.length">{{ plural(result.changed - result.filled, 'cell') }} written as plain digits:</p>
              <ul v-if="result.samples.length" class="samples mono">
                <li v-for="[from, to] in result.samples" :key="from">{{ from }} <span class="arrow">→</span> {{ to }}</li>
              </ul>
            </template>
          </div>
          <div v-else-if="isValue(kind) && result" class="effect" aria-live="polite">
            <p v-if="result.changed">Applying rewrites {{ plural(result.changed, 'cell') }} in this format.</p>
            <p v-else>Every filled cell is already in this format or can't be read.</p>
            <ul v-if="result.samples.length" class="samples mono">
              <!-- A rating of 0 and an unchecked x-style box are written blank. -->
              <li v-for="[from, to] in result.samples" :key="from">{{ from }} <span class="arrow">→</span> {{ to }}<span v-if="!to" class="arrow">blank</span></li>
            </ul>
            <p v-if="result.failed" class="bad">
              <span class="dot" />{{ plural(result.failed, 'cell') }} can't be read safely: left as {{ result.failed === 1 ? 'it is' : 'they are' }} and marked,
              like <span class="mono">{{ result.bad.join(', ') }}</span>.
            </p>
          </div>
          <p v-if="!isNew && current && current.type !== kind && current.type !== 'formula' && kind !== 'formula'" class="muted">
            Now {{ describe(current) }}.
          </p>
        </div>
      </FormatFields>

      <p class="note">The file holds the cells' text. The field type decides how cells are edited, shown, checked, sorted and read by formulas and SQL; it is kept with the view (in this browser, and in CSVY files).</p>
      </div>

      <div class="foot">
        <div v-if="confirming" class="confirm" role="alertdialog" aria-live="assertive">
          <p>{{ confirming.message }}</p>
          <div class="actions">
            <button type="button" @click="cancelQuestion">{{ confirming.payload ? 'Cancel' : 'Keep editing' }}</button>
            <button v-if="confirming.alt" type="button" @click="finish(confirming.alt.payload)">{{ confirming.alt.button }}</button>
            <button type="button" class="primary" @click="confirming.payload ? finish(confirming.payload) : dialog.close()">{{ confirming.button }}</button>
          </div>
        </div>
        <div v-else class="actions">
          <button type="button" @click="dialog.close()">Cancel</button>
          <button type="submit" class="primary" :disabled="!!nameError || refused">{{ isNew ? 'Insert' : 'Save' }}</button>
        </div>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.field-dialog {
  width: min(820px, calc(100vw - 32px));
  overflow: hidden;
  max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px);
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.field-dialog::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
/* The dialog's height less its border: the body takes what the head and foot leave, and scrolls. */
form { display: flex; flex-direction: column; max-height: calc(100vh - 36px); max-height: calc(100dvh - 36px); }
.head { display: flex; flex: none; align-items: center; gap: 14px; padding: 16px 18px 10px; }
.body { display: flex; flex-direction: column; gap: 10px; min-height: 0; overflow-y: auto; padding: 0 18px 10px; }
.foot { flex: none; padding: 12px 18px 18px; border-top: 1px solid var(--line); }
h2 { flex: none; margin: 0; font-size: 16px; font-weight: 600; }
.name {
  flex: 1;
  min-width: 0;
  padding: 5px 8px;
  border: 1px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
}
.name:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.name:disabled { color: var(--muted-2); background: var(--bg); }
.hint { margin: 0; font-size: 12.5px; }
.panel { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.about { margin: 0; color: var(--muted-2); font-size: 13px; }
.about strong { color: var(--ink); font-weight: 600; }
.effect { display: flex; flex-direction: column; gap: 4px; min-height: 40px; padding-top: 10px; border-top: 1px solid var(--line); font-size: 13px; }
.effect p { margin: 0; }
.samples { margin: 0; padding: 0; list-style: none; color: var(--ink); font-size: 12px; }
.samples li { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.problems { margin: 0; padding-left: 17px; color: var(--ink); font-size: 12.5px; }
.arrow { color: var(--muted); }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.bad { color: color-mix(in srgb, var(--red) 80%, var(--ink)); }
.dot { display: inline-block; width: 9px; height: 9px; margin-right: 8px; background: var(--red); }
.muted { margin: 0; color: var(--muted-2); font-size: 12.5px; }
.note { margin: 0; color: var(--muted); font-size: 12.5px; }
button { border: none; background: transparent; color: var(--ink); }
.actions { display: flex; justify-content: flex-end; gap: 8px; }
.actions button { padding: 6px 16px; border: 1px solid var(--edge); }
.actions button:hover:not(:disabled) { background: var(--hover); }
.actions button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions button.primary:hover:not(:disabled) { background: var(--red); border-color: var(--red); color: #fff; }
.actions button:disabled { opacity: 0.5; cursor: default; }
.picks { display: flex; flex-direction: column; gap: 4px; padding-top: 10px; border-top: 1px solid var(--line); }
.picks .caption { margin-bottom: 2px; font-size: 13px; font-weight: 600; }
.pick { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border: 1px solid transparent; font-size: 13px; cursor: pointer; }
.pick.on { border-color: var(--edge); background: var(--hover); }
.pick input { margin: 0; accent-color: var(--blue); }
.picks .muted { margin-top: 4px; }
.check { display: flex; align-items: flex-start; gap: 8px; margin-top: 6px; padding: 6px 8px; border: 1px solid var(--line); font-size: 13px; line-height: 1.4; cursor: pointer; }
.check input { margin: 3px 0 0; accent-color: var(--blue); }
.check strong { margin-right: 4px; }
.row-field { display: flex; align-items: center; gap: 10px; font-size: 13px; }
.row-field .caption { flex: 0 0 170px; margin: 0; font-weight: 600; }
.row-field select, .row-field input { flex: 1; min-width: 0; padding: 5px 8px; border: 1px solid var(--edge); background: var(--surface); color: var(--ink); font-size: 13px; }
.row-field input:focus, .row-field select:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.link-fields { gap: 8px; }
.link-fields p { margin: 0; font-size: 13px; }
.upload-folder { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
.folder-row { display: flex; gap: 6px; }
.folder-row input { flex: 1; min-width: 0; padding: 5px 8px; border: 1px solid var(--edge); background: var(--surface); color: var(--ink); font-size: 12.5px; }
.folder-row input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.pick-folder { padding: 4px 12px; border: 1px solid var(--edge); }
.pick-folder:hover { background: var(--hover); }
.upload-folder .muted { margin-top: 0; }
.confirm {
  padding: 10px 12px;
  border: 1px solid var(--edge);
  border-left: 4px solid var(--red);
  background: var(--bg);
  font-size: 13px;
}
.confirm p { margin: 0; }
.confirm .actions { margin-top: 10px; }
</style>
