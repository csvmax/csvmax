<script setup>
import { ref, computed, watch, onMounted, defineAsyncComponent } from 'vue'
import { host, listFiles, fileTree, uploadFile, keyProblem, isImageKey, isMarkdownKey, isCsvy, makesThumbs, storeThumb, serverInfo } from '../server.js'
import { Icon } from '../icons.js'
import { NO_FILL } from '../pickers.js'

// Loaded, with its WebAssembly codecs, only when it opens.
const ImageDialog = defineAsyncComponent(() => import('./ImageDialog.vue'))

// Upload… in the Server path picker, on every server (Highland, csvmax's own, npx csvmax's local folder, any server
// with SERVER-API.md's API): files from this computer, chosen or dropped, POSTed into a folder of the server, which is picked
// in its tree or made with New folder (a folder is there once a file is in it). A name already taken gets " 2" (and
// so on) unless Replace is checked. Only the kind the column takes is uploaded. done(files) with [{ path }] uploaded,
// or null when closed; with back, "Pick or type a path…" emits back. Fetched with the first Upload… (PathPicker loads
// it lazily). With Optimize images (on unless turned off, remembered in this browser), photos are made smaller here
// before they go (images.js optimize: at most 2560 px, recompressed, no location or other metadata); the list shows
// both sizes. Add image… (for images and All files) opens Highland's image window (ImageDialog) on the folder picked:
// one image, its format, quality and size set by hand. The image it uploads counts as uploaded here, and on its own
// (without Allow multiple, or nothing else in the list) it is the pick at once.
const OPTIMIZE_KEY = 'csvmax:optimize-images'
const props = defineProps({
  accept: { type: String, default: 'all' },
  multi: Boolean,
  folder: { type: String, default: '' },
  back: Boolean,
})
const emit = defineEmits(['done', 'back'])

const KINDS = {
  images: { fits: isImageKey, input: 'image/*', none: 'not an image' },
  markdown: { fits: isMarkdownKey, input: '.md,text/markdown', none: 'not a Markdown file' },
  tables: { fits: isCsvy, input: '.csvy', none: 'not a CSVY file' },
}
const kind = KINDS[props.accept] ?? { fits: () => true, input: undefined }

const dialog = ref(null)
const input = ref(null)
const files = ref(null)
const listError = ref('')
// The folder the files go to ('' for the root), and folders made here that hold nothing yet.
const target = ref(props.folder)
const made = ref(props.folder ? [props.folder] : [])
const parts = props.folder.split('/')
const expanded = ref(new Set(parts.map((_, i) => parts.slice(0, i + 1).join('/'))))
const naming = ref(false)
const newName = ref('')
const nameError = ref('')
// What was chosen or dropped: [{ file, state: 'ready' | 'refused' | 'uploading' | 'done' | 'error', why }].
const picked = ref([])
const replace = ref(false)
const optimizeOn = ref(localStorage.getItem(OPTIMIZE_KEY) !== 'false')
watch(optimizeOn, (on) => localStorage.setItem(OPTIMIZE_KEY, String(on)))
// What goes: the optimized file while Optimize images is on and it made one, else the file as chosen.
const sent = (p) => (optimizeOn.value && p.small) || p.file
let images = null
/** Make p's optimized file in the background (p.job), for an image the browser can redraw. */
function prepare(p) {
  p.job = (async () => {
    images ??= import('../images.js')
    const { optimize, RASTER } = await images
    if (!RASTER.test(p.file.name)) return
    const { file, optimized } = await optimize(p.file).catch(() => ({ optimized: false }))
    if (optimized) p.small = file
  })()
  return p
}
const busy = ref(false)
const over = ref(false)

// Add image…: for a column that takes images, with a key that can write to a server that keeps binary files (not a
// Highland space with its binary module off, nor a read-only key, as whoami says when the server answers it).
const imageOpen = ref(false)
const addsImages = ref(false)
if (props.accept === 'images' || props.accept === 'all')
  serverInfo().then((info) => (addsImages.value = info?.modules?.binary !== false && info?.access !== 'read-only'))
