<script setup>
import { ref, computed, onMounted } from 'vue'
import BaseIcon from './BaseIcon.vue'
import ServerPathDialog from './ServerPathDialog.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import { NO_FILL } from '../pickers.js'
import { pickPath, pathValues, isCsvy, writeFile, readFile, demo, DEMO_OFF } from '../server.js'
import { parse } from '../csv.js'
import { Icon } from '../icons.js'
import { ICON_COLORS, BACKGROUNDS, searchIcons, loadIcons, iconNodes, isIcon, hexColor, darkBackground } from '../base-icons.js'
import { tableNameProblem, nameFromPath } from '../base.js'
import { writeCsvy, splitFrontMatter } from '../csvy.js'

// Edit details…: everything in the base file. Its name, icon (a suggested one, or any Lucide icon found by search),
// the icon's color and the page's background (a palette, or any #rrggbb; the dark theme's are worked out), and its
// tables: each a name and a CSVY file on the server, added and changed with the path picker or created here
// (New table…), reordered and taken out. Save writes the base file (action) and closes; what goes wrong shows here.
const props = defineProps({
  base: { type: Object, required: true },
  // [{ id, name, path }]
  tables: { type: Array, required: true },
  baseKey: { type: String, required: true },
  // async ({ name, icon, iconColor, background, tables }): saves; throws saying why not.
  action: { type: Function, required: true },
  // An encrypted base: its tables are inside its file. Add tables… copies CSVY files from the server into it, New
  // table… makes an empty one there (a table to add is { id: null, path: '', from: its server file or none }).
  sealed: Boolean,
})
const emit = defineEmits(['close'])

const dialog = ref(null)
const name = ref(props.base.name)
const icon = ref(props.base.icon)
const iconColor = ref(props.base.iconColor)
const iconHex = ref(props.base.iconColor)
// null: the app's own background.
const background = ref(props.base.background)
const bgHex = ref(props.base.background ?? '')
const tables = ref(props.tables.map((t) => ({ ...t })))
const error = ref('')
const busy = ref(false)

// Icon search: the suggested icons until something is typed; then every Lucide icon, loaded with the first search.
const search = ref('')
const loadingIcons = ref(false)
const iconError = ref('')
async function onSearch() {
  if (iconNodes.value || loadingIcons.value) return
  loadingIcons.value = true
  try {
    await loadIcons()
  } catch {
    iconError.value = 'Couldn’t load the icons. Check the connection and type again.'
  } finally {
    loadingIcons.value = false
  }
}
const results = computed(() => (iconNodes.value, searchIcons(search.value)))

function setIconColor(hex) {
  iconColor.value = iconHex.value = hex
}
function onIconHex(value) {
  iconHex.value = value
  const h = hexColor(value)
  if (h) iconColor.value = h
}
function setBackground(hex) {
  background.value = hex
  bgHex.value = hex ?? ''
}
function onBgHex(value) {
  bgHex.value = value
  if (!value.trim()) background.value = null
  const h = hexColor(value)
  if (h) background.value = h
}
// The previews' page colors: the app's own when the base has none.
const lightBg = computed(() => background.value ?? '#f4f2ec')
const darkBg = computed(() => (background.value ? darkBackground(background.value) : '#161616'))

