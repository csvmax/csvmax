<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  // Parse problem from App; '' while the text reads cleanly.
  error: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'open-file', 'show-table'])

// Local, transient message (clipboard failures) — takes precedence over the parse error.
const notice = ref('')
const host = ref(null)
let editor = null

const message = computed(() => notice.value || props.error)
const valid = computed(() => !message.value && props.modelValue.trim() !== '')

const set = (v) => {
  notice.value = ''
  emit('update:modelValue', v)
}

const paste = async () => {
  try {
    set(await navigator.clipboard.readText())
  } catch {
    notice.value = 'Clipboard not available'
  }
}

const copy = async () => {
  try {
    await navigator.clipboard.writeText(props.modelValue)
  } catch {
    notice.value = 'Copy failed'
  }
}

// Paste, Clear and table edits change the text from outside the editor.
watch(
  () => props.modelValue,
  (text) => editor?.setDoc(text)
)

// ⌘F / ⌘⌥F open the panel even when the editor isn't focused, instead of the
// browser's own find (which only sees the lines on screen). Inside the editor
// its keymap handles them.
function onKeydown(e) {
  if (!editor || !(e.metaKey || e.ctrlKey) || e.code !== 'KeyF') return
  if (e.target.closest?.('.cm-editor')) return
  e.preventDefault()
  e.altKey ? editor.openReplace() : editor.openSearch()
}

onMounted(async () => {
  addEventListener('keydown', onKeydown)
  const { createEditor } = await import('../editor.js')
  if (!host.value) return
  editor = createEditor(host.value, {
    doc: props.modelValue,
    label: 'CSV text',
    placeholder: 'Paste CSV here (it stays in this browser — nothing is uploaded)',
    onChange: set,
  })
  editor.focus()
})
onUnmounted(() => {
  removeEventListener('keydown', onKeydown)
  editor?.destroy()
})
</script>

<template>
  <div class="pane">
    <div class="bar">
      <button @click="paste">Paste</button>
      <button @click="copy">Copy</button>
      <span class="div" />
      <button @click="set('')">Clear</button>
      <button @click="emit('open-file')">Open file…</button>
      <span class="div" />
      <button title="Find (⌘F)" @click="editor?.openSearch()">Find</button>
      <button title="Find and replace (⌘⌥F)" @click="editor?.openReplace()">Replace</button>
      <span class="div" />
      <button class="primary" @click="emit('show-table')">Show in table</button>
      <div class="spacer" />
      <div v-if="message" class="error"><span class="dot" />{{ message }}</div>
      <div v-else-if="valid" class="ok"><span class="tick" />Valid CSV</div>
    </div>
    <div ref="host" class="editor" />
  </div>
</template>

<style scoped>
.pane { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 10px 20px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}
.bar button {
  padding: 5px 10px;
  border: none;
  background: transparent;
}
.bar button:hover { background: var(--hover); }
.bar button.primary {
  font-weight: 600;
  padding: 5px 14px;
  background: var(--fill);
  color: var(--fill-ink);
}
.bar button.primary:hover { background: var(--red); color: #fff; }
.div { width: 1px; height: 18px; background: var(--edge); margin: 0 8px; }
.spacer { flex: 1; }
.error { display: flex; align-items: center; gap: 8px; color: var(--red); font-size: 13px; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.ok { display: flex; align-items: center; gap: 8px; color: var(--muted-2); font-size: 13px; }
.tick { flex: none; width: 10px; height: 10px; background: var(--blue); border-radius: 50%; }
.editor {
  display: flex;
  flex: 1;
  min-height: 0;
  background: var(--surface);
}
</style>
