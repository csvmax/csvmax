<script setup>
import { ref, shallowRef, onMounted } from 'vue'
import { welcome } from '../demo.js'
import { Reader, loadReader } from '../reader.js'

// The demo's welcome popup (demo.js welcome): what csvmax is, and that nothing in the demo is saved. text: the open
// base's welcome text (Markdown, its file's welcome:), shown by the rich reader in place of csvmax's own intro.
const props = defineProps({ text: { type: String, default: '' } })

const dialog = ref(null)
const ComarkReader = shallowRef(Reader)
onMounted(async () => {
  // The reader first, so the popup opens with the base's text in it. Offline, say: csvmax's own intro.
  if (props.text && !ComarkReader.value) ComarkReader.value = await loadReader().catch(() => null)
  dialog.value.showModal()
})
const closed = () => (welcome.value = false)
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog demo-welcome" aria-labelledby="demo-title" @close="closed">
    <form method="dialog">
      <h2 id="demo-title">Welcome to the csvmax demo</h2>
      <component :is="ComarkReader" v-if="text && ComarkReader" :source="text" class="intro" />
      <p v-else>
        csvmax is a spreadsheet-style editor for CSV and CSVY files. Sort, filter, link tables into bases and query
        them with SQL, all in your browser.
      </p>
      <p>Try anything you like. Nothing in the demo is saved: your changes stay in this tab, and reloading the page clears them.</p>
      <p class="note">To keep your work, connect to your own space with a read-write key.</p>
      <div class="actions">
        <button type="submit" class="primary" autofocus>Start exploring</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.demo-welcome { width: min(480px, calc(100vw - 32px)); }
p, .intro { margin: 0; font-size: 14px; line-height: 1.5; }
.note { color: var(--muted-2); font-size: 13px; }
</style>
