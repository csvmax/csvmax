<script setup>
import { ref, shallowRef, onMounted, defineAsyncComponent } from 'vue'
import { welcome, welcomeAgain } from '../demo.js'
import { Reader, loadReader } from '../reader.js'

// The demo's cards of bases: loaded with the picker (they read the bases), not with the app.
const DemoBases = defineAsyncComponent(() => import('./DemoBases.vue'))

// The demo's welcome popup (demo.js welcome): what csvmax is, and that nothing in the demo is saved. text: the open
// base's welcome text (Markdown, its file's welcome:), which says what that base is: shown by the rich reader after
// one line on what csvmax is, in place of csvmax's own intro. picker (App with no base open, and BaseApp's Open
// another base…): the demo's bases as cards under the intro, in place of the Open file dialog, closed with its × (or
// Esc); note says why it opened, as the Open file dialog's does (a link to a file that isn't there).
const props = defineProps({
  text: { type: String, default: '' },
  picker: Boolean,
  note: { type: String, default: '' },
})
// open-base (key): a card picked, which closes the popup first; close follows.
const emit = defineEmits(['open-base', 'close'])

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
      <div class="head">
        <h2 id="demo-title">Welcome to the CSVmax demo</h2>
        <button v-if="picker" type="submit" class="close" title="Close (Esc)" aria-label="Close"><span class="x" /></button>
      </div>
      <template v-if="text && ComarkReader">
        <p>CSVmax is a spreadsheet-style editor for CSV and CSVY files, in your browser.</p>
        <component :is="ComarkReader" :source="text" class="intro" />
      </template>
      <p v-else>
        CSVmax is a spreadsheet-style editor for CSV and CSVY files. Sort, filter, link tables into bases and query
        them with SQL, all in your browser.
      </p>
      <p>Try anything you like. Nothing in the demo is saved: your changes stay in this tab, and reloading the page clears them.</p>
      <template v-if="picker">
        <p v-if="note" class="error" role="alert"><span class="dot" />{{ note }}</p>
        <DemoBases @pick="(key) => leave('open-base', key)" />
      </template>
      <template v-else>
        <p class="note">To keep your work, connect to your own space with a read-write key.</p>
        <div class="actions">
          <button type="submit" class="primary" autofocus>{{ welcomeAgain ? 'Continue exploring' : 'Start exploring' }}</button>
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
/* The picker's ×, at the title's end, as the other dialogs' close buttons. */
.head { display: flex; align-items: flex-start; gap: 12px; }
.head h2 { flex: 1; }
.close { display: grid; flex: none; place-items: center; width: 28px; height: 28px; margin: -4px -6px 0 0; padding: 0; }
.close:hover, .close:focus-visible { background: var(--hover); }
.x { position: relative; width: 14px; height: 14px; }
.x::before, .x::after { content: ''; position: absolute; top: 6px; left: -1px; width: 16px; height: 2px; background: currentColor; transform: rotate(45deg); }
.x::after { transform: rotate(-45deg); }
/* The picker's last part is the cards: a little more room under them, as the actions row had. */
.picker form { padding-bottom: 22px; }
</style>