// --- Tables ----------------------------------------------------------------
function uniqueName(base) {
  let n = base
  for (let i = 2; tables.value.some((t) => t.name.trim().toLowerCase() === n.toLowerCase()); i++) n = `${base} ${i}`
  return n
}
async function addTables() {
  const picked = await pickPath('', { pick: 'tables', multi: true })
  if (picked === null) return
  for (const path of pathValues(picked)) {
    if (!isCsvy(path)) continue
    if (props.sealed) tables.value.push({ id: null, name: uniqueName(nameFromPath(path)), path: '', from: path })
    else if (!tables.value.some((t) => t.path === path)) tables.value.push({ id: null, name: uniqueName(nameFromPath(path)), path })
  }
}
// An encrypted base's New table…: one inside the file, with a Name column, made when Save is pressed.
function newSealedTable() {
  tables.value.push({ id: null, name: uniqueName('Table'), path: '', from: '' })
}
async function changePath(t) {
  const picked = await pickPath(t.path, { pick: 'tables' })
  const path = picked === null ? '' : pathValues(picked)[0]
  if (path && isCsvy(path)) t.path = path
}
// New table…: a CSVY file, written at once with a header row (the server refuses an empty file), then listed here.
const newTable = ref(false)
const baseFolder = props.baseKey.split('/').slice(0, -1).join('/')
async function createTable(key) {
  await writeFile(key, await writeCsvy({ version: 1, header: true }, 'Name\n'))
  tables.value.push({ id: null, name: uniqueName(nameFromPath(key)), path: key })
}
function move(i, by) {
  const [t] = tables.value.splice(i, 1)
  tables.value.splice(i + by, 0, t)
}

// Save's question before an encrypted base's tables are deleted: { title, text, resolve } while it is up.
const deleting = ref(null)
/** A table's data rows, from its text in this tab (its header row aside, when it has one), or null. */
async function rowsOf(path) {
  try {
    const text = await readFile(path)
    const front = splitFrontMatter(text)
    const header = !/^header:\s*false\s*$/m.test(front?.yaml ?? '')
    return parse(front ? front.csv : text, { header }).rows.length
  } catch {
    return null
  }
}
async function confirmDelete(removed) {
  const counts = await Promise.all(removed.map((t) => rowsOf(t.path)))
  const what = removed.map((t, i) => (counts[i] === null ? t.name : `${t.name} (${counts[i].toLocaleString()} ${counts[i] === 1 ? 'row' : 'rows'})`))
  const one = removed.length === 1
  return new Promise((resolve) => {
    deleting.value = {
      title: one ? ['Delete ', what[0], '?'] : [`Delete ${removed.length} tables?`],
      text: `${one ? 'It is' : `${what.join(', ')} are`} removed from the encrypted file when it saves and can’t be recovered: an encrypted base’s tables have no file of their own. Links to ${one ? 'it' : 'them'} go too, and SQL reports that use ${one ? 'it' : 'them'} stop working.`,
      resolve,
    }
  })
}
function answerDelete(id) {
  const { resolve } = deleting.value
  deleting.value = null
  resolve(id)
}

