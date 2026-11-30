<script setup>
import { ref, computed, watch, onBeforeUnmount, defineAsyncComponent } from 'vue'
import { readBlob, writeFile } from '../server.js'
import { notify, formatSize, formatDate, isMarkdownPath, baseName } from '../files.js'
import { Icon } from '../icons.js'
import PublicLink from './PublicLink.vue'

// Fetched (with Comark) the first time a Markdown file is previewed.
const ComarkReader = defineAsyncComponent(() => import('./ComarkReader.vue'))

// The Markdown preview's zoom (csvmax's table zoom steps, 1 is 100%) and page width, as Highland's, kept in this
// browser for every Markdown file.
const ZOOMS = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]
const WIDTHS = { S: '680px', M: '960px', L: 'none' }
const ZOOM_KEY = 'csvmax:markdown-zoom'
const WIDTH_KEY = 'csvmax:markdown-width'
const zoom = ref(ZOOMS.includes(Number(localStorage.getItem(ZOOM_KEY))) ? Number(localStorage.getItem(ZOOM_KEY)) : 1)
const width = ref(WIDTHS[localStorage.getItem(WIDTH_KEY)] ? localStorage.getItem(WIDTH_KEY) : 'M')
function setZoom(step) {
  const i = ZOOMS.indexOf(zoom.value)
  zoom.value = step === 0 ? 1 : ZOOMS[Math.min(Math.max(i + step, 0), ZOOMS.length - 1)]
  localStorage.setItem(ZOOM_KEY, String(zoom.value))
}
function setWidth(w) {
  width.value = w
  localStorage.setItem(WIDTH_KEY, w)
}

// One open file in Server files that csvmax doesn't open itself (Highland's FileView): text in a plain editor (Markdown
// with a rendered preview too), an image or a PDF shown, anything else offered as a download. info: the listing's
// { size, uploaded }, or null for a new file, created by its first save. history: the server keeps file history (its
// History button asks the file manager for csvmax's HistoryDialog); links: it has public links.
const props = defineProps({ path: { type: String, required: true }, info: Object, writable: Boolean, history: Boolean, links: Boolean })
const emit = defineEmits(['saved', 'rename', 'delete', 'public', 'history'])

const kind = ref('loading') // 'loading' | 'text' | 'image' | 'pdf' | 'binary' | 'error'
const text = ref('')
const saved = ref('')
const url = ref('')
const type = ref('')
const loadError = ref('')
const saving = ref(false)
const markdown = computed(() => isMarkdownPath(props.path))
const svg = computed(() => /\.svg$/i.test(props.path))
const json = computed(() => /\.json$/i.test(props.path))
// Markdown, SVG and JSON show both their text and how they look.
const tabs = computed(() => (markdown.value || ((svg.value || json.value) && kind.value === 'text') ? ['preview', 'text'] : []))
const tab = ref('text')
const dirty = computed(() => kind.value === 'text' && text.value !== saved.value)

const revoke = () => url.value && URL.revokeObjectURL(url.value)
onBeforeUnmount(revoke)

async function load(path) {
  revoke()
  url.value = ''
  kind.value = 'loading'
  if (!props.info) {
    text.value = saved.value = ''
    kind.value = 'text'
    tab.value = 'text'
    return
  }
  try {
    const blob = await readBlob(path)
    if (path !== props.path) return
    type.value = blob.type
    const isText = /^text\/|charset=utf-8|^application\/(json|xml|yaml)/i.test(blob.type) || (!blob.type.startsWith('image/') && !/pdf/.test(blob.type) && (await looksText(blob)))
    if (isText || svg.value) {
      text.value = saved.value = await blob.text()
      kind.value = 'text'
      if (svg.value) url.value = URL.createObjectURL(new Blob([blob], { type: 'image/svg+xml' }))
    } else {
      url.value = URL.createObjectURL(blob)
      kind.value = blob.type.startsWith('image/') ? 'image' : blob.type === 'application/pdf' ? 'pdf' : 'binary'
    }
  } catch (e) {
    loadError.value = e.message
    kind.value = 'error'
  }
}
async function looksText(blob) {
  const bytes = new Uint8Array(await blob.slice(0, 64 * 1024).arrayBuffer())
  if (bytes.includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes.length === 64 * 1024 ? bytes.subarray(0, -4) : bytes)
    return true
  } catch {
    return false
  }
}

