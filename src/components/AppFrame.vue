<script setup>
import { ref, inject, watch, onMounted, onUnmounted } from 'vue'
import { PROTOCOL, frameDocument, themeNow } from '../apps.js'
import { theme } from '../theme.js'

// A base's app (apps.js): its HTML in the sandboxed frames, answering its calls through the base's bridge
// (appbridge.js, provided by BaseApp as 'appBridge', which also sends it theme changes). press: a press or the focus
// went into the app (its window comes to the front).
const props = defineProps({
  // { name, path }
  app: { type: Object, required: true },
  html: { type: String, required: true },
  baseName: { type: String, default: '' },
  // Whether it is seen: events wait while it isn't.
  shown: Boolean,
})
const emit = defineEmits(['press'])
const bridge = inject('appBridge')
const frame = ref(null)
const srcdoc = ref('')
// The page anew when its HTML changes; the theme it starts with is the one then (later ones are events).
watch(
  () => [props.html, props.app.name, props.baseName],
  () => {
    srcdoc.value = frameDocument(props.html, { version: PROTOCOL, app: { name: props.app.name }, base: { name: props.baseName }, theme: themeNow(theme.value) }, props.app.name)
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
const member = bridge.join(send, () => props.shown)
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
  <iframe ref="frame" class="app-frame" sandbox="allow-scripts" :srcdoc="srcdoc" :title="app.name" />
</template>

<style scoped>
.app-frame { display: block; width: 100%; height: 100%; border: 0; background: var(--bg); }
/* A window dragged or resized over a frame keeps the pointer (windows.js grab). */
:global(html.desk-dragging iframe) { pointer-events: none; }
</style>
