<script setup>
import { ref } from 'vue'
import AiPrompt from './AiPrompt.vue'
import { useDropdown } from './dropdown.js'
import { formulaPrompt } from '../prompts.js'

const props = defineProps({
  // [{ field, name, formula, hidden, errors }], in table order (CsvTable's formulas event).
  formulas: { type: Array, default: () => [] },
  disabled: Boolean,
  // () → the columns for the prompt (CsvTable's promptColumns).
  columns: { type: Function, required: true },
})
const emit = defineEmits(['edit', 'delete', 'add'])

const root = ref(null)
const { open, alignEnd, toggle, close, onKeydown, onFocusout } = useDropdown(root)
// The columns as they were when the prompt was opened, or null while it is closed.
const promptColumns = ref(null)

function pick(event, ...args) {
  close()
  emit(event, ...args)
}

function togglePrompt() {
  promptColumns.value = promptColumns.value ? null : props.columns()
}

const plural = (n, word) => `${n.toLocaleString()} ${n === 1 ? word : `${word}s`}`
</script>

<template>
  <div ref="root" class="dropdown" @keydown="onKeydown" @focusout="onFocusout">
    <button
      class="trigger"
      :class="{ on: open }"
      :disabled="disabled"
      aria-haspopup="true"
      :aria-expanded="open"
      title="Formula columns: edit, delete or add one"
      @click="toggle($event.detail === 0), (promptColumns = null)"
    >
      Formulas<span class="caret" />
    </button>
    <div v-if="open" class="panel" :class="{ end: alignEnd }" role="group" aria-label="Formula columns">
      <ul v-if="formulas.length" class="list">
        <li v-for="f in formulas" :key="f.field" class="row">
          <button class="item" :title="`Edit ${f.name}`" @click="pick('edit', f.field)">
            <span class="name-line">
              <span class="title">{{ f.name }}</span>
              <span v-if="f.hidden" class="hidden-mark">hidden</span>
              <span v-if="f.errors" class="errors">{{ plural(f.errors, 'error') }}</span>
            </span>
            <span class="formula mono">{{ f.formula }}</span>
          </button>
          <button class="icon delete" :aria-label="`Delete ${f.name}`" title="Delete formula column (⌘Z to undo)" @click="emit('delete', f.field)">
            <span class="x" />
          </button>
        </li>
      </ul>
      <p v-else class="empty">No formula columns yet. A formula works out a column from each row, like <code>Price * Qty</code>.</p>
      <div class="sep" />
      <button class="item" @click="pick('add')"><span class="title">Add formula column</span></button>
      <button class="item" :aria-expanded="!!promptColumns" @click="togglePrompt">
        <span class="title">Copy prompt for AI</span>
      </button>
      <AiPrompt v-if="promptColumns" :build="(samples) => formulaPrompt(promptColumns, samples)" @close="promptColumns = null" />
    </div>
  </div>
</template>

<style scoped src="./dropdown.css"></style>
<style scoped>
.name-line { display: flex; align-items: baseline; gap: 8px; max-width: 100%; }
.hidden-mark { padding: 0 5px; border: 1px solid var(--line); color: var(--muted-2); font-size: 11px; }
.errors { color: var(--red); font-size: 12px; font-weight: 600; white-space: nowrap; }
.formula { max-width: 100%; overflow: hidden; color: var(--muted-2); font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
</style>
