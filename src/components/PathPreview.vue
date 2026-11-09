<script setup>
import { ref, shallowRef, computed, watch } from 'vue'
import { connection, fileList, readFile, imageUrl, pathKey, isImageKey, isMarkdownKey, existsIn } from '../server.js'
import { Reader, loadReader } from '../reader.js'

// A Server path field in the card popup, under its chip: a Markdown file (a path ending in .md) read and drawn by
// the reader, an image downloaded with the token (server.js imageUrl) and shown at the sidebar's width (a click
// opens it full size), and for anything else only whether it is there. A missing file is flagged.
const props = defineProps({
  path: { type: String, default: '' },
  // The column's Files to pick (types.js PATH_PICKS).
  pick: { type: String, default: 'all' },
})
const emit = defineEmits(['open'])

const ComarkReader = shallowRef(Reader)
const key = computed(() => pathKey(props.path))
const isMd = computed(() => props.pick !== 'folders' && isMarkdownKey(key.value))
const isImage = computed(() => props.pick !== 'folders' && !isMd.value && (isImageKey(key.value) || props.pick === 'images'))
// '' (shown, or nothing to show), 'loading', 'missing', 'error' or 'offline'.
const state = ref('')
const text = ref('')
const src = ref('')
const reason = ref('')

let run = 0
async function load() {
  const n = ++run
  const set = (s, r = '') => n === run && ((state.value = s), (reason.value = r))
  text.value = src.value = ''
  if (!key.value) return set('')
  if (!connection.value) return set('offline')
  set('loading')
  try {
    if (isMd.value) {
      const [t] = await Promise.all([readFile(key.value), ComarkReader.value || loadReader().then((r) => (ComarkReader.value = r))])
      if (n === run) text.value = t
    } else if (isImage.value) {
      const url = await imageUrl(key.value)
      if (n === run) src.value = url
    } else if (!existsIn(await fileList(), key.value, props.pick === 'folders')) return set('missing')
    set('')
  } catch (e) {
    set(e.status === 404 ? 'missing' : 'error', e.message)
  }
}
watch(() => [key.value, props.pick, connection.value], load, { immediate: true })
</script>

<template>
  <div class="path-preview">
    <p v-if="state === 'missing'" class="flag"><span class="dot" />Missing: not on the server</p>
    <p v-else-if="state === 'error'" class="flag"><span class="dot" />Can’t show it: {{ reason }}</p>
    <p v-else-if="state === 'offline' && (isMd || isImage)" class="muted">Connect to your server to see it.</p>
    <p v-else-if="state === 'loading' && (isMd || isImage)" class="muted">Loading…</p>
    <img v-else-if="src" :src="src" :alt="key" title="Open full size" @click.stop="emit('open', src)" />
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
</style>
