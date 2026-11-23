<script setup>
import { ref, onMounted } from 'vue'

defineProps({
  // The server file saved from somewhere else while this tab had unsaved changes to it.
  name: { type: String, required: true },
  // No Save mine as a copy (an encrypted base's table: a copy would be a readable file on the server).
  noCopy: Boolean,
})
const emit = defineEmits(['load', 'keep', 'fork'])

const dialog = ref(null)
onMounted(() => dialog.value.showModal())
</script>

<template>
  <!-- No way out but the three choices: Escape would leave the file in between, with autosave stopped. -->
  <dialog ref="dialog" class="cleanup-dialog" aria-labelledby="conflict-title" @cancel.prevent>
    <form method="dialog">
      <h2 id="conflict-title">Changed on the server too</h2>
      <p class="effect">
        <span><span class="mono">{{ name }}</span> was saved from another tab or device since this tab opened or
        last saved it, and you have changes here that aren’t saved yet. Autosave is paused until you choose.</span>
      </p>
      <p class="note">
        Reloading drops your unsaved changes. Overwriting replaces the server’s version with yours. A copy keeps both:
        yours goes to a new file, which you go on editing.
      </p>
      <div class="actions">
        <button type="submit" @click="emit('load')">Reload theirs (discard my edits)</button>
        <button type="submit" @click="emit('keep')">Overwrite with mine</button>
        <button v-if="!noCopy" type="submit" class="primary" @click="emit('fork')">Save mine as a copy…</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.cleanup-dialog { width: min(660px, calc(100vw - 32px)); }
.actions { flex-wrap: wrap; }
.actions button { white-space: nowrap; }
</style>
