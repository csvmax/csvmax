<script setup>
import { reactive, computed, nextTick, onUnmounted, watch } from 'vue'
import { baseName } from '../files.js'
import { Icon } from '../icons.js'
import AskDialog from './AskDialog.vue'
import DeskScope from './DeskScope.vue'
import NotepadWindow from './NotepadWindow.vue'

// Server files' notepads: text files opened in windows (NotepadWindow), one per file ('n:<path>' on desk, windows.js).
// On the Server files page the desk is the file manager's own (own: a layer over the file list, with its own dock of
// minimized windows); in a base's Desktop mode it is the desktop's, beside its other windows and on its dock. Its own
// AskDialog asks before a window with changes closes: the file manager's may be closed or minimized meanwhile.
const props = defineProps({ desk: { type: Object, required: true }, own: Boolean, color: { type: String, default: '' } })
const emit = defineEmits(['saved'])

const writable = reactive(new Map())
const keyOf = (path) => `n:${path}`
// The windows open, in the order they opened; the desk can close them too (a base's Close all windows).
const open = computed(() => Object.keys(props.desk.wins).filter((k) => k.startsWith('n:')))
watch(open, (keys) => {
  for (const k of writable.keys()) if (!keys.includes(k)) writable.delete(k)
})
const windows = new Map()
const setWindow = (key, el) => (el ? windows.set(key, el) : windows.delete(key))

/** path in its window: opened, or (already open) restored and brought to the front. */
function show(path, canWrite) {
  const key = keyOf(path)
  if (props.desk.has(key)) {
    props.desk.restore(key)
    return void windows.get(key)?.focus()
  }
  writable.set(key, canWrite)
  props.desk.open(key, props.own ? { w: 720, h: 480, start: { x: 32, y: 16 } } : { w: 760, h: 560 })
  props.desk.label(key, baseName(path), 'notepad-text')
}
/** Every window closed, each with changes asking first: false when one stays open. */
async function leave() {
  for (const key of open.value) if (windows.get(key)?.dirty && !(await windows.get(key).close())) return false
  return true
}
const dirty = () => [...windows.values()].some((w) => w.dirty)
defineExpose({ show, leave, dirty })

// Its own desk follows the layer's size: every window stays inside it.
let observer = null
watch(
  () => props.own && props.desk.el.value,
  (el) => {
    observer?.disconnect()
    if (!el) return
    observer = new ResizeObserver(() => props.desk.fitAll())
    observer.observe(el)
  },
  { immediate: true }
)
onUnmounted(() => observer?.disconnect())
function restore(key) {
  props.desk.restore(key)
  nextTick(() => windows.get(key)?.focus())
}
</script>

<template>
  <DeskScope :desk="desk">
    <div class="notepads">
      <NotepadWindow
        v-for="key in open"
        :key="key"
        :ref="(el) => setWindow(key, el)"
        :path="key.slice(2)"
        :win-key="key"
        :writable="writable.get(key) ?? false"
        :color="color"
        @saved="(path) => emit('saved', path)"
      />
      <div v-if="own && desk.docked().length" class="dock" role="list" aria-label="Minimized notepads">
        <div v-for="key in desk.docked()" :key="key" role="listitem">
          <button class="dock-bar" :title="`${desk.wins[key].title} — restore`" @click="restore(key)">
            <Icon name="notepad-text" /><span class="dock-title">{{ desk.wins[key].title }}</span>
          </button>
        </div>
      </div>
      <AskDialog />
    </div>
  </DeskScope>
</template>

<style scoped>
.notepads { display: contents; }
/* Its question takes presses: the page's layer of windows doesn't (only its windows do). */
.notepads > :deep(dialog) { pointer-events: auto; }
/* The dock (own desk only), as BaseApp's: minimized windows' bars from the bottom right leftward, over every window. */
.dock {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 2147483000;
  display: flex;
  flex-flow: row-reverse wrap-reverse;
  gap: 6px;
  padding: 8px;
  pointer-events: none;
}
.dock-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 200px;
  height: 36px;
  padding: 0 12px;
  border: 2px solid var(--win-back);
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  box-shadow: var(--win-shadow-back);
  pointer-events: auto;
}
.dock-bar:hover { border-color: var(--win-front); background: var(--hover); }
.dock-bar:focus-visible { outline: 2px solid var(--blue); outline-offset: 1px; }
.dock-bar .icon { font-size: 17px; }
.dock-title { flex: 1; min-width: 0; overflow: hidden; font-size: 13px; font-weight: 600; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
</style>