watch(
  () => props.path,
  (path) => {
    tab.value = markdown.value || svg.value || json.value ? 'preview' : 'text'
    load(path)
  },
  { immediate: true }
)
// JSON's preview: the text laid out with a 2-space indent, in colored pieces ({ text, cls }). It is the file's own
// tokens indented again, not JSON.stringify of what it parses to, so numbers past a double's precision and escapes in
// strings show as written. Text that doesn't parse shows as it is, under the parse error.
const JSON_TOKEN = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}[\]:,]|\s+/g
const jsonPreview = computed(() => {
  if (!json.value || tab.value !== 'preview' || kind.value !== 'text') return null
  try {
    JSON.parse(text.value)
  } catch (e) {
    return { error: e.message }
  }
  const tokens = text.value.match(JSON_TOKEN).filter((t) => !/^\s/.test(t))
  const parts = []
  const put = (t, cls = '') => (parts.at(-1)?.cls === cls && !cls ? (parts.at(-1).text += t) : parts.push({ text: t, cls }))
  let depth = 0
  const newline = () => put(`\n${'  '.repeat(depth)}`)
  tokens.forEach((t, i) => {
    if (t === '{' || t === '[') {
      if (tokens[i + 1] === (t === '{' ? '}' : ']')) return put(t)
      depth++
      put(t)
      newline()
    } else if (t === '}' || t === ']') {
      if (tokens[i - 1] === (t === '}' ? '{' : '[')) return put(t)
      depth--
      newline()
      put(t)
    } else if (t === ',') {
      put(t)
      newline()
    } else if (t === ':') put(': ')
    else if (t[0] === '"') put(t, tokens[i + 1] === ':' ? 'key' : 'str')
    else put(t, t === 'true' || t === 'false' ? 'bool' : t === 'null' ? 'null' : 'num')
  })
  return { parts }
})

/** The file changed on the server (a version restored): read it again. */
const reload = () => load(props.path)
defineExpose({ dirty, reload })

async function save() {
  if (!props.writable || saving.value || !dirty.value) return
  saving.value = true
  try {
    const result = await writeFile(props.path, text.value)
    saved.value = text.value
    notify(`Saved ${props.path}`)
    emit('saved', result)
  } catch (e) {
    notify(`Not saved: ${e.message}`, 'error')
  } finally {
    saving.value = false
  }
}
function onKey(e) {
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault()
    save()
  }
}
function download() {
  const href = url.value || URL.createObjectURL(new Blob([text.value]))
  Object.assign(document.createElement('a'), { href, download: baseName(props.path) }).click()
  if (!url.value) setTimeout(() => URL.revokeObjectURL(href), 1000)
}
</script>

