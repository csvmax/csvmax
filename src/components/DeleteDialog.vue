<script setup>
import { ref, onMounted } from 'vue'
import { host } from '../server.js'

const props = defineProps({
  // The server file to delete, and whether it is the one open in this tab.
  name: { type: String, required: true },
  open: Boolean,
  // async (): deletes it; what it throws shows in the dialog.
  action: { type: Function, required: true },
})
const emit = defineEmits(['close'])

const dialog = ref(null)
const error = ref('')
const busy = ref(false)

async function submit() {
  error.value = ''
  busy.value = true
  try {
    await props.action()
    dialog.value.close()
  } catch (e) {
    error.value = `Couldn’t delete it from ${host.value}: ${e.message}.`
  } finally {
    busy.value = false
  }
}

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog" aria-labelledby="delete-title" @close="emit('close')" @pointerdown.self="dialog.close()">
    <form @submit.prevent="submit">
      <h2 id="delete-title">Delete file</h2>
      <p class="effect">
        <span>Delete <span class="mono">{{ name }}</span> from {{ host }}? This can’t be undone.</span>
      </p>
      <p v-if="open" class="note">It is the file open here: it closes, and the Open file dialog shows.</p>
      <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }}</p>
      <div class="actions">
        <button type="button" autofocus @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="busy">Delete</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.error { display: flex; gap: 8px; margin: 0; color: var(--red); font-size: 13px; line-height: 1.4; }
.dot { flex: none; width: 10px; height: 10px; margin-top: 4px; background: var(--red); }
</style>
