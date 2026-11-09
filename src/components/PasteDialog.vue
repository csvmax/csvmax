<script setup>
import { ref, onMounted } from 'vue'

const props = defineProps({
  // What the paste has more of than fits: 'columns' right of where it lands, or 'rows' below.
  kind: { type: String, required: true },
  count: { type: Number, required: true },
})
// answer: 'add', 'skip' (the extra cells are left out) or null (Escape: no paste at all).
const emit = defineEmits(['answer'])

const dialog = ref(null)
let answer = null
const plural = (n, one) => `${n.toLocaleString()} ${n === 1 ? one : `${one}s`}`
const close = (a) => {
  answer = a
  dialog.value.close()
}

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog" aria-labelledby="paste-title" @close="emit('answer', answer)">
    <form method="dialog" @submit.prevent="close('add')">
      <h2 id="paste-title">{{ kind === 'columns' ? 'Wider paste' : 'Taller paste' }}</h2>
      <p class="effect">
        <span v-if="kind === 'columns'">
          Pasted data is {{ plural(count, 'column') }} wider than the table. Add {{ plural(count, 'new text column') }}?
        </span>
        <span v-else>
          Pasted data is {{ plural(count, 'row') }} taller than the rows below. Add {{ plural(count, 'new row') }}?
        </span>
      </p>
      <p class="note">Otherwise the extra {{ kind }} are skipped. Escape cancels the paste.</p>
      <div class="actions">
        <button type="button" @click="close('skip')">Skip them</button>
        <button type="submit" class="primary" autofocus>Add {{ plural(count, kind === 'columns' ? 'column' : 'row') }}</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