const imageFolder = computed(() => (target.value ? `${target.value}/` : ''))
function onImageUploaded(path, blob) {
  imageOpen.value = false
  const item = { file: new File([blob], path.split('/').pop(), { type: blob.type }), state: 'done', key: path }
  picked.value = props.multi ? [...picked.value.filter((p) => p.state !== 'refused'), item] : [item]
  if (!props.multi || !ready.value.length) finish(uploaded.value.map((p) => ({ path: p.key })))
  else refresh()
}

async function refresh() {
  listError.value = ''
  try {
    files.value = await listFiles()
  } catch (e) {
    listError.value = `Couldn’t list the files: ${e.message}.`
  }
}
const taken = computed(() => new Set((files.value ?? []).map((f) => f.key)))
// The tree of folders, with the ones made here (each as a file in it, so fileTree counts it).
const rows = computed(() =>
  fileTree([...(files.value ?? []), ...made.value.map((f) => ({ key: `${f}/.` }))], { folders: true, expanded: expanded.value })
)
function toggle(path) {
  const next = new Set(expanded.value)
  next.has(path) ? next.delete(path) : next.add(path)
  expanded.value = next
}

function makeFolder() {
  const name = newName.value.trim().replace(/^\/+|\/+$/g, '')
  const path = target.value ? `${target.value}/${name}` : name
  nameError.value = keyProblem(path)
  if (nameError.value) return
  made.value = [...made.value, path]
  const ps = path.split('/')
  expanded.value = new Set([...expanded.value, ...ps.slice(0, -1).map((_, i) => ps.slice(0, i + 1).join('/'))])
  target.value = path
  naming.value = false
  newName.value = ''
}

/** Each file's key on the server: in the folder, its name, or with a number when that one is taken (and not Replace). */
const keys = computed(() => {
  const used = new Set()
  return picked.value.map((p) => {
    if (p.key) return p.key
    const dir = target.value ? `${target.value}/` : ''
    const name = sent(p).name
    const dot = name.lastIndexOf('.') > 0 ? name.lastIndexOf('.') : name.length
    let key = `${dir}${name}`
    for (let n = 2; (!replace.value && taken.value.has(key)) || used.has(key); n++) key = `${dir}${name.slice(0, dot)} ${n}${name.slice(dot)}`
    used.add(key)
    return key
  })
})
const ready = computed(() => picked.value.filter((p) => p.state === 'ready' || p.state === 'error'))
const uploaded = computed(() => picked.value.filter((p) => p.state === 'done'))

/** Files chosen or dropped: added (one only, replacing, without multi), each checked against the column's kind. */
function add(list) {
  const next = list.map(({ file, folder }) =>
    folder ? { file, state: 'refused', why: 'a folder: drop the files in it' }
    : !kind.fits(file.name) ? { file, state: 'refused', why: kind.none }
    : !file.size ? { file, state: 'refused', why: 'empty: the server can’t keep an empty file' }
    : { file, state: 'ready', small: null }
  )
  picked.value = props.multi ? [...picked.value.filter((p) => p.state !== 'refused'), ...next] : next.slice(0, 1)
  // Through the list's reactive items, so the optimized size shows once it is made.
  for (const p of picked.value) if (p.state === 'ready' && !p.job) prepare(p)
}
function chose(e) {
  add([...e.target.files].map((file) => ({ file })))
  e.target.value = ''
}
function dropped(e) {
  over.value = false
  if (busy.value) return
  const items = [...(e.dataTransfer?.items ?? [])].filter((i) => i.kind === 'file')
  add(items.map((i) => ({ file: i.getAsFile(), folder: !!i.webkitGetAsEntry?.()?.isDirectory })).filter((x) => x.file))
}
const remove = (p) => (picked.value = picked.value.filter((x) => x !== p))

let answered = false
function finish(list) {
  answered = true
  emit('done', list)
  dialog.value?.close()
}
function goBack() {
  answered = true
  emit('back')
  dialog.value?.close()
}

