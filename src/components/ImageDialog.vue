<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { uploadFile, publicLink, makesThumbs, storeThumb, forgetThumbs, MAX_BYTES } from '../server.js'
import { ask, notify, formatSize, pathProblem } from '../files.js'
import { Icon } from '../icons.js'
import ImageWorker from '../image-worker.js?worker'
import AskDialog from './AskDialog.vue'
import UploadedView from './UploadedView.vue'

// Add image (Highland's image window): drop, paste or pick an image, optimize it with Squoosh's codecs
// (image-worker.js), resize it, name it and upload it into a folder of the server. Server files opens it (Add image…,
// one image dropped or pasted) and so does csvmax's uploader (UploadDialog, the Server path picker's Upload…, npx
// csvmax too). Fetched with its first use, and the worker's codecs with it; nothing of it is in the main bundle.
// folder: '' or ending in '/'. exists(path): whether a file is there (asked before it is replaced). An image uploaded
// public (Make public, or into a public folder: via) switches to the Uploaded view with its links; uploaded opens it
// there, for images Server files uploaded into a public folder. Without links (the uploader, which makes what it
// picks public itself; a read-only key or a server without public links) there's no Make public and no Uploaded view.
// uploaded is emitted with the path written and the Blob sent.
const props = defineProps({
  file: { type: [File, Blob, null], default: null },
  folder: { type: String, default: '' },
  exists: { type: Function, default: () => false },
  via: { type: String, default: '' },
  uploaded: { type: Array, default: null },
  links: Boolean,
})
const emit = defineEmits(['close', 'uploaded'])

const FORMATS = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp' }
const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp' }

const dialog = ref(null)
const picker = ref(null)
const original = ref(null) // the File or Blob as given
const originalUrl = ref('')
const natural = ref({ width: 0, height: 0 })
const name = ref('')
const keepFormat = ref('png') // the original's format, or png for one we can't encode (gif, avif, bmp)
const toWebp = ref(false)
const quality = ref(75)
const preset = ref('none') // 'none' | 'half' | '1920' | '1280' | 'custom'
const width = ref(0)
const height = ref(0)
const result = ref(null) // { blob, url, width, height, format }
const working = ref(false)
const codecsReady = ref(false)
const error = ref('')
const uploading = ref(false)
const makePublic = ref(false)
const done = ref(props.uploaded) // the Uploaded view's [{ path, url, thumbUrl?, blob? }], or null

const format = computed(() => (toWebp.value ? 'webp' : keepFormat.value))

// The codecs load in a worker, started (and warmed up) only when this window opens to take an image.
let worker
let nextId = 0
const pending = new Map()
const call = (msg, transfer = []) =>
  new Promise((resolve, reject) => {
    const id = ++nextId
    pending.set(id, { resolve, reject })
    worker.postMessage({ ...msg, id }, transfer)
  })
function startWorker() {
  if (worker) return
  worker = new ImageWorker()
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id)
    pending.delete(data.id)
    data.ok ? p?.resolve(data) : p?.reject(new Error(data.error))
  }
  // A worker whose script didn't load (offline, or a deploy removed it) never answers: say so.
  worker.onerror = (e) => {
    e.preventDefault?.()
    error.value = 'Couldn’t load the image codecs. Reload the page and try again.'
  }
  call({ op: 'warm' }).then(() => (codecsReady.value = true), (e) => (error.value = `Couldn’t load the image codecs: ${e.message}`))
}
if (!done.value) startWorker()

onMounted(() => {
  dialog.value.showModal()
  addEventListener('paste', onPaste)
})
onBeforeUnmount(() => {
  worker?.terminate()
  removeEventListener('paste', onPaste)
  if (originalUrl.value) URL.revokeObjectURL(originalUrl.value)
  if (result.value) URL.revokeObjectURL(result.value.url)
})

function clearResult() {
  if (result.value) URL.revokeObjectURL(result.value.url)
  result.value = null
}