async function submit() {
  error.value = ''
  if (!name.value.trim()) return (error.value = 'The base needs a name.')
  let known = isIcon(icon.value)
  if (known === null) {
    await loadIcons().catch(() => {})
    known = isIcon(icon.value)
  }
  if (!known) return (error.value = `There is no Lucide icon called “${icon.value}”. Pick one from the list.`)
  if (!hexColor(iconHex.value)) return (error.value = 'The icon color has to be a hex color, like #1f49a6.')
  if (bgHex.value.trim() && !hexColor(bgHex.value)) return (error.value = 'The background has to be a hex color, like #e2ecf5, or empty.')
  for (const [i, t] of tables.value.entries()) {
    const problem = tableNameProblem(t.name, tables.value.filter((_, j) => j !== i).map((x) => x.name))
    if (problem) return (error.value = problem)
  }
  // An encrypted base's tables live only inside its file: one taken out is gone once the file is saved without it.
  const removed = props.sealed ? props.tables.filter((t) => !tables.value.some((x) => x.id === t.id)) : []
  if (removed.length && (await confirmDelete(removed)) !== 'delete') return
  busy.value = true
  try {
    await props.action({
      name: name.value.trim(),
      icon: icon.value,
      iconColor: iconColor.value,
      background: background.value,
      tables: tables.value.map((t) => ({ id: t.id, name: t.name.trim(), path: t.path, ...(props.sealed && !t.path ? { from: t.from } : {}) })),
    })
    dialog.value.close()
  } catch (e) {
    error.value = `Not saved: ${e.message}.`
  } finally {
    busy.value = false
  }
}

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog ref="dialog" class="details" aria-labelledby="details-title" @close="emit('close')">
    <form @submit.prevent="submit">
      <div class="head">
        <h2 id="details-title">Edit base</h2>
        <span class="path mono">{{ baseKey }}</span>
      </div>
      <div class="scroll">
        <div class="top">
          <label class="field grow">
            <span>Name</span>
            <input id="base-name" v-model="name" v-bind="NO_FILL" name="base-name" spellcheck="false" />
          </label>
          <div class="previews" aria-label="Preview">
            <span class="preview" :style="{ background: lightBg, color: '#141414' }">
              <BaseIcon :icon="icon" :color="iconColor" theme="light" class="tile" />{{ name || 'Untitled' }}
            </span>
            <span class="preview" :style="{ background: darkBg, color: '#d8d4cb' }">
              <BaseIcon :icon="icon" :color="iconColor" theme="dark" class="tile" />{{ name || 'Untitled' }}
            </span>
          </div>
        </div>

        <fieldset class="field">
          <legend>Icon <span class="mono muted">{{ icon }}</span></legend>
          <input
            id="icon-search"
            v-model="search"
            v-bind="NO_FILL"
            name="icon-search"
            type="search"
            placeholder="Search all Lucide icons (lucide.dev/icons)…"
            aria-label="Search icons"
            spellcheck="false"
            @input="onSearch"
          />
          <div class="icons" role="listbox" aria-label="Icons">
            <button
              v-for="n in results"
              :key="n"
              type="button"
              role="option"
              class="icon-choice"
              :class="{ on: n === icon }"
              :aria-selected="n === icon"
              :title="n"
              @click="icon = n"
            >
              <BaseIcon :icon="n" color="#ffffff" theme="light" class="glyph" />
            </button>
            <p v-if="search.trim() && loadingIcons" class="muted">Loading icons…</p>
            <p v-else-if="iconError" class="bad">{{ iconError }}</p>
            <p v-else-if="search.trim() && !results.length" class="muted">No icon matches “{{ search.trim() }}”.</p>
          </div>
        </fieldset>

        <fieldset class="field">
          <legend>Icon color</legend>
          <div class="swatches">
            <button
              v-for="c in ICON_COLORS"
              :key="c.hex"
              type="button"
              class="swatch"
              :class="{ on: c.hex === iconColor }"
              :style="{ background: c.hex }"
              :title="c.name"
              :aria-label="c.name"
              @click="setIconColor(c.hex)"
            />
            <input :value="iconColor" type="color" class="color-input" aria-label="Any icon color" @input="setIconColor($event.target.value)" />
            <input :value="iconHex" v-bind="NO_FILL" name="icon-color" class="hex mono" spellcheck="false" aria-label="Icon color, hex" @input="onIconHex($event.target.value)" />
          </div>
        </fieldset>

        <fieldset class="field">
          <legend>Background <span class="muted">— the page’s, while the base is open; the dark theme’s is worked out from it</span></legend>
          <div class="swatches">
            <button type="button" class="swatch none" :class="{ on: !background }" title="csvmax’s own" aria-label="csvmax’s own background" @click="setBackground(null)" />
            <button
              v-for="c in BACKGROUNDS"
              :key="c.hex"
              type="button"
              class="swatch"
              :class="{ on: c.hex === background }"
              :style="{ background: c.hex }"
              :title="c.name"
              :aria-label="c.name"
              @click="setBackground(c.hex)"
            />
            <input :value="background ?? '#f4f2ec'" type="color" class="color-input" aria-label="Any background" @input="setBackground($event.target.value)" />
            <input :value="bgHex" v-bind="NO_FILL" name="background" class="hex mono" spellcheck="false" placeholder="default" aria-label="Background, hex" @input="onBgHex($event.target.value)" />
          </div>
        </fieldset>

        <fieldset class="field">
          <legend>Tables <span class="muted">— the name is the tab’s, and what SQL reports call the table</span></legend>
          <ol v-if="tables.length" class="tables">
            <li v-for="(t, i) in tables" :key="t.path || `new-${i}-${t.from}`" class="table">
              <span class="arrows">
                <button type="button" class="small-icon" :disabled="i === 0" :aria-label="`Move ${t.name} up`" title="Move up" @click="move(i, -1)"><span class="arrow up" /></button>
                <button type="button" class="small-icon" :disabled="i === tables.length - 1" :aria-label="`Move ${t.name} down`" title="Move down" @click="move(i, 1)"><span class="arrow down" /></button>
              </span>
              <input v-model="t.name" v-bind="NO_FILL" :name="`table-${i}`" class="table-name" spellcheck="false" :aria-label="`Name of ${t.path}`" />
              <span v-if="sealed" class="file inside" :title="t.path ? 'Kept inside the encrypted file' : t.from ? `A copy of ${t.from}, made inside the encrypted file on Save` : 'A new table, made inside the encrypted file on Save'">
                <Icon name="lock" class="kind" /><span>{{ t.path ? 'inside the base' : t.from ? `copy of ${t.from}` : 'new, empty' }}</span>
              </span>
              <button v-else type="button" class="file" :title="`${t.path} — click to pick another file`" @click="changePath(t)">
                <Icon :name="isCsvy(t.path) ? 'file-csvy' : 'file-csv'" class="kind" /><span class="mono">{{ t.path }}</span>
              </button>
              <button
                type="button"
                class="small-icon remove"
                :aria-label="sealed ? `Delete ${t.name} from the encrypted base` : `Take ${t.name} out of the base`"
                :title="sealed ? 'Delete from the encrypted base (on Save, after asking)' : 'Take out of the base (the file stays)'"
                @click="tables.splice(i, 1)"
              >
                <Icon name="close" />
              </button>
            </li>
          </ol>
          <p v-else class="muted">No tables yet.</p>
          <div class="adds">
            <button type="button" class="add" :title="sealed ? 'Copy CSVY files from the server into the encrypted base (the files stay as they are)' : undefined" @click="addTables">
              {{ sealed ? 'Copy tables in…' : 'Add tables…' }}
            </button>
            <button type="button" class="add" :disabled="demo" :title="demo ? DEMO_OFF : undefined" @click="sealed ? newSealedTable() : (newTable = true)">New table…</button>
          </div>
        </fieldset>
      </div>
      <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }}</p>
      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="busy">{{ busy ? 'Saving…' : 'Save' }}</button>
      </div>
    </form>
  </dialog>
  <ServerPathDialog v-if="newTable" mode="table" :folder="baseFolder" :action="createTable" @close="newTable = false" />
  <ConfirmDialog
    v-if="deleting"
    :title="deleting.title"
    :text="deleting.text"
    :buttons="[
      { id: 'cancel', label: 'Cancel' },
      { id: 'delete', label: 'Delete', primary: true },
    ]"
    cancel="cancel"
    focus="cancel"
    @answer="answerDelete"
  />