/** Upload what is ready (or failed before), one at a time; all done, the paths go back to the picker. */
let thumbs = null
async function upload() {
  if (busy.value || !ready.value.length) return
  busy.value = true
  // Optimized first: a name can change with the format (photo.avif → photo.webp).
  await Promise.all(ready.value.map((p) => p.job))
  const at = new Map(picked.value.map((p, i) => [p, keys.value[i]]))
  for (const p of ready.value) {
    p.state = 'uploading'
    try {
      p.key = at.get(p)
      const file = sent(p)
      const saved = await uploadFile(p.key, file)
      // Where the server keeps thumbnails (makesThumbs), its thumbnail for S and M cards, made from the file just sent.
      if (await (thumbs ??= makesThumbs())) await storeThumb(p.key, file, saved.uploaded)
      p.state = 'done'
    } catch (e) {
      p.state = 'error'
      p.why = e.message
      p.key = undefined
    }
  }
  busy.value = false
  if (!picked.value.some((p) => p.state === 'error')) finish(uploaded.value.map((p) => ({ path: p.key })))
  else refresh()
}

const size = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
const STATES = { ready: '', uploading: 'Uploading…', done: 'Uploaded' }

onMounted(() => {
  dialog.value.showModal()
  refresh()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="upload-dialog"
    :class="{ over }"
    aria-labelledby="upload-title"
    @close="answered || emit('done', null)"
    @keydown.esc.stop
    @dragover.prevent="over = true"
    @dragleave.self="over = false"
    @drop.prevent="dropped"
  >
    <form @submit.prevent="upload">
      <div class="head">
        <h2 id="upload-title">Upload to {{ host }}</h2>
        <button v-if="back" type="button" class="plain" title="CSVmax’s picker of the files there, with a Path box to type it by hand" @click="goBack">Pick or type a path…</button>
        <button type="button" class="close" title="Close (Esc)" aria-label="Close" @click="dialog.close()"><span class="x" /></button>
      </div>

      <div class="caption-row">
        <span class="caption">Folder</span>
        <span class="mono where">{{ target ? `${target}/` : '/' }}</span>
        <button v-if="!naming" type="button" class="plain" @click="naming = true">New folder…</button>
      </div>
      <div v-if="naming" class="new-folder">
        <input
          v-model="newName"
          v-bind="NO_FILL"
          name="new-folder"
          class="mono"
          spellcheck="false"
          :placeholder="`New folder in ${target ? `${target}/` : '/'}`"
          aria-label="New folder name"
          autofocus
          @keydown.enter.prevent="makeFolder"
          @keydown.esc.stop.prevent="naming = false"
        />
        <button type="button" class="plain" @click="naming = false">Cancel</button>
        <button type="button" class="plain primary" @click="makeFolder">Make</button>
      </div>
      <p v-if="naming && nameError" class="error" role="alert"><span class="dot" />{{ nameError }}</p>
      <div class="tree" role="tree" :aria-label="`Folders on ${host}`">
        <p v-if="listError" class="error" role="alert"><span class="dot" />{{ listError }} <button type="button" class="link" @click="refresh">Try again</button></p>
        <p v-else-if="!files" class="muted">Loading the folders on {{ host }}…</p>
        <template v-else>
          <button type="button" class="row" role="treeitem" :aria-selected="target === ''" :class="{ current: target === '' }" @click="target = ''">
            <Icon name="folder" class="kind" /><span class="name">{{ host }}</span>
          </button>
          <div v-for="r in rows" :key="r.path" class="item" :class="{ current: target === r.path }">
            <button
              type="button"
              class="caret-button"
              :tabindex="-1"
              :aria-label="r.open ? `Close ${r.path}` : `Open ${r.path}`"
              :disabled="r.empty"
              :style="{ marginLeft: `${4 + (r.depth + 1) * 18}px` }"
              @click="toggle(r.path)"
            >
              <span class="caret" :class="{ open: r.open, none: r.empty }" />
            </button>
            <button type="button" class="row" role="treeitem" :aria-selected="target === r.path" @click="target = r.path">
              <Icon name="folder" class="kind" /><span class="name">{{ r.name }}</span>
            </button>
          </div>
        </template>
      </div>

      <div class="drop" :class="{ over }">
        <Icon name="upload" class="drop-icon" />
        <span>Drop {{ multi ? 'files' : 'a file' }} here, or</span>
        <button type="button" class="plain" :disabled="busy" @click="input.click()">Choose {{ multi ? 'files' : 'a file' }}…</button>
        <button v-if="addsImages" type="button" class="plain" :disabled="busy" title="One image: its format, quality and size set here before it’s uploaded" @click="imageOpen = true">
          <Icon name="file-image" /> Add image…
        </button>
        <input ref="input" type="file" hidden :multiple="multi" :accept="kind.input" @change="chose" />
      </div>

      <ul v-if="picked.length" class="picked">
        <li v-for="(p, i) in picked" :key="i" :class="p.state">
          <span class="name" :title="p.file.name">{{ p.file.name }}</span>
          <span class="size" :title="sent(p) !== p.file ? `Optimized from ${size(p.file.size)}` : undefined">
            <s v-if="sent(p) !== p.file" class="muted-inline">{{ size(p.file.size) }}</s> {{ size(sent(p).size) }}
          </span>
          <span v-if="p.state === 'refused' || p.state === 'error'" class="why"><span class="dot" />{{ p.why }}</span>
          <span v-else class="to mono" :title="keys[i]">{{ STATES[p.state] || `→ ${keys[i]}` }}</span>
          <button v-if="p.state !== 'done' && p.state !== 'uploading'" type="button" class="remove" :disabled="busy" :aria-label="`Take out ${p.file.name}`" @click="remove(p)"><span class="x" /></button>
        </li>
      </ul>

      <label class="check">
        <input v-model="optimizeOn" type="checkbox" name="upload-optimize" :disabled="busy" />
        <span>Optimize images <span class="muted-inline">(at most 2560 px, recompressed, location and other metadata removed)</span></span>
      </label>
      <label class="check">
        <input v-model="replace" type="checkbox" name="upload-replace" :disabled="busy" />
        <span>Replace files with the same name <span class="muted-inline">(else the new one is numbered: photo 2.jpg)</span></span>
      </label>
      <div class="actions">
        <button v-if="uploaded.length && !busy" type="button" @click="finish(uploaded.map((p) => ({ path: p.key })))">Use the {{ uploaded.length }} uploaded</button>
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="busy || !ready.length">
          {{ busy ? 'Uploading…' : picked.some((p) => p.state === 'error') ? 'Try again' : ready.length > 1 ? `Upload ${ready.length} files` : 'Upload' }}
        </button>
      </div>
    </form>
    <ImageDialog v-if="imageOpen" :folder="imageFolder" :exists="(path) => taken.has(path)" @close="imageOpen = false" @uploaded="onImageUploaded" />
  </dialog>
</template>

<style scoped>
.upload-dialog {
  width: min(600px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.upload-dialog::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 10px; padding: 12px 12px 18px 18px; max-height: calc(100vh - 52px); }
.head { display: flex; align-items: center; gap: 10px; }
h2 { flex: 1; margin: 0; font-size: 16px; font-weight: 600; }
p { margin: 0; }
ul { margin: 0; padding: 0; list-style: none; }
button { border: none; background: transparent; color: var(--ink); font: inherit; }
button:disabled { opacity: 0.6; cursor: default; }
.plain { padding: 4px 12px; border: 1px solid var(--edge); }
.plain:hover:not(:disabled) { background: var(--hover); }
.close { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; }
.close:hover, .remove:hover:not(:disabled) { background: var(--hover); }
.x { position: relative; width: 14px; height: 14px; }
.x::before, .x::after { content: ''; position: absolute; top: 6px; left: -1px; width: 16px; height: 2px; background: currentColor; transform: rotate(45deg); }
.x::after { transform: rotate(-45deg); }
.caption-row { display: flex; align-items: center; gap: 10px; margin-right: 6px; font-size: 13px; }
.caption { font-weight: 600; }
.where { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted-2); }
.new-folder { display: flex; gap: 8px; margin-right: 6px; }
.new-folder input { flex: 1; }
input:not([type]), input.mono {
  padding: 5px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
}
input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.tree { display: flex; flex-direction: column; min-height: 90px; max-height: 200px; margin-right: 6px; overflow: auto; border: 1px solid var(--line); }
.item { display: flex; align-items: center; }
.item:hover, .item:focus-within, .tree > .row:hover { background: var(--hover); }
.item.current, .tree > .row.current { box-shadow: inset 3px 0 0 var(--blue); background: color-mix(in srgb, var(--blue) 10%, transparent); }
.row { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; min-height: 30px; padding: 4px 10px; text-align: left; }
.item .row { padding-left: 4px; }
.row:focus-visible { outline: 2px solid var(--blue); outline-offset: -2px; }
.caret-button { display: flex; align-items: center; justify-content: center; flex: none; width: 18px; height: 26px; padding: 0; }
.caret { flex: none; width: 8px; height: 10px; background: currentColor; clip-path: polygon(0 0, 100% 50%, 0 100%); transition: transform 0.1s; }
.caret.open { transform: rotate(90deg); }
.caret.none { visibility: hidden; }
.name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kind { flex: none; font-size: 16px; color: var(--ink); }
.kind :deep(path) { fill: var(--yellow); }
.drop {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-right: 6px;
  padding: 18px 12px;
  border: 1.5px dashed var(--edge);
  color: var(--muted-2);
  font-size: 13.5px;
}
.drop.over { border-color: var(--blue); background: color-mix(in srgb, var(--blue) 8%, transparent); color: var(--ink); }
.drop-icon { font-size: 18px; }
.drop .plain { display: inline-flex; align-items: center; gap: 6px; }
.picked { display: flex; flex-direction: column; max-height: 160px; margin-right: 6px; overflow: auto; border: 1px solid var(--line); font-size: 13px; }
.picked li { display: flex; align-items: center; gap: 10px; min-height: 30px; padding: 2px 4px 2px 10px; }
.picked li + li { border-top: 1px solid var(--line); }
.picked .name { flex: 0 1 auto; max-width: 40%; }
.picked .size { flex: none; color: var(--muted-2); font-size: 12px; }
.picked .to { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted-2); font-size: 12px; text-align: right; }
.picked .done .to { color: #2f9e44; }
.picked .why { display: flex; flex: 1; align-items: center; gap: 6px; min-width: 0; justify-content: flex-end; color: var(--red); font-size: 12px; }
.picked .refused .name { color: var(--muted-2); text-decoration: line-through; }
.remove { display: flex; align-items: center; justify-content: center; flex: none; width: 24px; height: 24px; }
.remove .x { transform: scale(0.75); }
.check { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.check input { accent-color: var(--blue); }
.muted-inline { color: var(--muted-2); }
.muted { margin: 8px 10px; color: var(--muted-2); font-size: 13px; }
.error { display: flex; align-items: center; gap: 8px; margin: 0 6px 0 0; color: var(--red); font-size: 13px; line-height: 1.4; }
.tree .error { margin: 8px 10px; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.link { padding: 0; color: var(--blue); text-decoration: underline; }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
.actions { display: flex; justify-content: flex-end; gap: 8px; margin-right: 6px; }
.actions button { padding: 6px 16px; border: 1px solid var(--edge); }
.actions button:hover:not(:disabled) { background: var(--hover); }
.primary { font-weight: 600; background: var(--fill) !important; border-color: var(--fill) !important; color: var(--fill-ink) !important; }
.primary:hover:not(:disabled) { background: var(--red) !important; border-color: var(--red) !important; color: #fff !important; }
</style>
