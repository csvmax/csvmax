<script setup>
import { ref, onMounted } from 'vue'

defineProps({
  // The server file both sides changed.
  name: { type: String, required: true },
})
const emit = defineEmits(['keep', 'load'])

const dialog = ref(null)
onMounted(() => dialog.value.showModal())
</script>

<template>
  <!-- No way out but the two choices: Escape would leave the file in between. -->
  <dialog ref="dialog" class="cleanup-dialog" aria-labelledby="conflict-title" @cancel.prevent>
    <form method="dialog">
      <h2 id="conflict-title">Changed on the server too</h2>
      <p class="effect">
        <span><span class="mono">{{ name }}</span> was saved from somewhere else while you had changes here that aren’t
        saved yet. Which version should stay?</span>
      </p>
      <p class="note">Keeping yours replaces the server’s version. Loading the server’s drops your unsaved changes.</p>
      <div class="actions">
        <button type="submit" @click="emit('load')">Load the server’s version</button>
        <button type="submit" class="primary" @click="emit('keep')">Keep mine (overwrite the server)</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.cleanup-dialog { width: min(580px, calc(100vw - 32px)); }
.actions { flex-wrap: wrap; }
.actions button { white-space: nowrap; }
</style>