</template>

<style scoped>
.details {
  width: min(640px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.details::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 10px; max-height: calc(100vh - 52px); padding: 16px 18px 18px; }
.head { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
h2 { margin: 0; font-size: 16px; font-weight: 600; white-space: nowrap; }
.path { overflow: hidden; color: var(--muted-2); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
/* 4px past the content on the left, so a picked first swatch's outline isn't clipped by the scroll edge. */
.scroll { display: flex; flex-direction: column; gap: 14px; min-height: 0; overflow: auto; margin: 0 -4px; padding: 0 8px 0 4px; }
.top { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; }
.grow { flex: 1 1 220px; }
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin: 0; padding: 0; border: none; font-size: 13px; }
.field > span, legend { padding: 0; margin-bottom: 4px; font-weight: 600; }
legend .muted { font-weight: 400; }
input:not([type='color']) {
  min-width: 0;
  padding: 5px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
}
input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.previews { display: flex; gap: 6px; }
.preview { display: flex; align-items: center; gap: 8px; padding: 6px 12px 6px 7px; border: 1px solid var(--line); font-weight: 600; white-space: nowrap; }
.preview .tile { font-size: 22px; }
.icons {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(38px, 1fr));
  gap: 4px;
  height: 172px;
  align-content: start;
  overflow: auto;
  padding: 2px;
}
.icons p { grid-column: 1 / -1; margin: 4px 0; }
.icon-choice { display: grid; place-items: center; height: 38px; padding: 0; border: 1px solid transparent; background: transparent; color: var(--ink); }
.icon-choice:hover { background: var(--hover); }
.icon-choice.on { border-color: var(--edge); background: var(--hover); }
/* The glyph alone, in the text color: its tile here is transparent. */
.glyph { font-size: 28px; background: none !important; color: var(--ink) !important; }
.swatches { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.swatch { width: 26px; height: 26px; padding: 0; border: 1px solid var(--line); }
.swatch.on { outline: 2px solid var(--edge); outline-offset: 2px; }
.swatch.none { background: linear-gradient(135deg, #f4f2ec 50%, #161616 50%); }
.color-input { width: 34px; height: 28px; padding: 0 2px; border: 1px solid var(--line); background: var(--surface); }
.hex { width: 96px; font-size: 12.5px; }
.tables { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.table { display: flex; align-items: center; gap: 6px; }
.arrows { display: flex; flex: none; }
.table-name { flex: 0 1 170px; font-weight: 600; }
.file { display: flex; flex: 1; align-items: center; gap: 6px; min-width: 0; padding: 5px 8px; border: 1px solid var(--line); background: transparent; text-align: left; }
.file:hover { background: var(--hover); border-color: var(--edge); }
.file.inside { color: var(--muted-2); font-size: 12.5px; cursor: default; }
.file.inside:hover { background: transparent; border-color: var(--line); }
.file.inside span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file .mono { overflow: hidden; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.kind { font-size: 15px; color: var(--muted-2); }
.small-icon { display: grid; place-items: center; width: 26px; height: 28px; padding: 0; border: none; background: transparent; color: var(--muted-2); }
.small-icon:hover:not(:disabled) { background: var(--hover); color: var(--ink); }
.small-icon:disabled { opacity: 0.35; cursor: default; }
.remove:hover:not(:disabled) { color: var(--red); }
.arrow { width: 9px; height: 7px; background: currentColor; }
.arrow.up { clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.arrow.down { clip-path: polygon(0 0, 100% 0, 50% 100%); }
.adds { display: flex; gap: 8px; }
.add { padding: 5px 12px; border: 1px solid var(--edge); background: transparent; }
.add:hover:not(:disabled) { background: var(--hover); }
.add:disabled { opacity: 0.45; cursor: default; }
.muted { color: var(--muted-2); }
.bad { color: var(--red); }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.error { display: flex; gap: 8px; margin: 0; color: var(--red); font-size: 13px; line-height: 1.4; }
.dot { flex: none; width: 10px; height: 10px; margin-top: 4px; background: var(--red); }
button { color: var(--ink); font: inherit; }
.actions { display: flex; justify-content: flex-end; gap: 8px; }
.actions button { padding: 6px 16px; border: 1px solid var(--edge); background: transparent; }
.actions button:hover:not(:disabled) { background: var(--hover); }
.actions .primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions .primary:hover:not(:disabled) { background: var(--red); border-color: var(--red); color: #fff; }
.actions button:disabled { opacity: 0.6; cursor: default; }
</style>
