<script setup>
import { ref, computed, inject, nextTick } from 'vue'
import { readBlob, writeFile } from '../server.js'
import { ask, baseName, parentOf } from '../files.js'
import { escCloses } from '../windows.js'
import { Icon } from '../icons.js'
import BaseIcon from './BaseIcon.vue'
import WindowEdges from './WindowEdges.vue'
import WindowControls from './WindowControls.vue'

// One notepad (Notepads.vue): a server file's text in a plain editor, in a window on the desk it is given (windows.js),
// moved, resized, minimized and maximized as any. Save or ⌘S writes it; closing it with changes not saved asks first.
// A read-only key shows the text read-only, without Save. color: the base's, for its bar's tile ('' on the Server files
// page: a plain icon).
const props = defineProps({ path: { type: String, required: true }, winKey: { type: String, required: true }, writable: Boolean, color: { type: String, default: '' } })
const emit = defineEmits(['saved'])
const desk = inject('desk')

const name = computed(() => baseName(props.path))
const folder = computed(() => '/' + parentOf(props.path))
const kind = ref('loading') // 'loading' | 'text' | 'binary' | 'error'
const text = ref('')
const saved = ref('')
const problem = ref('') // why it couldn't be read, or the last save's failure
const saving = ref(false)
const justSaved = ref(false)
const dirty = computed(() => kind.value === 'text' && text.value !== saved.value)
const editor = ref(null)

async function load() {
  let bytes
  try {
    bytes = new Uint8Array(await (await readBlob(props.path)).arrayBuffer())
  } catch (e) {
    problem.value = e.message
    kind.value = 'error'
    return
  }
  // Text is UTF-8 without null characters (which the server doesn't take back either).
  try {
    if (bytes.includes(0)) throw new TypeError('null characters')
    text.value = saved.value = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    kind.value = 'binary'
    return
  }
  kind.value = 'text'
  focus()
}
load()

/** The focus in its editor (opened, or asked for again while open). */
function focus() {
  nextTick(() => (editor.value ?? desk.elOf(props.winKey))?.focus({ preventScroll: true }))
}

/** Writes the text: true once it is saved. */
async function save() {
  if (!props.writable || !dirty.value) return !dirty.value
  if (saving.value) return false
  saving.value = true
  const sent = text.value
  try {
    await writeFile(props.path, sent)
    saved.value = sent
    problem.value = ''
    justSaved.value = true
    emit('saved', props.path)
    return true
  } catch (e) {
    problem.value = `Not saved: ${e.message}`
    return false
  } finally {
    saving.value = false
  }
}
/** Closes the window, asking first when its changes aren't saved: false when it stays open. */
async function close() {
  if (dirty.value) {
    desk.restore(props.winKey)
    const a = await ask({
      title: `Save changes to ${name.value}?`,
      message: `${props.path} has changes that aren’t saved.`,
      buttons: [
        { id: 'discard', label: 'Don’t save', danger: true },
        { id: 'save', label: 'Save', primary: true },
      ],
    })
    if (!a || (a.button === 'save' && !(await save()))) return false
  }
  desk.close(props.winKey)
  return true
}
defineExpose({ dirty, close, focus })

function onInput() {
  justSaved.value = false
  if (problem.value && kind.value === 'text') problem.value = ''
}
function onKey(e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    e.stopPropagation()
    save()
  } else if (escCloses(e)) {
    e.preventDefault()
    close()
  }
}
const note = computed(() => {
  if (kind.value === 'text' && problem.value) return problem.value
  if (saving.value) return 'Saving…'
  if (dirty.value) return 'Unsaved changes'
  if (justSaved.value) return 'Saved'
  return ''
})
const lines = computed(() => text.value.replace(/\n$/, '').split('\n').length)
</script>

