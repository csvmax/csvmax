<script setup>
import { ref, inject, watch, onMounted, onUnmounted } from 'vue'
import { PROTOCOL, frameDocument, themeNow } from '../apps.js'
import { theme } from '../theme.js'

// A base's app (apps.js): its HTML in the sandboxed frames, answering its calls through the base's bridge
// (appbridge.js, provided by BaseApp as 'appBridge', which also sends it theme changes); while its HTML is read, or
// when it couldn't be, a note instead. press: a press or the focus went into the app (its window comes to the front);
// retry and edit: the note's buttons.
const props = defineProps({
  // { name, path }
  app: { type: Object, required: true },
  // null while it is read, or when it couldn't be (error says why).
  html: { type: String, default: null },
  error: { type: String, default: '' },
  baseName: { type: String, default: '' },
  // The table a view of tables shows here (csvmax.context.table), or the table of the Button field that opened it; ''
  // for an app in the header.
  table: { type: String, default: '' },
  // Opened by a Button field: its parameter (csvmax.context.param) and its row ({ columns, values, id }, the helper's
  // csvmax.context.row); null otherwise.
  param: { type: String, default: null },
  row: { type: Object, default: null },
  // Whether it is seen: events wait while it isn't.
  shown: Boolean,
})
const emit = defineEmits(['press', 'retry', 'edit'])
const bridge = inject('appBridge')
const frame = ref(null)
const srcdoc = ref('')
// Why it may not change data, or '': only with edits: true (Edit details' Can edit data), and a key that writes.
const editProblem = () =>
  props.app.edits ? '' : `${props.app.name} can’t edit data: turn on Can edit data for it in Edit details → Apps (edits: true in the base file).`
// The page anew when its HTML changes (or whether it may edit); the theme it starts with is the one then (later ones are events).
watch(
  () => [props.html, props.app.name, props.baseName, props.table, props.param, props.row, !editProblem() && !bridge.readOnly()],
  ([, , , , , , canEdit]) => {
    if (props.html === null) return
    const init = {
      version: PROTOCOL,
      canEdit,
      app: { name: props.app.name },
      base: { name: props.baseName },
      context: { table: props.table || null, param: props.param },
      row: props.row,
      theme: themeNow(theme.value),
    }
    srcdoc.value = frameDocument(props.html, init, props.app.name)
  },
  { immediate: true }
)

/** The app's own frame, inside the outer one (whose only part is its policy), or null. */
const inner = () => frame.value?.contentWindow?.[0] ?? null
function send(message) {
  const w = inner()
  if (!w) return
  const m = { csvmax: PROTOCOL, ...message }
  try {
    w.postMessage(m, '*')
  } catch {
    // Something Vue made reactive can't be cloned: as plain data.
    w.postMessage(JSON.parse(JSON.stringify(m)), '*')
  }
}
const member = bridge.join(send, () => props.shown, { table: () => props.table, editProblem })
watch(
  () => props.shown,
  (on) => on && member.flush()
)

function onMessage(e) {
  const w = inner()
  // Only the app's own frame, never the outer one or any other window.
  if (!w || e.source !== w) return
  const m = e.data
  if (!m || typeof m !== 'object' || m.csvmax !== PROTOCOL) return
  if (m.type === 'pointerdown') return emit('press')
  // ⌘Z or ⌘Y (⇧⌘Z) in the app, outside its text boxes: the frame keeps the keys, so it says so.
  if (m.type === 'undo') return member.undo(!!m.redo)
  if (m.type !== 'call' || !Number.isInteger(m.id)) return
  member
    .call(String(m.method), m.args && typeof m.args === 'object' ? m.args : {})
    .then(
      (result) => send({ type: 'reply', id: m.id, result }),
      (err) => send({ type: 'reply', id: m.id, error: String(err?.message ?? err) })
    )
}
// A click in a frame never reaches the page: the page loses the focus to it instead.
function onBlur() {
  setTimeout(() => document.activeElement === frame.value && emit('press'))
}

onMounted(() => {
  addEventListener('message', onMessage)
  addEventListener('blur', onBlur)
})
onUnmounted(() => {
  member.leave()
  removeEventListener('message', onMessage)
  removeEventListener('blur', onBlur)
})
</script>

<template>
  <iframe v-if="html !== null" ref="frame" class="app-frame" sandbox="allow-scripts" :srcdoc="srcdoc" :title="app.name" />
  <div v-else class="app-note">
    <p v-if="error" class="error"><span class="dot" />{{ error }}</p>
    <p v-else>Opening {{ app.name }}…</p>
    <div v-if="error" class="actions">
      <button class="primary" @click="emit('retry')">Try again</button>
      <button @click="emit('edit')">Edit…</button>
    </div>
  </div>
</template>

<style scoped>
.app-frame { display: block; width: 100%; height: 100%; border: 0; background: var(--bg); }
.app-note { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; height: 100%; padding: 24px; box-sizing: border-box; color: var(--muted-2); text-align: center; }
.app-note p { margin: 0; }
.error { display: flex; align-items: center; gap: 8px; color: var(--red); }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.actions { display: flex; gap: 8px; margin-top: 18px; }
.actions button { padding: 7px 16px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font: inherit; }
.actions button:hover { background: var(--hover); }
.actions button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions button.primary:hover { background: var(--red); border-color: var(--red); color: #fff; }
/* A window dragged or resized over a frame keeps the pointer (windows.js grab). */
:global(html.desk-dragging iframe) { pointer-events: none; }
</style>
