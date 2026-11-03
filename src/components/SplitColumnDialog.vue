<script setup>
import { ref, computed, onMounted } from 'vue'
import { NO_FILL } from '../pickers.js'

const props = defineProps({
  // The column's name, for the heading.
  title: { type: String, default: '' },
  // How many rows the split goes through.
  rows: { type: Number, default: 0 },
  // Most columns a split may make.
  limit: { type: Number, required: true },
  // ({ separator, trim }) → { count, names, samples: [[text, parts]] }.
  preview: { type: Function, required: true },
})
const emit = defineEmits(['save', 'close'])

const SEPARATORS = [
  { label: 'Comma', value: ',' },
  { label: 'Semicolon', value: ';' },
  { label: 'Space', value: ' ' },
  { label: 'Tab', value: '\t' },
  { label: 'Line break', value: '\n' },
]

const dialog = ref(null)
const choice = ref(',')
const custom = ref('')
const trim = ref(true)
const separator = computed(() => (choice.value === 'custom' ? custom.value : choice.value))
const result = computed(() => (separator.value ? props.preview({ separator: separator.value, trim: trim.value }) : null))
const ok = computed(() => result.value && result.value.count > 1 && result.value.count <= props.limit)
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

function save(e) {
  if (!ok.value) return e.preventDefault()
  emit('save', { separator: separator.value, trim: trim.value })
}

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog
    ref="dialog"
    class="cleanup-dialog"
    aria-labelledby="split-title"
    @close="emit('close')"
    @pointerdown.self="dialog.close()"
  >
    <form method="dialog" @submit="save">
      <h2 id="split-title">Split column <span class="name">{{ title || 'untitled' }}</span></h2>

      <div class="field">
        <span>Separator</span>
        <div class="row">
          <select v-model="choice">
            <option v-for="s in SEPARATORS" :key="s.label" :value="s.value">{{ s.label }}</option>
            <option value="custom">Other…</option>
          </select>
          <input v-if="choice === 'custom'" id="split-separator" v-model="custom" v-bind="NO_FILL" name="split-separator" class="mono" spellcheck="false" placeholder="e.g. |" autofocus />
        </div>
      </div>
      <div class="checks">
        <button type="button" class="toggle" role="checkbox" :aria-checked="trim" @click="trim = !trim"><span class="check" :class="{ on: trim }" />Trim spaces around each part</button>
      </div>

      <div class="effect" aria-live="polite">
        <p v-if="!result" class="muted">Type a separator.</p>
        <p v-else-if="result.count < 2">No cell has this separator.</p>
        <p v-else-if="result.count > limit" class="bad">That would make {{ plural(result.count, 'column') }}; at most {{ limit }} can be added.</p>
        <template v-else>
          <p>
            Adds {{ plural(result.count, 'column') }} right of this one:
            <span class="mono">{{ result.names.join(', ') }}</span>
          </p>
          <ul class="samples mono">
            <li v-for="([text, parts], i) in result.samples" :key="i">{{ text }} <span class="arrow">→</span> {{ parts.map((p) => p || '·').join('  |  ') }}</li>
          </ul>
        </template>
      </div>

      <p class="note">Goes through all {{ plural(rows, 'row') }}, including rows a filter hides. This column stays as it is.</p>

      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="!ok">Split</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
