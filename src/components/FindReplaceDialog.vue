<script setup>
import { ref, computed, onMounted } from 'vue'
import { NO_FILL } from '../pickers.js'

const props = defineProps({
  // The column's name, for the heading.
  title: { type: String, default: '' },
  // How many rows the replace goes through: all of them, filtered out or not.
  rows: { type: Number, default: 0 },
  // ({ find, replace, matchCase, regex }) → { error } or { matches, cells, samples: [[from, to]] }.
  preview: { type: Function, required: true },
})
const emit = defineEmits(['save', 'close'])

const dialog = ref(null)
const find = ref('')
const replace = ref('')
const matchCase = ref(false)
const regex = ref(false)
const options = () => ({ find: find.value, replace: replace.value, matchCase: matchCase.value, regex: regex.value })
const result = computed(() => (find.value ? props.preview(options()) : null))
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

function save(e) {
  if (!result.value?.cells) return e.preventDefault()
  emit('save', options())
}

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog
    ref="dialog"
    class="cleanup-dialog"
    aria-labelledby="find-replace-title"
    @close="emit('close')"
    @pointerdown.self="dialog.close()"
  >
    <form method="dialog" @submit="save">
      <h2 id="find-replace-title">Find and replace <span class="name">{{ title || 'untitled' }}</span></h2>

      <label class="field">
        <span>Find</span>
        <input id="find-text" v-model="find" v-bind="NO_FILL" name="find-text" class="mono" spellcheck="false" autofocus />
      </label>
      <label class="field">
        <span>Replace with</span>
        <input id="replace-text" v-model="replace" v-bind="NO_FILL" name="replace-text" class="mono" spellcheck="false" />
      </label>
      <div class="checks">
        <button type="button" class="toggle" role="checkbox" :aria-checked="matchCase" @click="matchCase = !matchCase"><span class="check" :class="{ on: matchCase }" />Match case</button>
        <button type="button" class="toggle" role="checkbox" :aria-checked="regex" @click="regex = !regex"><span class="check" :class="{ on: regex }" />Regular expression</button>
      </div>

      <div class="effect" aria-live="polite">
        <p v-if="!result" class="muted">Type the text to find.</p>
        <p v-else-if="result.error" class="bad">{{ result.error }}</p>
        <template v-else-if="result.cells">
          <p>{{ plural(result.matches, 'match', 'matches') }} in {{ plural(result.cells, 'cell') }}.</p>
          <ul class="samples mono">
            <li v-for="([from, to], i) in result.samples" :key="i">{{ from }} <span class="arrow">→</span> {{ to || '(empty)' }}</li>
          </ul>
        </template>
        <p v-else>No matches.</p>
      </div>

      <p class="note">
        Goes through all {{ plural(rows, 'row') }}, including rows a filter hides.<template v-if="regex"> Use $1, $2… for groups.</template>
      </p>

      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="!result?.cells">Replace</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