<template>
  <section class="file-view" @keydown="onKey">
    <div class="bar">
      <div v-if="tabs.length" class="sub" role="tablist" aria-label="View">
        <button v-for="t in tabs" :key="t" role="tab" :aria-selected="tab === t" :class="{ on: tab === t }" @click="tab = t">
          {{ t === 'text' ? (writable ? 'Edit' : 'Text') : 'Preview' }}
        </button>
      </div>
      <span v-if="tabs.length" class="div" />
      <button v-if="writable && kind === 'text'" class="primary" :disabled="saving || !dirty" title="Save (⌘S)" @click="save">
        {{ saving ? 'Saving…' : info ? 'Save' : 'Create' }}
      </button>
      <button v-if="info" :disabled="kind === 'loading'" @click="download"><Icon name="download" /> Download</button>
      <a v-if="kind === 'pdf'" class="link-button" :href="url" target="_blank" rel="noopener">Open in new tab <Icon name="external" /></a>
      <button v-if="history && info && kind === 'text'" title="Earlier versions of this file" @click="emit('history')"><Icon name="history" /> History</button>
      <template v-if="writable && info">
        <PublicLink v-if="links" :path="path" @change="emit('public')" />
        <span class="div" />
        <button @click="emit('rename')"><Icon name="pencil" /> Rename or move</button>
        <button class="danger" @click="emit('delete')"><Icon name="trash" /> Delete</button>
      </template>
      <div class="spacer" />
      <template v-if="markdown && tab === 'preview' && kind === 'text'">
        <div class="sub widths" role="group" aria-label="Page width">
          <button v-for="(_, w) in WIDTHS" :key="w" :class="{ on: width === w }" :aria-pressed="width === w" :title="{ S: 'Narrow page', M: 'Medium page', L: 'Full width' }[w]" @click="setWidth(w)">{{ w }}</button>
        </div>
        <div class="zoom" role="group" aria-label="Preview text size">
          <button title="Smaller text" aria-label="Smaller text" :disabled="zoom === ZOOMS[0]" @click="setZoom(-1)"><span class="minus" /></button>
          <button class="level" title="Reset to 100%" @click="setZoom(0)">{{ Math.round(zoom * 100) }}%</button>
          <button title="Larger text" aria-label="Larger text" :disabled="zoom === ZOOMS.at(-1)" @click="setZoom(1)"><span class="plus" /></button>
        </div>
      </template>
      <span v-if="dirty" class="edited"><span class="tri" />Unsaved changes</span>
      <span v-else-if="info" class="meta">{{ formatSize(info.size) }} · {{ formatDate(info.uploaded) }}</span>
      <span v-else class="meta">New file: it’s created when you save it</span>
    </div>

    <div class="body">
      <p v-if="kind === 'loading'" class="center muted">Loading…</p>
      <p v-else-if="kind === 'error'" class="center error"><span class="dot" />Couldn’t open {{ path }}: {{ loadError }}</p>
      <template v-else-if="kind === 'text'">
        <textarea v-show="tab === 'text'" v-model="text" class="editor" :readonly="!writable" spellcheck="false" :aria-label="`Contents of ${path}`" />
        <div v-if="tab === 'preview' && markdown" class="preview">
          <div class="page" :style="{ maxWidth: WIDTHS[width] }"><div :style="{ zoom }"><ComarkReader :source="text"><p class="muted">Rendering…</p></ComarkReader></div></div>
        </div>
        <div v-else-if="tab === 'preview' && svg" class="media"><img :src="url" :alt="path" /></div>
        <div v-else-if="jsonPreview" class="json">
          <p v-if="jsonPreview.error" class="json-error" role="status"><span class="dot" />Not valid JSON: {{ jsonPreview.error }}</p>
          <pre v-if="jsonPreview.error">{{ text }}</pre>
          <pre v-else><span v-for="(p, i) in jsonPreview.parts" :key="i" :class="p.cls">{{ p.text }}</span></pre>
        </div>
      </template>
      <div v-else-if="kind === 'image'" class="media"><img :src="url" :alt="path" /></div>
      <iframe v-else-if="kind === 'pdf'" class="pdf" :src="url" :title="path" />
      <div v-else class="center">
        <p class="lead"><Icon name="file" /> {{ baseName(path) }}</p>
        <p class="muted">{{ type || 'Binary file' }} · {{ formatSize(info.size) }}. The browser can’t show it here.</p>
        <div class="actions"><button class="primary" @click="download"><Icon name="download" /> Download</button></div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.file-view { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 8px 20px; border-bottom: 1px solid var(--line); background: var(--bg); }
