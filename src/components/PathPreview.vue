<script setup>
import { ref, shallowRef, computed, watch } from 'vue'
import { connection, fileList, readValue, imageUrl, thumbOf, pathValues, isUrlValue, isImageKey, isMarkdownKey, existsIn, baseName } from '../server.js'
import { Reader, loadReader } from '../reader.js'
import { Icon } from '../icons.js'

// A Server path field in the card popup, under its chip. One file: a Markdown file (a path ending in .md) read and
// drawn by the reader, an image downloaded with the token (server.js imageUrl) and shown at the sidebar's width (a
// click opens it full size), and for anything else only whether it is there. Several (one per line): a list, each
// with its name and a thumbnail for an image (a public link's ?thumb). A public URL loads without the token.
// A missing file is flagged.
const props = defineProps({
  path: { type: String, default: '' },
  // The column's Files to pick (types.js PATH_PICKS).
  pick: { type: String, default: 'all' },
})
const emit = defineEmits(['open'])

const ComarkReader = shallowRef(Reader)
const values = computed(() => pathValues(props.path))
const key = computed(() => (values.value.length === 1 ? values.value[0] : ''))
const isMd = computed(() => props.pick !== 'folders' && isMarkdownKey(key.value))
const isImage = computed(() => props.pick !== 'folders' && !isMd.value && (isImageKey(key.value) || props.pick === 'images'))
// '' (shown, or nothing to show), 'loading', 'missing', 'error' or 'offline'.
const state = ref('')
const text = ref('')
const src = ref('')
const reason = ref('')
// Several: [{ value, name, icon, thumb, full, state, reason }].
const items = ref([])

const imageLike = (v) => props.pick !== 'folders' && (isImageKey(v) || (props.pick === 'images' && !isMarkdownKey(v)))
const iconOf = (v) => (props.pick === 'folders' ? 'folder' : isImageKey(v) ? 'file-image' : isMarkdownKey(v) ? 'file-text' : 'file')
const flag = (e) => (e.status === 404 ? 'missing' : 'error')

let run = 0
async function load() {
  const n = ++run
  const set = (s, r = '') => n === run && ((state.value = s), (reason.value = r))
  text.value = src.value = ''
  items.value = []
  if (values.value.length > 1) return loadList(n)
  if (!key.value) return set('')
  const url = isUrlValue(key.value)
  if (!connection.value && !url) return set('offline')
  set('loading')
  try {
    if (isMd.value) {
      const [t] = await Promise.all([readValue(key.value), ComarkReader.value || loadReader().then((r) => (ComarkReader.value = r))])
      if (n === run) text.value = t
    } else if (isImage.value) {
      const u = await imageUrl(key.value)
      if (n === run) src.value = u
    } else if (!url && !existsIn(await fileList(), key.value, props.pick === 'folders')) return set('missing')
    set('')
  } catch (e) {
    set(flag(e), e.message)
  }
}

async function loadList(n) {
  const list = values.value.map((v) => ({ value: v, name: baseName(v) || v, icon: iconOf(v), thumb: '', full: '', state: '', reason: '' }))
  items.value = list
  const update = (i, patch) => n === run && (items.value = items.value.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  let files = null
  if (connection.value && list.some((x) => !isUrlValue(x.value))) files = await fileList().catch(() => null)
  list.forEach(async (x, i) => {
    if (!isUrlValue(x.value)) {
      if (!connection.value) return update(i, { state: 'offline' })
      if (files && !existsIn(files, x.value, props.pick === 'folders')) return update(i, { state: 'missing' })
    }
    if (!imageLike(x.value)) return
    try {
      const [thumb, full] = await Promise.all([thumbOf(x.value), imageUrl(x.value)])
      update(i, { thumb, full })
    } catch (e) {
      update(i, { state: flag(e), reason: e.message })
    }
  })
}
watch(() => [props.path, props.pick, connection.value], load, { immediate: true })
</script>

<template>
  <div class="path-preview">
    <ul v-if="items.length" class="files">
      <li v-for="x in items" :key="x.value" :title="x.value">
        <img v-if="x.thumb && x.state !== 'error'" :src="x.thumb" :alt="x.name" referrerpolicy="no-referrer" class="thumb" title="Open full size" @click.stop="emit('open', x.full || x.thumb)" @error="x.state = 'error'" />
        <span v-else class="thumb none"><Icon :name="x.icon" /></span>
        <span class="name">{{ x.name }}</span>
        <span v-if="x.state === 'missing'" class="flag"><span class="dot" />Missing</span>
        <span v-else-if="x.state === 'error'" class="flag" :title="x.reason"><span class="dot" />Can’t show it</span>
      </li>
    </ul>
    <p v-else-if="state === 'missing'" class="flag"><span class="dot" />Missing: not on the server</p>
    <p v-else-if="state === 'error'" class="flag"><span class="dot" />Can’t show it: {{ reason }}</p>
    <p v-else-if="state === 'offline' && (isMd || isImage)" class="muted">Connect a folder or server to see it.</p>
    <p v-else-if="state === 'loading' && (isMd || isImage)" class="muted">Loading…</p>
    <img v-else-if="src" :src="src" :alt="key" title="Open full size" referrerpolicy="no-referrer" @click.stop="emit('open', src)" />
    <component :is="ComarkReader" v-else-if="text && ComarkReader" :source="text" class="doc" />
  </div>
</template>

<style scoped>
.path-preview { white-space: normal; }
.path-preview:empty { display: none; }
p { margin: 6px 0 0; font-size: 13px; }
.flag { display: flex; align-items: center; gap: 8px; color: color-mix(in srgb, var(--red) 80%, var(--ink)); }
.dot { flex: none; width: 9px; height: 9px; background: var(--red); }
.muted { color: var(--muted-2); }
img { display: block; max-width: 100%; max-height: 300px; margin-top: 6px; cursor: zoom-in; }
.doc { margin-top: 6px; padding: 8px 10px; border: 1px solid var(--line); background: var(--surface); }
.files { display: flex; flex-direction: column; gap: 4px; margin: 6px 0 0; padding: 0; list-style: none; }
.files li { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 13px; }
.thumb { flex: none; width: 44px; height: 44px; margin: 0; object-fit: cover; border: 1px solid var(--line); }
.thumb.none { display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--muted) 15%, var(--bg)); color: var(--muted-2); font-size: 18px; }
.name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.files .flag { flex: none; gap: 6px; font-size: 12px; }
</style>
