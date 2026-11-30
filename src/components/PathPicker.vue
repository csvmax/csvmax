<script setup>
import { ref, computed, onMounted, nextTick, defineAsyncComponent } from 'vue'
import { connection, host, connect, listFiles, fileTree, pathKey, pathValues, isUrlValue, isImageKey, isMarkdownKey, isTable, isCsvy, isHighland, publicUrl, demo, DEMO_OFF } from '../server.js'
import { Icon } from '../icons.js'
import { NO_FILL } from '../pickers.js'
import CopyCommand from './CopyCommand.vue'

// Highland's pick page in a frame, or on any other server csvmax's own uploader: only fetched with the first Upload….
const HighlandPick = defineAsyncComponent(() => import('./HighlandPick.vue'))
const UploadDialog = defineAsyncComponent(() => import('./UploadDialog.vue'))

// The Server path picker: a cell's path from the server root, picked from the server's files as the Open file
// dialog shows them (a tree, a search that opens folders with matches), only the kind the column takes (types.js
// PATH_PICKS), or typed in the Path box. With multi ("Allow multiple") a click checks a file or unchecks it, and the
// Paths box holds one per line. On a Highland server, Upload… opens its pick page (HighlandPick) to upload or pick
// there; on any other (npx csvmax's local folder among them), csvmax's own uploader (UploadDialog), which has no
// Folders only. What comes back fills the cell (added to the checked ones with multi). With makePublic ("Store public
// URLs") every path is made public (server.js publicUrl) and its URL written instead; if one can't be, nothing
// is. Not connected, it says how to connect a folder (npx csvmax, which opens its own tab: the table goes into the
// folder first) and connects a remote server right here; the Path box works either way. Opened with server.js
// pickPath; done(text) with the cell's new text, or done(null) for cancel. Fetched with the first use.
// With uploadFirst ("Open uploader first"), the uploader opens right away instead, in the Upload folder; its "Pick or
// type a path" button shows this picker, and closing it cancels the edit.
const props = defineProps({
  value: { type: String, default: '' },
  pick: { type: String, default: 'all' },
  multi: Boolean,
  makePublic: Boolean,
  // Where Upload… opens when the cell has no path: the folder the column's paths are in most.
  folder: { type: String, default: '' },
  // The column's Upload folder: where Upload… always opens, when set.
  uploadFolder: { type: String, default: '' },
  uploadFirst: Boolean,
  // Server files' Move…: what is moved ("notes.md", "3 items"), for the title. The picker then has a row for the
  // server's top level, no Upload…, and refuses the folders in blocked ('a/b', folders being moved) and what is in them.
  moving: { type: String, default: '' },
  blocked: { type: Array, default: () => [] },
})
const emit = defineEmits(['done'])

// tables: CSVY files, for a base's tables (BaseDetails); the others are a Server path column's picks, which
// Highland's pick page takes as its accept too (tables isn't one: Upload… sends all and checks what comes back).
const TITLES = { all: 'Pick a file', images: 'Pick an image', markdown: 'Pick a Markdown file', folders: 'Pick a folder', tables: 'Pick a CSVY file' }
const MULTI_TITLES = { all: 'Pick files', images: 'Pick images', markdown: 'Pick Markdown files', folders: 'Pick folders', tables: 'Pick CSVY files' }
const NONE = { all: 'No files', images: 'No images', markdown: 'No Markdown files', folders: 'No folders', tables: 'No CSVY files' }
const fits = { all: () => true, images: isImageKey, markdown: isMarkdownKey, folders: () => true, tables: isCsvy }[props.pick] ?? (() => true)