<template>
  <section
    class="notepad"
    :class="{ front: desk.front(winKey), max: desk.wins[winKey]?.max }"
    :style="desk.style(winKey)"
    role="dialog"
    :aria-label="`${name} (notepad)`"
    tabindex="-1"
    :data-win="winKey"
    @pointerdown.capture="desk.raise(winKey)"
    @focusin="desk.raise(winKey)"
    @keydown="onKey"
  >
    <WindowEdges v-if="!desk.wins[winKey]?.max" :win-key="winKey" />
    <div class="win-bar" @pointerdown="!$event.target.closest('button') && desk.grab($event, winKey)" @dblclick="!$event.target.closest('button') && desk.toggleMax(winKey)">
      <BaseIcon v-if="color" icon="notepad-text" :color="color" class="win-tile" />
      <Icon v-else name="notepad-text" class="win-icon" />
      <span class="win-title" :title="path">{{ name }} <span v-if="folder !== '/'" class="win-folder">{{ folder }}</span></span>
      <span v-if="dirty" class="tri" title="Unsaved changes" />
      <WindowControls :win-key="winKey" maximize />
      <button class="win-close" :aria-label="`Close ${name}`" title="Close (Esc)" @click="close"><span class="x" /></button>
    </div>
    <div class="tools">
      <button v-if="writable && kind === 'text'" class="primary" :disabled="saving || !dirty" title="Save (⌘S)" @click="save">{{ saving ? 'Saving…' : 'Save' }}</button>
      <span v-if="!writable" class="ro" title="This key can read files, but not change them"><Icon name="lock" />Read-only</span>
      <span class="note" :class="{ error: kind === 'text' && problem }" role="status">
        <span v-if="dirty && !problem" class="tri" />{{ note }}
      </span>
      <div class="spacer" />
      <span v-if="kind === 'text'" class="meta">{{ lines }} line{{ lines === 1 ? '' : 's' }}</span>
    </div>
    <div class="body">
      <p v-if="kind === 'loading'" class="center">Loading…</p>
      <p v-else-if="kind === 'error'" class="center error"><span class="dot" />Couldn’t open {{ path }}: {{ problem }}</p>
      <p v-else-if="kind === 'binary'" class="center">{{ name }} isn’t a text file (it isn’t UTF-8 text), so a notepad can’t show it.</p>
      <textarea
        v-else
        ref="editor"
        v-model="text"
        class="editor"
        :readonly="!writable"
        spellcheck="false"
        :aria-label="`Contents of ${path}`"
        @input="onInput"
      />
    </div>
  </section>
</template>

<style scoped>
/* A window as BaseApp's (.table-win.window): placed by the desk (inline left, top, width, height, z-index). */
.notepad {
  position: absolute;
  display: flex;
  flex-direction: column;
  border: 2px solid var(--win-back);
  background: var(--bg);
  color: var(--ink);
  outline: none;
  box-shadow: var(--win-shadow-back);
  pointer-events: auto;
}
.notepad.front { border-color: var(--win-front); box-shadow: var(--win-shadow-front); }
.notepad.max { border: none; box-shadow: none; }
.win-bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 9px;
  height: 38px;
  padding: 0 6px 0 12px;
  border-bottom: 2px solid var(--edge);
  background: var(--surface);
  cursor: move;
  touch-action: none;
  user-select: none;
}
.notepad.max .win-bar { cursor: default; }
.notepad:not(.front) .win-bar { border-bottom-color: var(--line); color: var(--muted-2); }
.win-tile { font-size: 20px; }
.win-icon { font-size: 18px; }
.win-title { flex: 1; min-width: 0; overflow: hidden; font-weight: 600; letter-spacing: 0.01em; text-overflow: ellipsis; white-space: nowrap; }
.win-folder { color: var(--muted-2); font-weight: 400; font-size: 12.5px; }
.win-close { display: grid; flex: none; place-items: center; width: 30px; height: 28px; padding: 0; border: none; background: transparent; color: inherit; }
.win-close:hover { background: var(--hover); }
.win-controls + .win-close { margin-left: -9px; }
.x { position: relative; width: 12px; height: 12px; }
.x::before, .x::after { content: ''; position: absolute; inset: 5px -1px; background: currentColor; transform: rotate(45deg); }
.x::after { transform: rotate(-45deg); }
.tri { flex: none; width: 10px; height: 10px; background: var(--yellow); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.tools { display: flex; flex: none; align-items: center; gap: 10px; min-height: 40px; padding: 5px 12px; border-bottom: 1px solid var(--line); background: var(--bg); font-size: 13px; }
.tools button { font: inherit; font-weight: 600; padding: 4px 14px; border: none; background: var(--fill); color: var(--fill-ink); }
.tools button:hover:not(:disabled) { background: var(--red); color: #fff; }
.tools button:disabled { opacity: 0.45; cursor: default; }
.ro { display: flex; align-items: center; gap: 6px; padding: 2px 8px; border: 1px solid var(--edge); font-size: 12.5px; font-weight: 600; }
.note { display: flex; align-items: center; gap: 7px; min-width: 0; color: var(--muted-2); }
.note.error { color: var(--red); }
.meta { color: var(--muted); font-size: 12px; }
.spacer { flex: 1; }
.body { position: relative; display: flex; flex: 1; min-height: 0; background: var(--surface); }
.editor {
  flex: 1;
  min-width: 0;
  padding: 12px 16px;
  border: none;
  outline: none;
  resize: none;
  background: var(--surface);
  color: var(--ink);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  line-height: 1.6;
  tab-size: 4;
}
.center { display: flex; flex: 1; align-items: center; justify-content: center; gap: 8px; margin: 0; padding: 24px; color: var(--muted-2); text-align: center; }
.center.error { color: var(--red); }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
</style>
