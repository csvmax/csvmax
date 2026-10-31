<script setup>
import { ref, onMounted } from 'vue'

const props = defineProps({
  // Rows that repeat an earlier row exactly, and all rows.
  count: { type: Number, required: true },
  rows: { type: Number, required: true },
})
const emit = defineEmits(['save', 'close'])

const dialog = ref(null)
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog
    ref="dialog"
    class="cleanup-dialog"
    aria-labelledby="dedupe-title"
    @close="emit('close')"
    @pointerdown.self="dialog.close()"
  >
    <form method="dialog" @submit="count && emit('save')">
      <h2 id="dedupe-title">Remove duplicate rows</h2>

      <div class="effect" aria-live="polite">
        <p v-if="count">
          {{ plural(count, 'row') }} of {{ rows.toLocaleString() }} {{ count === 1 ? 'repeats' : 'repeat' }} an earlier row exactly.
          Removing {{ count === 1 ? 'it' : 'them' }} keeps the first of each.
        </p>
        <p v-else>No two rows are exactly the same.</p>
      </div>

      <p class="note">Compares every column in the file, hidden ones included, across all rows, including rows a filter hides. Formula columns aren't compared.</p>

      <div class="actions">
        <button type="button" @click="dialog.close()">{{ count ? 'Cancel' : 'Close' }}</button>
        <button v-if="count" type="submit" class="primary">Remove {{ plural(count, 'row') }}</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