const dialog = ref(null)
// The Path box (one line), or with multi the Paths box (one per line).
const path = ref(props.multi ? pathValues(props.value).join('\n') : props.value)
const query = ref('')
const files = ref(null)
const error = ref('')
// Why the last Use / Upload wrote nothing.
const pickError = ref('')
// Checked paths (multi), from the Paths box.
const ticked = computed(() => new Set(props.multi ? pathValues(path.value) : []))
// Folders opened by hand: the current path's to start with.
const current = pathValues(props.value).find((v) => !isUrlValue(v)) ?? ''
const parts = current.split('/')
const expanded = ref(new Set(parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'))))
const folders = props.pick === 'folders'

// Highland's pick page when the server is Highland (it answers GET /?whoami, and isn't csvmax's own), else csvmax's uploader, which only
// uploads files: none for Folders only.
const highland = ref(false)
const canUpload = computed(() => highland.value || !folders)
const uploading = ref(false)
// Making the picks public.
const busy = ref(false)

async function refresh() {
  error.value = ''
  files.value = null
  isHighland().then((yes) => (highland.value = yes))
  try {
    files.value = await listFiles()
  } catch (e) {
    error.value = `Couldn’t list the files: ${e.message}.`
  }
}

const rows = computed(() =>
  fileTree((files.value ?? []).filter((f) => folders || fits(f.key)), { query: query.value, expanded: expanded.value, folders })
)
function toggle(p) {
  const next = new Set(expanded.value)
  next.has(p) ? next.delete(p) : next.add(p)
  expanded.value = next
}
const kindIcon = (r) =>
  r.type === 'folder' ? 'folder'
  : isImageKey(r.path) ? 'file-image'
  : isMarkdownKey(r.path) ? 'file-text'
  : isTable(r.path) ? (isCsvy(r.path) ? 'file-csvy' : 'file-csv')
  : 'file'
const isMarked = (p) => (props.multi ? ticked.value.has(p) : p === current)

/** A file (or with Folders only, a folder) clicked: picked, or with multi checked or unchecked in the Paths box. */
const isBlocked = (p) => props.blocked.some((b) => p === b || p.startsWith(`${b}/`))
function choose(p) {
  if (isBlocked(p)) return void (pickError.value = 'A folder can’t go inside itself.')
  if (!props.multi) return finish([p])
  const values = pathValues(path.value)
  path.value = (ticked.value.has(p) ? values.filter((v) => v !== p) : [...values, p]).join('\n')
}

// Connecting from here, when not connected.
const connecting = ref(false)
const url = ref('')
const token = ref('')
const connectError = ref('')
const testing = ref(false)
async function startConnect() {
  connecting.value = true
  await nextTick()
  dialog.value.querySelector('#picker-url')?.focus()
}
async function connectNow() {
  connectError.value = ''
  testing.value = true
  try {
    await connect(url.value, token.value)
    token.value = ''
    connecting.value = false
    refresh()
  } catch (e) {
    connectError.value = e.message
  } finally {
    testing.value = false
  }
}

/** The picker on screen: at once, or after the uploader that opened first. */
const shown = ref(false)
function showPicker() {
  shown.value = true
  if (!dialog.value.open) dialog.value.showModal()
}

let answered = false
function done(value) {
  answered = true
  emit('done', value)
  dialog.value?.close()
}
/**
 * The cell's new values (keys or URLs), each once. With makePublic, every key is made public first and its URL
 * written instead; when one can't be, the picker says why and nothing is written.
 */
async function finish(values) {
  if (busy.value) return
  pickError.value = ''
  values = [...new Set(values)]
  // A base's tables: CSVY files only, picked, uploaded or typed.
  const others = props.pick === 'tables' ? values.filter((v) => !fits(v)) : []
  if (others.length)
    return void ((pickError.value = `Nothing added: ${others.join(', ')} ${others.length > 1 ? 'aren’t CSVY files' : 'isn’t a CSVY file'}. Bases hold CSVY files: pick or upload a .csvy file.`), showPicker())
  if (props.makePublic && values.some((v) => !isUrlValue(v))) {
    if (!connection.value) return void ((pickError.value = 'Nothing written: connect to your server to make the files public.'), showPicker())
    busy.value = true
    const urls = []
    let at = ''
    try {
      for (at of values) urls.push(isUrlValue(at) ? at : await publicUrl(at, folders))
    } catch (e) {
      return void ((pickError.value = `Nothing written: couldn’t make ${at} public: ${e.message}.`), showPicker())
    } finally {
      busy.value = false
    }
    values = [...new Set(urls)]
  }
  done(values.join('\n'))
}
const use = () => (props.moving ? choose(pathKey(path.value)) : finish(props.multi ? pathValues(path.value) : pathValues(path.value).slice(0, 1)))
const onClose = () => answered || emit('done', null)

// Upload…: opens in the column's Upload folder, else where the first path is (its folder), else where the column's
// paths are.
const uploadFolder = computed(() => {
  if (props.uploadFolder) return props.uploadFolder
  const first = pathValues(path.value).find((v) => !isUrlValue(v))
  return first ? first.split('/').slice(0, -1).join('/') : props.folder
})
/**
 * What Highland's pick page sent back: its paths (from the root, without the leading /), or with makePublic its
 * public URLs; null when it was closed or canceled, which ends the edit too when the uploader opened first.
 */
function onPicked(picked) {
  uploading.value = false
  if (!picked?.length) return dialog.value.open || done(null)
  if (props.makePublic) {
    const bare = picked.find((f) => typeof f.publicUrl !== 'string')
    if (bare) return void ((pickError.value = `Nothing written: the server sent no public link for ${pathKey(bare.path)}.`), showPicker())
  }
  const values = picked.map((f) => (props.makePublic ? f.publicUrl : pathKey(f.path)))
  finish(props.multi ? [...pathValues(path.value), ...values] : values.slice(0, 1))
}

/** What csvmax's uploader uploaded: their paths, made public by finish with makePublic; null when it was closed. */
function onUploaded(files) {
  uploading.value = false
  if (!files?.length) return dialog.value.open || done(null)
  const values = files.map((f) => f.path)
  finish(props.multi ? [...pathValues(path.value), ...values] : values.slice(0, 1))
}

/** The uploader's "Pick or type a path": back to this picker. */
function backToPicker() {
  uploading.value = false
  showPicker()
}

onMounted(async () => {
  if (connection.value) refresh()
  // Open uploader first: the uploader alone, when there is one (Folders only has none off Highland); else the picker.
  if (props.uploadFirst && connection.value && !demo.value && ((highland.value = await isHighland()) || !folders)) uploading.value = true
  else showPicker()
})
</script>

<template>
  <dialog ref="dialog" class="path-picker" aria-labelledby="picker-title" @close="onClose" @keydown.esc.stop @pointerdown.self="dialog.close()">
    <form @submit.prevent="use">
      <div class="head">
        <h2 id="picker-title">{{ moving ? `Move ${moving}` : (multi ? MULTI_TITLES : TITLES)[pick] ?? TITLES.all }}</h2>
        <button
          v-if="connection && canUpload && !moving"
          type="button"
          class="upload"
          :disabled="busy || demo"
          :title="demo ? DEMO_OFF : highland ? `Upload files to ${host}, or pick them there, in its own file picker` : `Upload files from this computer to ${host}`"
          @click="uploading = true"
        >
          Upload…
        </button>
      </div>
      <template v-if="connection">
        <input id="picker-search" v-model="query" v-bind="NO_FILL" name="picker-search" type="search" :placeholder="`Search ${host}…`" aria-label="Search files" autofocus />
        <div class="tree" role="tree" :aria-label="`Files on ${host}`">
          <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }} <button type="button" class="link" @click="refresh">Try again</button></p>
          <p v-else-if="!files" class="muted">Loading the files on {{ host }}…</p>
          <template v-else>
            <div v-if="moving" class="item">
              <button type="button" class="row" role="treeitem" @click="choose('')"><Icon name="folder" class="kind folder" /><span class="name">Top level of {{ host }}</span></button>
            </div>
            <div v-for="r in rows" :key="r.type + r.path" class="item" :class="{ current: isMarked(r.path), blocked: moving && isBlocked(r.path) }">
              <button
                v-if="folders"
                type="button"
                class="caret-button"
                :tabindex="-1"
                :aria-label="r.open ? `Close ${r.path}` : `Open ${r.path}`"
                :disabled="r.empty"
                :style="{ marginLeft: `${4 + r.depth * 18}px` }"
                @click="toggle(r.path)"
              >
                <span class="caret" :class="{ open: r.open, none: r.empty }" />
              </button>
              <button
                type="button"
                class="row"
                role="treeitem"
                :aria-expanded="r.type === 'folder' && !folders ? r.open : undefined"
                :aria-selected="multi && (r.type === 'file' || folders) ? ticked.has(r.path) : undefined"
                :style="folders ? {} : { paddingLeft: `${10 + r.depth * 18}px` }"
                @click="r.type === 'folder' && !folders ? toggle(r.path) : choose(r.path)"
              >
                <span v-if="!folders" class="caret" :class="{ open: r.open, none: r.type !== 'folder' }" />
                <Icon :name="kindIcon(r)" class="kind" :class="r.type" />
                <span class="name">{{ r.name }}</span>
                <span v-if="multi && ticked.has(r.path)" class="tick"><Icon name="check" /></span>
                <span v-else-if="!multi && r.path === current" class="mark">now</span>
              </button>
            </div>
            <p v-if="!rows.length" class="muted">{{ query.trim() ? 'Nothing matches.' : `${NONE[pick] ?? NONE.all} on the server.` }}</p>
          </template>
        </div>
      </template>
      <div v-else class="offline">
        <p class="offline-title">Connect a folder or server to browse its files</p>
        <p class="muted">
          For a folder on this computer, run this in a terminal, in the folder: csvmax opens there in a new tab. Download
          this table into the folder first, then open it in that tab.
        </p>
        <CopyCommand />
        <p class="or" aria-hidden="true"><span>or</span></p>
        <button v-if="!connecting" type="button" class="primary" @click="startConnect">Connect to a remote server…</button>
        <div v-else class="connect">
          <label class="field">
            <span>Server URL</span>
            <input id="picker-url" v-model="url" type="url" placeholder="https://files.example.com" autocomplete="url" spellcheck="false" @keydown.enter.prevent="connectNow" />
          </label>
          <label class="field">
            <span>Bearer token</span>
            <input v-model="token" type="password" autocomplete="off" spellcheck="false" @keydown.enter.prevent="connectNow" />
          </label>
          <p v-if="connectError" class="error" role="alert"><span class="dot" />{{ connectError }}</p>
          <div class="row-actions">
            <button type="button" @click="connecting = false">Cancel</button>
            <button type="button" class="primary" :disabled="testing" @click="connectNow">{{ testing ? 'Connecting…' : 'Connect' }}</button>
          </div>
        </div>
      </div>

      <label class="field">
        <span>{{ moving ? 'Into folder' : multi ? 'Paths, one per line' : 'Path' }}</span>
        <textarea
          v-if="multi"
          id="picker-path"
          v-model="path"
          v-bind="NO_FILL"
          name="picker-path"
          class="mono"
          rows="3"
          spellcheck="false"
          :placeholder="folders ? 'folder/subfolder' : 'folder/name.png\nfolder/other.png'"
        />
        <input v-else id="picker-path" v-model="path" v-bind="NO_FILL" name="picker-path" class="mono" spellcheck="false" :placeholder="folders ? 'folder/subfolder' : 'folder/name.md'" />
      </label>
      <p class="note">
        <template v-if="moving">Click a folder to move into it, or type one, such as <span class="mono">archive/2026</span>: a new folder is made by moving into it.</template>
        <template v-else>From the server root, like <span class="mono">personal/books/notes/dune.md</span>. Type or edit {{ multi ? 'them' : 'it' }} by hand, or {{ multi ? 'click above to add or take out' : 'pick above' }}.</template>
        <template v-if="makePublic"> Each is made public and its public URL written instead: anyone with the link can open it.</template>
      </p>
      <p v-if="pickError" class="error pick-error" role="alert"><span class="dot" />{{ pickError }}</p>
      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="busy">{{ busy ? 'Making public…' : moving ? 'Move here' : multi ? 'Use these paths' : 'Use this path' }}</button>
      </div>
    </form>
  </dialog>
  <!-- Beside the picker, not in it: with Open uploader first it shows while the picker is closed. -->
  <UploadDialog
    v-if="uploading && !highland"
    :accept="pick"
    :multi="multi"
    :folder="uploadFolder"
    :back="!shown"
    @done="onUploaded"
    @back="backToPicker"
  />
  <HighlandPick
    v-else-if="uploading"
    :accept="pick === 'tables' ? 'all' : pick"
    :multi="multi"
    :make-public="makePublic"
    :folder="uploadFolder"
    :back="!shown"
    @done="onPicked"
    @back="backToPicker"
  />