async function take(file) {
  if (!file) return
  if (!/^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(file.type)) {
    error.value = 'That isn’t an image this window can optimize (PNG, JPEG, WebP, GIF, AVIF or BMP). Upload it as a file instead.'
    return
  }
  error.value = ''
  // Its size is read before it is shown: Optimize pressed meanwhile would have encoded it at 0 × 0 (Highland's does).
  let size
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
  } catch {
    error.value = 'The browser couldn’t read that image.'
    return
  }
  clearResult()
  if (originalUrl.value) URL.revokeObjectURL(originalUrl.value)
  original.value = file
  originalUrl.value = URL.createObjectURL(file)
  natural.value = size
  keepFormat.value = FORMATS[file.type] ?? 'png'
  toWebp.value = false
  preset.value = 'none'
  width.value = natural.value.width
  height.value = natural.value.height
  const base = (file.name || '').replace(/\.[^.]+$/, '') || `image-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}`
  name.value = `${base}.${EXT[format.value]}`
}
watch(() => props.file, take, { immediate: true })

// The name follows the format: switching to WebP renames image.png to image.webp.
watch(format, (f) => {
  if (name.value) name.value = name.value.replace(/\.[^./]*$/, '') + '.' + EXT[f]
  clearResult()
})

// Resizing: presets never enlarge; custom sizes keep the aspect ratio.
const ratio = computed(() => natural.value.width / natural.value.height || 1)
function applyPreset(p) {
  preset.value = p
  const { width: w, height: h } = natural.value
  let scale = 1
  if (p === 'half') scale = 0.5
  else if (p === '1920' || p === '1280') scale = Math.min(1, Number(p) / Math.max(w, h))
  if (p !== 'custom') {
    width.value = Math.max(1, Math.round(w * scale))
    height.value = Math.max(1, Math.round(h * scale))
  }
  clearResult()
}
function setWidth(v) {
  width.value = Math.max(1, Math.round(Number(v) || 1))
  height.value = Math.max(1, Math.round(width.value / ratio.value))
  preset.value = 'custom'
  clearResult()
}
function setHeight(v) {
  height.value = Math.max(1, Math.round(Number(v) || 1))
  width.value = Math.max(1, Math.round(height.value * ratio.value))
  preset.value = 'custom'
  clearResult()
}
watch(quality, clearResult)

async function optimize() {
  if (!original.value || working.value) return
  working.value = true
  error.value = ''
  try {
    const out = await call({ op: 'process', blob: original.value, format: format.value, width: width.value, height: height.value, quality: quality.value })
    clearResult()
    const blob = new Blob([out.bytes], { type: `image/${format.value}` })
    result.value = { blob, url: URL.createObjectURL(blob), width: out.width, height: out.height, format: format.value }
  } catch (e) {
    error.value = `Couldn’t optimize the image: ${e.message}`
  } finally {
    working.value = false
  }
}

const saving = computed(() => (result.value && original.value ? 1 - result.value.blob.size / original.value.size : 0))
const target = computed(() => props.folder + name.value.trim())
const nameProblem = computed(() => (name.value.trim() ? pathProblem(target.value) : 'Name the image.'))
const tooBig = computed(() => (result.value?.blob ?? original.value)?.size > MAX_BYTES)

async function upload() {
  if (nameProblem.value || uploading.value) return
  const blob = result.value?.blob ?? original.value
  if (props.exists(target.value)) {
    const a = await ask({ title: 'A file with that name is already there', message: `Overwrite ${target.value} with this image?`, buttons: [{ id: 'overwrite', label: 'Overwrite', danger: true }] })
    if (!a) return
  }
  uploading.value = true
  try {
    const path = target.value
    const written = await uploadFile(path, blob)
    // The thumbnail (csvmax makes it, images.js) is stored before the links are shown, so the ?thumb link works at once.
    if (await makesThumbs()) await storeThumb(path, blob, written.uploaded)
    forgetThumbs()
    if (!props.links || (!props.via && !makePublic.value)) {
      notify(`Uploaded ${path} (${formatSize(blob.size)})`)
      emit('uploaded', path, blob)
      return emit('close')
    }
    try {
      // Inside a public folder it's public already, and its own link can't be turned on (409): read it.
      // A name with a folder in it (pics/a.png) can land in a public folder the window wasn't told of: 409, so read.
      const link = await publicLink(path, props.via ? undefined : true).catch((e) => (e.status === 409 ? publicLink(path) : Promise.reject(e)))
      notify(`Uploaded ${path} (${formatSize(blob.size)})`)
      done.value = [{ ...link, path, blob }]
    } catch (e) {
      notify(`Uploaded ${path}, but its public link wasn’t turned on: ${e.message}`, 'error')
      emit('close')
    }
    emit('uploaded', path, blob)
  } catch (e) {
    error.value = `Not uploaded: ${e.message}`
  } finally {
    uploading.value = false
  }
}

