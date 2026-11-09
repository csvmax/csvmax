<script setup>
import { ref, onMounted } from 'vue'

defineProps({
  // The open server file, which is no longer on the server; where it went, when this browser moved it, else ''.
  name: { type: String, required: true },
  movedTo: { type: String, default: '' },
  // There are changes here that aren't on the server.
  edited: Boolean,
})
const emit = defineEmits(['open', 'fork', 'close-file'])

const dialog = ref(null)
onMounted(() => dialog.value.showModal())
</script>

<template>
  <!-- No way out but the choices: Escape would leave the file open with nowhere to save to. -->
  <dialog ref="dialog" class="cleanup-dialog" aria-labelledby="gone-title" @cancel.prevent>
    <form method="dialog">
      <h2 id="gone-title">{{ movedTo ? 'Moved on the server' : 'Gone from the server' }}</h2>
      <p class="effect">
        <span v-if="movedTo">
          <span class="mono">{{ name }}</span> was moved to <span class="mono">{{ movedTo }}</span> from another tab.
        </span>
        <span v-else>
          <span class="mono">{{ name }}</span> is no longer on the server: it was deleted or moved from another tab or
          device. Autosave is paused until you choose.
        </span>
      </p>
      <p class="note">
        <template v-if="edited">You have changes here that aren’t saved. </template>
        <template v-if="movedTo">Opening it there loads it as it is on the server{{ edited ? ', without them' : '' }}. </template>
        A copy uploads {{ edited ? 'your version' : 'this file' }} as a new file, which you go on editing.
      </p>
      <div class="actions">
        <button type="submit" @click="emit('close-file')">{{ edited ? 'Close it (discard my edits)' : 'Close it' }}</button>
        <button type="submit" :class="{ primary: !movedTo }" @click="emit('fork')">Save {{ edited ? 'mine' : 'it' }} as a copy…</button>
        <button v-if="movedTo" type="submit" class="primary" @click="emit('open')">Open {{ movedTo.split('/').at(-1) }}</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.cleanup-dialog { width: min(560px, calc(100vw - 32px)); }
.actions { flex-wrap: wrap; }
.actions button { white-space: nowrap; }
</style>