</template>

<style scoped>
.path-picker {
  width: min(560px, calc(100vw - 32px));
  max-height: calc(100vh - 64px);
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.path-picker::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 10px; padding: 16px 18px 18px; max-height: calc(100vh - 68px); }
.head { display: flex; align-items: center; gap: 10px; }
h2 { flex: 1; margin: 0; font-size: 16px; font-weight: 600; }
.upload { padding: 4px 12px; border: 1px solid var(--edge); }
.upload:hover:not(:disabled) { background: var(--hover); }
.tick { flex: none; display: flex; color: var(--blue); font-size: 15px; }
textarea { resize: vertical; min-height: 54px; }
p { margin: 0; }
button { border: none; background: transparent; color: var(--ink); font: inherit; }
input, textarea {
  padding: 5px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
}
input:focus, textarea:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.tree { display: flex; flex-direction: column; min-height: 200px; max-height: 340px; overflow: auto; border: 1px solid var(--line); }
.item { display: flex; align-items: center; }
.item:hover, .item:focus-within { background: var(--hover); }
.item.current { box-shadow: inset 3px 0 0 var(--blue); }
.item.blocked { opacity: 0.4; }
.row { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; min-height: 30px; padding: 4px 10px; text-align: left; }
.row:focus-visible { outline: 2px solid var(--blue); outline-offset: -2px; }
.caret-button { display: flex; align-items: center; justify-content: center; flex: none; width: 18px; height: 26px; padding: 0; }
.caret {
  flex: none;
  width: 8px;
  height: 10px;
  background: currentColor;
  clip-path: polygon(0 0, 100% 50%, 0 100%);
  transition: transform 0.1s;
}
.caret.open { transform: rotate(90deg); }
.caret.none { visibility: hidden; }
.name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.folder + .name, .kind.folder ~ .name { font-weight: 600; }
.kind { font-size: 16px; color: var(--muted-2); }
.kind.folder { color: var(--ink); }
.kind.folder :deep(path) { fill: var(--yellow); }
.mark { flex: none; padding: 0 6px; border: 1px solid var(--line); color: var(--muted-2); font-size: 11px; }
.muted { margin: 8px 10px; color: var(--muted-2); font-size: 13px; }
.pick-error { margin: 0 !important; }
.error { display: flex; align-items: center; gap: 8px; margin: 8px 10px; color: var(--red); font-size: 13px; line-height: 1.4; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.link { padding: 0; color: var(--blue); text-decoration: underline; }
.offline { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 14px; border: 1px dashed var(--line); }
.offline > p { margin: 0; }
.offline-title { font-weight: 600; }
.offline > .command { align-self: stretch; }
.or { display: flex; align-items: center; gap: 10px; align-self: stretch; color: var(--muted-2); font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; }
.or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--line); }
.connect { display: flex; flex-direction: column; gap: 8px; align-self: stretch; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.field > span { font-weight: 600; }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
.note { color: var(--muted); font-size: 12.5px; }
.note .mono { color: var(--ink); font-size: 12px; }
.actions, .row-actions { display: flex; justify-content: flex-end; gap: 8px; }
.actions button, .row-actions button, .offline > .primary { padding: 6px 16px; border: 1px solid var(--edge); }
.actions button:hover:not(:disabled), .row-actions button:hover:not(:disabled) { background: var(--hover); }
.primary { font-weight: 600; background: var(--fill) !important; border-color: var(--fill) !important; color: var(--fill-ink) !important; }
.primary:hover:not(:disabled) { background: var(--red) !important; border-color: var(--red) !important; color: #fff !important; }
button:disabled { opacity: 0.6; cursor: default; }
</style>
