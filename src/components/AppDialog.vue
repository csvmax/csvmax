<script setup>
import { ref, onMounted } from 'vue'
import AiPrompt from './AiPrompt.vue'
import { NO_FILL } from '../pickers.js'
import { appNameProblem, readGuide } from '../apps.js'
import { appPrompt } from '../prompts.js'

// Edit details' New app… and Edit HTML…: an app's name and its HTML (pasted from an AI assistant, or written by hand),
// with Copy prompt for AI. Done calls action, which keeps it in Edit details until its Save writes it (and throws
// saying why not).
const props = defineProps({
  // The app edited, { name, path }, with its html; null for a new one.
  app: { type: Object, default: null },
  html: { type: String, default: '' },
  // The other apps' names.
  others: { type: Array, default: () => [] },
  // Where a new app's file goes, for the note: the base's folder, or the encrypted base.
  where: { type: String, default: '' },
  baseName: { type: String, default: '' },
  // () → [{ name, columns }] for the prompt.
  columns: { type: Function, required: true },
  // The tables the app is a view of, by name ([] for an app in the header), for the prompt.
  views: { type: Array, default: () => [] },
  // An on-demand app: opened by Button fields only (its prompt says so).
  onDemand: Boolean,
  // async ({ name, html }): keeps it; throws saying why not.
  action: { type: Function, required: true },
})
const emit = defineEmits(['close'])

const dialog = ref(null)
const name = ref(props.app?.name ?? '')
const html = ref(props.html)
const error = ref('')
const busy = ref(false)
const guide = ref('')
const promptColumns = ref(null)

async function togglePrompt() {
  if (promptColumns.value) return void (promptColumns.value = null)
  try {
    guide.value = await readGuide()
  } catch (e) {
    error.value = `Couldn’t read the guide for the prompt: ${e.message}.`
    return
  }
  promptColumns.value = props.columns()
}

async function submit() {
  error.value = appNameProblem(name.value, props.others)
  if (error.value) return
  if (!html.value.trim()) return (error.value = 'Paste the app’s HTML first: Copy prompt for AI gives an assistant what it needs to write it.')
  busy.value = true
  try {
    await props.action({ name: name.value.trim().replace(/\s+/g, ' '), html: html.value })
    dialog.value.close()
  } catch (e) {
    error.value = `${e.message}.`
  } finally {
    busy.value = false
  }
}
onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog ref="dialog" class="app-dialog" aria-labelledby="app-dialog-title" @close="emit('close')">
    <form @submit.prevent="submit">
      <div class="head">
        <h2 id="app-dialog-title">{{ app ? `Edit ${app.name}` : 'New app' }}</h2>
        <span class="path mono">{{ app ? app.path.includes('#') ? 'inside the encrypted base' : app.path : where }}</span>
      </div>
      <label class="field">
        <span>Name</span>
        <input v-model="name" v-bind="NO_FILL" name="app-name" spellcheck="false" placeholder="Sales chart" />
      </label>
      <label class="field grow">
        <span>HTML</span>
        <textarea v-model="html" spellcheck="false" placeholder="<!doctype html>…  Paste the app here." aria-label="The app's HTML" />
      </label>
      <p class="note">
        Runs sandboxed: it sees the base's tables only through <code>csvmax</code>, can't reach the network (libraries from
        jsDelivr, unpkg and cdnjs aside) and can't change anything yet. Written when you save Edit details.
        <a href="apps-guide.md" target="_blank" rel="noopener">How to build an app</a>
      </p>
      <button type="button" class="prompt-toggle" :aria-expanded="!!promptColumns" @click="togglePrompt">Copy prompt for AI</button>
      <AiPrompt v-if="promptColumns" :build="(samples) => appPrompt(guide, baseName, promptColumns, samples, views, onDemand)" @close="promptColumns = null" />
      <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }}</p>
      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="busy">{{ app ? 'Done' : 'Add app' }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.app-dialog {
  width: min(860px, calc(100vw - 32px));
  height: min(760px, calc(100vh - 48px));
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.app-dialog::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 10px; height: 100%; box-sizing: border-box; padding: 16px 18px 18px; }
.head { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
h2 { margin: 0; font-size: 16px; font-weight: 600; white-space: nowrap; }
.path { overflow: hidden; color: var(--muted-2); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.field { display: flex; flex-direction: column; gap: 6px; min-height: 0; font-size: 13px; }
.field > span { font-weight: 600; }
.grow { flex: 1; }
input, textarea { min-width: 0; padding: 5px 8px; border: 1px solid var(--edge); border-radius: 0; background: var(--surface); color: var(--ink); font: inherit; }
textarea { flex: 1; resize: none; font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 1.5; }
input:focus, textarea:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.note { margin: 0; color: var(--muted-2); font-size: 12.5px; line-height: 1.45; }
.note a { color: inherit; }
code { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; padding: 0 3px; background: var(--hover); }
.prompt-toggle { align-self: flex-start; padding: 4px 12px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font: inherit; font-size: 13px; }
.prompt-toggle:hover { background: var(--hover); }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.error { display: flex; gap: 8px; margin: 0; color: var(--red); font-size: 13px; line-height: 1.4; }
.dot { flex: none; width: 10px; height: 10px; margin-top: 4px; background: var(--red); }
.actions { display: flex; justify-content: flex-end; gap: 8px; }
.actions button { padding: 6px 16px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font: inherit; }
.actions button:hover:not(:disabled) { background: var(--hover); }
.actions .primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions .primary:hover:not(:disabled) { background: var(--red); border-color: var(--red); color: #fff; }
.actions button:disabled { opacity: 0.6; cursor: default; }
</style>
