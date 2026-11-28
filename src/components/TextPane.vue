<script setup>
import { ref, computed, watch, onMounted, onUnmounted, inject } from 'vue'
import { toYaml } from '../csvy.js'

const props = defineProps({
  modelValue: { type: String, default: '' },
  // Parse problem from App; '' while the text reads cleanly.
  error: { type: String, default: '' },
  // The CSVY front matter (csvy.js toMeta) when the file is CSVY, else null: then the tab has CSV and YAML sub-tabs.
  meta: { type: Object, default: null },
  // The Open file button's text: Open local file… while not connected to a server.
  openLabel: { type: String, default: 'Open file…' },
  // True while the text is a server file's, which saves there.
  server: Boolean,
  // Clear shows (disconnected, with something in the local table); App asks first, then empties it.
  clearable: Boolean,
})
const emit = defineEmits(['update:modelValue', 'open-file', 'show-table', 'clear'])

// 'csv' for the editor, 'yaml' for the front matter, read-only and following the view.
const sub = ref('csv')
const showYaml = computed(() => !!props.meta && sub.value === 'yaml')
const yaml = ref('')
watch(
  [showYaml, () => props.meta],
  async ([show, meta]) => {
    if (!show) return
    // A newer meta may have come while loading.
    if (meta === props.meta) yaml.value = await toYaml(meta)
  },
  { immediate: true }
)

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
    await navigator.clipboard.writeText(showYaml.value ? yaml.value : props.modelValue)
  } catch {
    notice.value = 'Copy failed'
  }
}

// Paste, Clear (App) and table edits change the text from outside the editor.
watch(
  () => props.modelValue,
  (text) => editor?.setDoc(text)
)

// ⌘F / ⌘⌥F open the panel even when the editor isn't focused, instead of the
// browser's own find (which only sees the lines on screen). Inside the editor
// its keymap handles them.
// On a desktop, only the Text tab in the window the keys are in (App's keyScope).
const keyScope = inject('keyScope', null)
function onKeydown(e) {
  if (showYaml.value || (keyScope && !keyScope(e))) return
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
    placeholder: props.server
      ? 'Paste or type CSV here (it saves to your server as you edit)'
      : 'Paste CSV here (it stays in this browser — nothing is uploaded)',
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
      <!-- Base mode's Table | Gallery | Text buttons (App.vue). -->
      <slot name="start" />
      <template v-if="meta">
        <div class="sub" role="tablist" aria-label="Part of the CSVY file">
          <button role="tab" :aria-selected="sub === 'csv'" :class="{ on: sub === 'csv' }" @click="sub = 'csv'">
            CSV
          </button>
          <button role="tab" :aria-selected="sub === 'yaml'" :class="{ on: sub === 'yaml' }" @click="sub = 'yaml'">
            YAML
          </button>
        </div>
        <span class="div" />
      </template>
      <template v-if="showYaml">
        <button @click="copy">Copy</button>
        <span class="div" />
        <button class="primary" @click="emit('show-table')">Show in table</button>
        <div class="spacer" />
        <div v-if="notice" class="error"><span class="dot" />{{ notice }}</div>
        <div v-else class="ok">Read-only · the view settings, as they are now</div>
      </template>
      <template v-else>
        <button @click="paste">Paste</button>
        <button @click="copy">Copy</button>
        <span class="div" />
        <button v-if="openLabel" @click="emit('open-file')">{{ openLabel }}</button>
        <button v-if="clearable" title="Empty the table: it is deleted from this browser" @click="emit('clear')">Clear</button>
        <span class="div" />
        <button title="Find (⌘F)" @click="editor?.openSearch()">Find</button>
        <button title="Find and replace (⌘⌥F)" @click="editor?.openReplace()">Replace</button>
        <span class="div" />
        <button class="primary" @click="emit('show-table')">Show in table</button>
        <div class="spacer" />
        <div v-if="message" class="error"><span class="dot" />{{ message }}</div>
        <div v-else-if="valid" class="ok"><span class="tick" />Valid CSV</div>
      </template>
    </div>
    <pre v-if="showYaml" class="yaml" aria-label="YAML front matter" tabindex="0">{{ yaml }}</pre>
    <div v-show="!showYaml" ref="host" class="editor" />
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
.sub { display: flex; border: 1px solid var(--edge); }
.bar .sub button { padding: 4px 12px; font-size: 13px; font-weight: 600; letter-spacing: 0.02em; }
.bar .sub button + button { border-left: 1px solid var(--line); }
.bar .sub button.on { background: var(--fill); color: var(--fill-ink); }
.yaml {
  flex: 1;
  min-height: 0;
  margin: 0;
  overflow: auto;
  padding: 12px 20px;
  background: var(--surface);
  color: var(--ink);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre;
}
.yaml:focus { outline: none; }
.editor {
  display: flex;
  flex: 1;
  min-height: 0;
  background: var(--surface);
}
</style>