const over = ref(false)
function onDrop(e) {
  over.value = false
  if (done.value) another()
  take([...e.dataTransfer.files][0])
}
/** "Upload another": back to an empty window, keeping Make public as it was. */
function another() {
  done.value = null
  clearResult()
  if (originalUrl.value) URL.revokeObjectURL(originalUrl.value)
  originalUrl.value = ''
  original.value = null
  name.value = ''
  error.value = ''
  startWorker()
}

function onPaste(e) {
  if (done.value || e.target.closest?.('input')) return
  const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
  if (!file) return
  e.preventDefault()
  e.stopImmediatePropagation()
  take(file)
}
function onPicked(e) {
  take(e.target.files[0])
  e.target.value = ''
}
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog image-dialog" aria-labelledby="image-title" @cancel.prevent="emit('close')" @keydown.esc.stop @dragover.prevent.stop @drop.prevent.stop="onDrop">
    <form v-if="done" @submit.prevent>
      <h2 id="image-title">Uploaded <span v-if="done.length === 1" class="name">/{{ done[0].path }}</span><span v-else class="muted">{{ done.length }} public images</span></h2>
      <UploadedView :items="done" @done="emit('close')" @another="another" />
    </form>
    <form v-else @submit.prevent="upload">
      <h2 id="image-title">Add image <span class="name">into {{ folder ? `/${folder}` : 'the top level' }}</span></h2>

      <div v-if="!original" class="drop" :class="{ over }" @dragenter="over = true" @dragleave="over = false">
        <p><Icon name="file-image" class="big" /></p>
        <p>Drop an image here, paste one, or</p>
        <button type="button" class="primary" @click="picker.click()">Choose an image…</button>
        <p class="note">PNG, JPEG, WebP, GIF, AVIF or BMP. It’s optimized in this browser before it’s uploaded.</p>
      </div>

      <template v-else>
        <div class="previews">
          <figure>
            <div class="frame"><img :src="originalUrl" alt="Original" /></div>
            <figcaption><strong>Original</strong> {{ natural.width }} × {{ natural.height }} · <span class="mono">{{ formatSize(original.size) }}</span></figcaption>
          </figure>
          <figure>
            <div class="frame">
              <img v-if="result" :src="result.url" alt="Optimized" />
              <p v-else class="placeholder">{{ working ? 'Optimizing…' : codecsReady ? 'Press Optimize' : 'Loading codecs…' }}</p>
            </div>
            <figcaption v-if="result">
              <strong>Optimized</strong> {{ result.width }} × {{ result.height }} · <span class="mono">{{ formatSize(result.blob.size) }}</span>
              <span class="saving" :class="{ bad: saving < 0 }">{{ saving >= 0 ? `−${Math.round(saving * 100)}%` : `+${Math.round(-saving * 100)}%` }}</span>
            </figcaption>
            <figcaption v-else><strong>Optimized</strong> <span class="muted">not yet</span></figcaption>
          </figure>
        </div>

        <div class="controls">
          <div class="field">
            <span>Format</span>
            <label class="toggle"><input v-model="toWebp" type="checkbox" /> Convert to WebP <span class="muted">(keeps {{ keepFormat.toUpperCase() }} otherwise)</span></label>
          </div>
          <label class="field">
            <span>Quality <span class="muted">{{ quality }}</span></span>
            <input v-model.number="quality" type="range" min="10" max="100" step="1" />
          </label>
          <div class="field">
            <span>Size</span>
            <div class="seg" role="radiogroup" aria-label="Resize">
              <button v-for="p in [['none', 'Original'], ['half', '50%'], ['1920', 'Max 1920 px'], ['1280', 'Max 1280 px']]" :key="p[0]" type="button" role="radio" :aria-checked="preset === p[0]" :class="{ on: preset === p[0] }" @click="applyPreset(p[0])">{{ p[1] }}</button>
            </div>
            <div class="row dims">
              <input :value="width" type="number" min="1" aria-label="Width" @change="setWidth($event.target.value)" />
              <span title="Aspect ratio locked"><Icon name="lock" class="lock" /></span>
              <input :value="height" type="number" min="1" aria-label="Height" @change="setHeight($event.target.value)" />
              <span class="muted">px, aspect ratio locked</span>
            </div>
          </div>
          <label class="field">
            <span>Name</span>
            <input v-model="name" class="mono" spellcheck="false" autocomplete="off" />
          </label>
          <div v-if="links" class="field">
            <span>Sharing</span>
            <label v-if="via" class="toggle"><input type="checkbox" checked disabled /> Public <span class="muted">(through folder /{{ via }})</span></label>
            <label v-else class="toggle"><input v-model="makePublic" type="checkbox" /> Make public <span class="muted">(a link anyone can open)</span></label>
          </div>
          <p class="note">Optimizing re-encodes the pixels, so EXIF, GPS and other metadata are dropped. Uploading without optimizing keeps the file as it is.</p>
          <p v-if="nameProblem && name" class="bad">{{ nameProblem }}</p>
          <p v-else-if="tooBig" class="bad">The server takes files up to {{ formatSize(MAX_BYTES) }}: optimize it, or pick a smaller size.</p>
        </div>
      </template>

      <p v-if="error" class="bad">{{ error }}</p>
      <input ref="picker" type="file" accept="image/*" hidden @change="onPicked" />

      <div class="actions">
        <button v-if="original" type="button" class="left" @click="picker.click()">Another image…</button>
        <button type="button" @click="emit('close')">Cancel</button>
        <template v-if="original">
          <button type="button" :disabled="working || !codecsReady" @click="optimize">{{ working ? 'Optimizing…' : result ? 'Optimize again' : 'Optimize' }}</button>
          <button type="submit" class="primary" :disabled="!!nameProblem || tooBig || uploading || working">
            {{ uploading ? 'Uploading…' : result ? `Upload ${formatSize(result.blob.size)}` : 'Upload original' }}
          </button>
        </template>
      </div>
    </form>
    <AskDialog />
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.image-dialog { width: min(820px, calc(100vw - 32px)); max-height: calc(100vh - 32px); }
.drop { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 40px 20px; border: 2px dashed var(--line); text-align: center; }
.drop.over { border-color: var(--edge); background: var(--hover); }
.drop p { margin: 0; }
.big { font-size: 36px; color: var(--muted-2); }
.drop .primary { padding: 6px 16px; font-weight: 600; background: var(--fill); border: 1px solid var(--fill); color: var(--fill-ink); }
.drop .primary:hover { background: var(--red); border-color: var(--red); color: #fff; }
.previews { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
figure { display: flex; flex-direction: column; gap: 6px; margin: 0; min-width: 0; }
.frame { display: flex; align-items: center; justify-content: center; height: 240px; border: 1px solid var(--line); background: repeating-conic-gradient(var(--hover) 0 25%, transparent 0 50%) 0 0 / 16px 16px; }
.frame img { max-width: 100%; max-height: 100%; object-fit: contain; }
.placeholder { color: var(--muted-2); }
figcaption { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; font-size: 13px; }
.saving { margin-left: auto; padding: 1px 7px; background: #2f9e44; color: #fff; font-weight: 700; }
.saving.bad { background: var(--red); }
.controls { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 18px; }
.controls .note, .controls .bad { grid-column: 1 / -1; margin: 0; }
.toggle input { accent-color: var(--blue); }
input[type='range'] { padding: 0; border: none; accent-color: var(--blue); }
.seg { display: flex; flex-wrap: wrap; border: 1px solid var(--edge); width: max-content; max-width: 100%; }
.seg button { padding: 4px 10px; font-size: 13px; }
.seg button:hover:not(.on) { background: var(--hover); }
.seg button + button { border-left: 1px solid var(--line); }
.seg button.on { background: var(--fill); color: var(--fill-ink); }
.dims { align-items: center; margin-top: 6px; }
.dims input { flex: none; width: 90px; }
.lock { color: var(--muted-2); }
.actions .left { margin-right: auto; }
@media (max-width: 640px) {
  .previews, .controls { grid-template-columns: 1fr; }
  .frame { height: 180px; }
}
/* Short windows: smaller previews keep Upload in view. */
@media (max-height: 720px) {
  .frame { height: 150px; }
  .controls { gap: 8px 18px; }
}
</style>
