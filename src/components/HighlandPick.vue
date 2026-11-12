<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { connection, host } from '../server.js'
import { theme } from '../theme.js'

// Upload… in the Server path picker: Highland's pick page (<server>/ui/pick/) in a frame, where uploads, folders,
// image optimisation and thumbnails happen (none of that is in csvhaus). They talk only by postMessage, as
// Highland's docs.md ("Pick page (for other apps)") says: the page posts ready, this posts init with the token to
// the server's origin only (never in the URL), and the page answers result, cancel or error. Messages count only
// from that origin and this frame. Fetched with the first Upload… (PathPicker loads it lazily).
// done(files): [{ path, publicUrl?, thumbUrl?, renderedUrl? }] picked, or null when cancelled or closed. With back
// (it opened before the picker: Open uploader first), its "Pick or type a path" button emits back instead. Once the
// page is ready the frame gets the focus, so ⌘V and Esc reach it; a drop that misses the frame does nothing (the
// browser would open the file in this tab).
const props = defineProps({
  // init's options: accept 'all' | 'images' | 'markdown' | 'folders', multi, makePublic, and the folder to open.
  accept: { type: String, default: 'all' },
  multi: Boolean,
  makePublic: Boolean,
  folder: { type: String, default: '' },
  back: Boolean,
})
const emit = defineEmits(['done', 'back'])

const VERSION = 1
// How long the page has to say it's ready before this says it didn't.
const READY_WAIT = 20000
const conn = connection.value
const origin = new URL(conn.url).origin
const src = `${conn.url}/ui/pick/`
const dialog = ref(null)
const frame = ref(null)
// 'loading' until the page is ready, 'open', or 'silent' when it never said it was.
const state = ref('loading')
// The page's error ({ code, message }) after an init; it waits for another.
const error = ref(null)

function init() {
  error.value = null
  frame.value?.contentWindow?.postMessage(
    {
      type: 'highland:pick:init',
      version: VERSION,
      token: conn.token,
      ...(props.folder ? { folder: `/${props.folder}/` } : {}),
      accept: props.accept,
      multi: props.multi,
      makePublic: props.makePublic,
      theme: theme.value,
    },
    origin
  )
}

let answered = false
function finish(files) {
  answered = true
  emit('done', files)
  dialog.value?.close()
}

function onMessage(e) {
  // Only the server's own origin, and only this frame.
  if (e.origin !== origin || !frame.value || e.source !== frame.value.contentWindow || e.data?.version !== VERSION) return
  const m = e.data
  if (m.type === 'highland:pick:ready') {
    clearTimeout(timer)
    state.value = 'open'
    init()
    frame.value.focus()
  } else if (m.type === 'highland:pick:result' && Array.isArray(m.files)) {
    finish(m.files.filter((f) => f && typeof f.path === 'string'))
  } else if (m.type === 'highland:pick:cancel') {
    finish(null)
  } else if (m.type === 'highland:pick:error') {
    error.value = { code: String(m.code ?? ''), message: String(m.message ?? 'The pick page refused.') }
  }
}
// Before the frame is added, so ready isn't missed.
addEventListener('message', onMessage)
let timer = setTimeout(() => state.value === 'loading' && (state.value = 'silent'), READY_WAIT)

/** Back to the picker, the frame gone without an answer. */
function goBack() {
  answered = true
  emit('back')
  dialog.value?.close()
}

const WHY = {
  'read-only': 'Store public URLs needs a read-write key.',
  'public-off': 'Store public URLs needs the space’s public links (Highland’s public module).',
  'invalid-token': 'Connect again with a current key.',
}

onMounted(() => dialog.value.showModal())
onUnmounted(() => {
  removeEventListener('message', onMessage)
  clearTimeout(timer)
})
</script>

<template>
  <dialog ref="dialog" class="highland-pick" aria-label="Upload or pick on the server" @close="answered || emit('done', null)" @keydown.esc.stop @dragover.prevent @drop.prevent>
    <header>
      <h2>Upload or pick on {{ host }}</h2>
      <button v-if="back" type="button" class="back" title="CSV Haus’s own picker, with a Path box to type it by hand" @click="goBack">Pick or type a path…</button>
      <button type="button" class="close" title="Close (Esc)" aria-label="Close" @click="dialog.close()"><span class="x" /></button>
    </header>
    <p v-if="error" class="error" role="alert">
      <span class="dot" /><span>{{ error.message }} {{ WHY[error.code] ?? '' }} Nothing was written.</span>
      <button v-if="error.code === 'network'" type="button" class="link" @click="init">Try again</button>
    </p>
    <p v-else-if="state === 'silent'" class="error" role="alert">
      <span class="dot" /><span>The pick page at {{ host }}/ui/pick/ didn’t answer. Upload works with a Highland server that lets this site frame its pick page.</span>
    </p>
    <iframe ref="frame" :src="src" title="Highland pick page" :class="{ waiting: state !== 'open' }" />
  </dialog>
</template>

<style scoped>
.highland-pick {
  display: flex;
  flex-direction: column;
  width: min(900px, calc(100vw - 32px));
  height: min(640px, calc(100vh - 48px));
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.highland-pick:not([open]) { display: none; }
.highland-pick::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
header { display: flex; align-items: center; gap: 10px; padding: 10px 12px 10px 18px; border-bottom: 1px solid var(--line); }
h2 { flex: 1; margin: 0; font-size: 16px; font-weight: 600; }
button { border: none; background: transparent; color: var(--ink); font: inherit; }
.back { padding: 4px 12px; border: 1px solid var(--edge); }
.back:hover { background: var(--hover); }
.close { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; }
.close:hover { background: var(--hover); }
.x { position: relative; width: 14px; height: 14px; }
.x::before, .x::after { content: ''; position: absolute; top: 6px; left: -1px; width: 16px; height: 2px; background: currentColor; transform: rotate(45deg); }
.x::after { transform: rotate(-45deg); }
.error { display: flex; align-items: flex-start; gap: 8px; margin: 0; padding: 8px 18px; border-bottom: 1px solid var(--line); color: color-mix(in srgb, var(--red) 80%, var(--ink)); font-size: 13px; line-height: 1.4; }
.dot { flex: none; width: 10px; height: 10px; margin-top: 4px; background: var(--red); }
.link { flex: none; padding: 0; color: var(--blue); text-decoration: underline; }
iframe { flex: 1; width: 100%; min-height: 0; border: 0; background: var(--bg); }
iframe.waiting { opacity: 0.6; }
</style>
