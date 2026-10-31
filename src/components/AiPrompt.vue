<script setup>
import { ref, computed, watch, onMounted } from 'vue'

// Copy prompt for AI: the prompt in a read-only box, copied as it opens and
// again whenever the samples are switched. Nothing is sent anywhere.
const props = defineProps({
  // (samples: boolean) → the prompt text (prompts.js).
  build: { type: Function, required: true },
})
const emit = defineEmits(['close'])

const samples = ref(true)
const status = ref('')
const box = ref(null)
const text = computed(() => props.build(samples.value))

async function copy() {
  try {
    await navigator.clipboard.writeText(text.value)
    status.value = 'Copied'
  } catch {
    status.value = 'Select the text and copy it'
    box.value?.select()
  }
}

watch(samples, copy)
onMounted(copy)
</script>

<template>
  <div class="ai-prompt">
    <div class="head">
      <span class="label">Prompt for AI</span>
      <span class="status" aria-live="polite">{{ status }}</span>
      <label class="samples"><input v-model="samples" type="checkbox" />Include sample values</label>
      <button type="button" class="again" @click="copy">Copy</button>
      <button type="button" class="close" aria-label="Close prompt" title="Close" @click="emit('close')"><span class="x" /></button>
    </div>
    <textarea ref="box" :value="text" readonly rows="7" spellcheck="false" aria-label="Prompt for AI" />
    <p class="note">Paste it into any AI assistant and replace the last line with what you want. Nothing is sent from here.</p>
  </div>
</template>

<style scoped>
.ai-prompt { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border: 1px solid var(--line); background: var(--bg); }
.head { display: flex; align-items: center; gap: 10px; font-size: 12.5px; }
.label { font-weight: 600; letter-spacing: 0.02em; }
.status { flex: 1; color: var(--blue); }
.samples { display: flex; align-items: center; gap: 6px; color: var(--muted-2); white-space: nowrap; }
.samples input { margin: 0; accent-color: var(--blue); }
.again { padding: 2px 10px; border: 1px solid var(--edge); background: var(--surface); font-size: 12px; }
.again:hover { background: var(--hover); }
.close { display: grid; place-items: center; width: 22px; height: 22px; padding: 0; border: none; background: transparent; }
.close:hover { background: var(--hover); }
.x { position: relative; width: 10px; height: 10px; }
.x::before, .x::after { content: ''; position: absolute; inset: 4px -1px; background: currentColor; transform: rotate(45deg); }
.x::after { transform: rotate(-45deg); }
textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  line-height: 1.45;
  resize: vertical;
}
.note { margin: 0; color: var(--muted); font-size: 12px; }
</style>
