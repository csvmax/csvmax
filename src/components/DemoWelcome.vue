<script setup>
import { ref, shallowRef, onMounted, defineAsyncComponent } from 'vue'
import { welcome } from '../demo.js'
import { Reader, loadReader } from '../reader.js'

// The demo's cards of bases: loaded with the picker (they read the bases), not with the app.
const DemoBases = defineAsyncComponent(() => import('./DemoBases.vue'))

// The demo's welcome popup (demo.js welcome): what csvmax is, and that nothing in the demo is saved. text: the open
// base's welcome text (Markdown, its file's welcome:), shown by the rich reader in place of csvmax's own intro.
// picker (App, with no base open): the demo's bases as cards under the intro, in place of the Open file dialog; note
// says why it opened, as the Open file dialog's does (a link to a file that isn't there).
const props = defineProps({
  text: { type: String, default: '' },
  picker: Boolean,
  note: { type: String, default: '' },
})
// open-base (key): a card picked; browse: Browse all files… (the Open file dialog). Either closes the popup first, and
// close follows.
const emit = defineEmits(['open-base', 'browse', 'close'])

const dialog = ref(null)
const ComarkReader = shallowRef(Reader)
onMounted(async () => {
  // The reader first, so the popup opens with the base's text in it. Offline, say: csvmax's own intro.
  if (props.text && !ComarkReader.value) ComarkReader.value = await loadReader().catch(() => null)
  dialog.value.showModal()
})
function closed() {
  welcome.value = false
  emit('close')
}
function leave(event, ...args) {
  dialog.value.close()
  emit(event, ...args)
}
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog demo-welcome" :class="{ picker }" aria-labelledby="demo-title" @close="closed">
    <form method="dialog">
      <h2 id="demo-title">Welcome to the csvmax demo</h2>
      <component :is="ComarkReader" v-if="text && ComarkReader" :source="text" class="intro" />
      <p v-else>
        csvmax is a spreadsheet-style editor for CSV and CSVY files. Sort, filter, link tables into bases and query
        them with SQL, all in your browser.
      </p>
      <p>Try anything you like. Nothing in the demo is saved: your changes stay in this tab, and reloading the page clears them.</p>
      <template v-if="picker">
        <p v-if="note" class="error" role="alert"><span class="dot" />{{ note }}</p>
        <DemoBases @pick="(key) => leave('open-base', key)" />
        <div class="actions">
          <button type="button" class="browse" @click="leave('browse')">Browse all files…</button>
          <button type="submit">Close</button>
        </div>
      </template>
      <template v-else>
        <p class="note">To keep your work, connect to your own space with a read-write key.</p>
        <div class="actions">
          <button type="submit" class="primary" autofocus>Start exploring</button>
        </div>
      </template>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.demo-welcome { width: min(480px, calc(100vw - 32px)); }
.demo-welcome.picker { width: min(600px, calc(100vw - 32px)); }
p, .intro { margin: 0; font-size: 14px; line-height: 1.5; }
.note { color: var(--muted-2); font-size: 13px; }
.error { display: flex; align-items: baseline; gap: 8px; color: var(--red); font-size: 13px; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
/* Browse all files…: at the start of the row, away from Close. */
.actions .browse { margin-right: auto; }
</style>