.bar button, .link-button { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border: none; background: transparent; color: var(--ink); font: inherit; text-decoration: none; white-space: nowrap; }
.bar button:hover:not(:disabled), .link-button:hover { background: var(--hover); }
.bar button:disabled { color: var(--muted); cursor: default; }
.bar button.primary { font-weight: 600; padding: 5px 14px; background: var(--fill); color: var(--fill-ink); }
.bar button.primary:hover:not(:disabled) { background: var(--red); color: #fff; }
.bar button.primary:disabled { opacity: 0.45; color: var(--fill-ink); }
.bar button.danger:hover { color: var(--red); }
.div { width: 1px; height: 18px; background: var(--edge); margin: 0 8px; }
.spacer { flex: 1; }
.sub { display: flex; border: 1px solid var(--edge); }
.bar .sub button { padding: 4px 12px; font-size: 13px; font-weight: 600; letter-spacing: 0.02em; }
.bar .sub button + button { border-left: 1px solid var(--line); }
.bar .sub button.on { background: var(--fill); color: var(--fill-ink); }
.meta { color: var(--muted-2); font-size: 13px; }
.edited { display: flex; align-items: center; gap: 7px; font-size: 13px; }
.tri { width: 10px; height: 10px; background: var(--yellow); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.body { position: relative; display: flex; flex: 1; min-height: 0; background: var(--surface); }
.editor { flex: 1; min-height: 0; padding: 14px 20px; border: none; resize: none; background: var(--surface); color: var(--ink); font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; line-height: 1.6; tab-size: 4; }
.preview { flex: 1; overflow: auto; padding: 20px 28px 40px; font-size: 15px; line-height: 1.6; }
.page { max-width: 960px; margin: 0 auto; }
/* CSS zoom on the document inside the page scales all of it (text, code, math, images), and nothing else. */
.widths { margin-right: 8px; }
.zoom { display: flex; align-items: center; margin-right: 12px; border: 1px solid var(--edge); }
.bar .zoom button { display: grid; place-items: center; min-width: 28px; height: 26px; padding: 0 6px; }
.bar .zoom .level { min-width: 52px; border-left: 1px solid var(--line); border-right: 1px solid var(--line); font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.minus, .plus { position: relative; width: 10px; height: 10px; }
.minus::before, .plus::before, .plus::after { content: ''; position: absolute; inset: 4px 0; background: currentColor; }
.plus::after { inset: 0 4px; }
.json { flex: 1; overflow: auto; }
.json pre { margin: 0; padding: 14px 20px; font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; line-height: 1.6; tab-size: 4; white-space: pre-wrap; overflow-wrap: anywhere; }
.json-error { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 20px; border-bottom: 1px solid var(--line); color: var(--red); font-size: 13px; }
/* JSON's colors: keys, strings, numbers, booleans and null, each lighter in the dark theme. */
.json { --j-key: #1f49a6; --j-str: #2a7a32; --j-num: #b0570a; --j-bool: #8a3ab9; }
[data-theme='dark'] .json { --j-key: #8fb0ef; --j-str: #8fca8a; --j-num: #e8a765; --j-bool: #cc9cf0; }
.json .key { color: var(--j-key); }
.json .str { color: var(--j-str); }
.json .num { color: var(--j-num); }
.json .bool { color: var(--j-bool); font-weight: 600; }
.json .null { color: var(--muted-2); font-style: italic; }
.media { display: flex; flex: 1; align-items: center; justify-content: center; overflow: auto; padding: 20px; background: repeating-conic-gradient(var(--hover) 0 25%, transparent 0 50%) 0 0 / 20px 20px; }
.media img { max-width: 100%; max-height: 100%; object-fit: contain; }
.pdf { flex: 1; border: none; background: var(--surface); }
.center { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 4px; margin: 0; padding: 24px; text-align: center; }
.center p { margin: 0; }
.lead { display: flex; align-items: center; gap: 8px; font-size: 18px; font-weight: 600; }
.muted { color: var(--muted-2); }
.error { flex-direction: row; gap: 8px; color: var(--red); }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.actions { margin-top: 16px; }
.actions button { display: inline-flex; align-items: center; gap: 8px; padding: 7px 16px; border: 1px solid var(--fill); background: var(--fill); color: var(--fill-ink); font: inherit; font-weight: 600; }
.actions button:hover { background: var(--red); border-color: var(--red); color: #fff; }
@media (max-width: 760px) {
  .bar { padding: 8px 12px; }
  .div { display: none; }
}
</style>
