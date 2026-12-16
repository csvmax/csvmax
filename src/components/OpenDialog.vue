<script setup>
import { ref, onMounted, defineAsyncComponent } from 'vue'
import { host, connection, listFiles, isBase, demo, DEMO_OFF, viaAccess, filesOffered } from '../server.js'
import { Icon } from '../icons.js'
import { useDropdown } from './dropdown.js'

// The server's bases as cards: loaded with the first one (it reads them, and draws their icons).
const BaseList = defineAsyncComponent(() => import('./BaseList.vue'))

const props = defineProps({
  // Why the dialog opened by itself, such as a link to a file that isn't on the server; '' for none.
  note: { type: String, default: '' },
  // The server file or base open in this tab, marked among the bases; '' for none.
  openKey: { type: String, default: '' },
  // Opened from a base's menu (Open another base…): without New file.
  inBase: Boolean,
  // Nothing is open behind it (connected, only server files are worked on): it can't be closed, only left by opening
  // something or by Disconnect. A pick doesn't close it either: App does once the file is open.
  locked: Boolean,
})
// The dialog is for bases; files are opened from Server files (server-files). open-base (key) and new-base (New base…,
// encrypted or not). New file's menu: new (a blank file), upload (a file from this computer, which App uploads; one
// dropped on the dialog goes to App's drop) and paste (CSV text from the clipboard, uploaded the same way).
// disconnect: the locked dialog's way out.
const emit = defineEmits(['server-files', 'open-base', 'new', 'new-base', 'upload', 'paste', 'disconnect', 'close'])

const dialog = ref(null)
// The *.base.yaml and *.base.enc files, [{ key, size, uploaded }]; null while listed.
const bases = ref(null)
const error = ref('')

async function refresh() {
  error.value = ''
  try {
    bases.value = (await listFiles()).filter((f) => isBase(f.key))
  } catch (e) {
    error.value = `Couldn’t list the files: ${e.message}.`
  }
}

// Server files (FileManager): every file on the server, where it is offered.
const serverFiles = ref(false)
filesOffered().then((yes) => (serverFiles.value = yes))

// New file ▾: a blank file, Upload… or Paste. At the row's end, so its menu opens under its right edge.
const newMenu = ref(null)
const { open: menuOpen, toggle, close: closeMenu, onKeydown, onFocusout } = useDropdown(newMenu)

// Locked, it stays up behind whatever a pick opens (App closes it once a file is open).
function pick(event, ...args) {
  closeMenu()
  if (!props.locked) dialog.value.close()
  emit(event, ...args)
}
// Locked: no Esc, backdrop or Close. The browser closes a dialog on a second Esc whatever the page says: it comes back.
function onClose() {
  if (props.locked) dialog.value?.showModal()
  else emit('close')
}
// Esc with New file's menu open closes only the menu.
function onCancel(e) {
  if (props.locked || menuOpen.value) e.preventDefault()
}

onMounted(() => {
  dialog.value.showModal()
  // The dialog itself takes the focus, not New file (which would show its focus ring at once); Tab reaches the buttons.
  dialog.value.focus()
  refresh()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="open-dialog"
    aria-labelledby="open-title"
    tabindex="-1"
    @cancel="onCancel"
    @close="onClose"
    @pointerdown.self="locked || dialog.close()"
  >
    <div class="inner">
      <!-- Only the bases scroll: the buttons above and the footer stay in sight on a short screen. -->
      <div class="head">
        <h2 id="open-title">{{ inBase ? 'Open another base' : 'Open a base' }}</h2>
        <p v-if="note" class="error" role="alert"><span class="dot" />{{ note }}</p>
        <!-- Bases come first: New base… is the main button; New file ▾ is a quiet one at the row's end. -->
        <div class="tools">
          <button class="primary" :disabled="demo" :title="demo ? DEMO_OFF : 'A base opens several tables together; it can be encrypted'" @click="pick('new-base')">
            New base…
          </button>
          <div v-if="!inBase" ref="newMenu" class="new-menu" @keydown="onKeydown" @focusout="onFocusout">
            <button
              class="trigger quiet"
              :class="{ open: menuOpen }"
              aria-haspopup="menu"
              :aria-expanded="menuOpen"
              :disabled="demo"
              :title="demo ? DEMO_OFF : 'A new CSV or CSVY file on the server'"
              @click="toggle($event.detail === 0)"
            >
              New file<span class="caret" />
            </button>
            <div v-if="menuOpen" class="panel" role="menu" aria-label="New file">
              <button class="item" role="menuitem" @click="pick('new')"><Icon name="file-plus" />Start with a blank file</button>
              <!-- A file from this computer goes to the server first (App's upload), as does one dropped on the page. -->
              <button class="item" role="menuitem" title="Upload a CSV or CSVY file from this computer to the server, then open it. You can also drop one here." @click="pick('upload')">
                <Icon name="upload" />Upload…
              </button>
              <button class="item" role="menuitem" title="Upload CSV text from the clipboard to the server as a new file, then open it" @click="pick('paste')">
                <Icon name="clipboard" />Paste
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="body">
        <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }} <button class="link" @click="refresh">Try again</button></p>
        <p v-else-if="!bases" class="muted">Loading the bases on {{ host }}…</p>
        <div v-else-if="!bases.length" class="empty">
          <p class="lead">No bases on {{ host }} yet</p>
          <p class="muted">
            <template v-if="!demo">A base opens several tables together: make one with <strong>New base…</strong> above.</template>
            <template v-if="serverFiles"> To open a CSV or CSVY file, or any other file, use <strong>Server files</strong> below.</template>
          </p>
        </div>
        <BaseList v-else :bases="bases" :open-key="openKey" @pick="(k) => pick('open-base', k)" />
      </div>

      <div class="foot">
        <button v-if="serverFiles" class="files" :title="`Every file on ${host}: tables, folders, images, uploads`" @click="pick('server-files')">
          <Icon name="hard-drive" class="kind" />Server files
        </button>
        <span class="spacer" />
        <button v-if="locked && connection?.local" title="End npx csvmax, which serves this folder" @click="emit('disconnect')">Stop the local server</button>
        <button v-else-if="locked" :title="viaAccess ? 'Log out of Cloudflare Access' : 'Forget this server in this browser'" @click="emit('disconnect')">{{ viaAccess ? 'Log out' : 'Disconnect' }}</button>
        <button v-else @click="dialog.close()">Close</button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.open-dialog {
  width: min(760px, calc(100vw - 24px));
  max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px);
  padding: 0;
  overflow: hidden;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.open-dialog:focus { outline: none; }
/* Keyboard focus: a square ring like the buttons, not the browser's rounded one. */
.tools button:focus-visible, .foot button:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
.open-dialog::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
/* The dialog's height less its border: the body takes what the head and foot leave, and scrolls. */
.inner { display: flex; flex-direction: column; max-height: calc(100vh - 36px); max-height: calc(100dvh - 36px); }
.head { display: flex; flex: none; flex-direction: column; gap: 12px; padding: 16px 18px 12px; }
.body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 2px 18px 16px; }
.foot { display: flex; flex: none; flex-wrap: wrap; gap: 8px; padding: 12px 18px 14px; border-top: 1px solid var(--line); }
h2 { margin: 0; font-size: 16px; font-weight: 600; }
button { border: none; background: transparent; color: var(--ink); font: inherit; }
.tools { display: flex; flex-wrap: wrap; gap: 8px; }
.primary, .foot button { padding: 6px 14px; border: 1px solid var(--edge); white-space: nowrap; }
.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.primary:hover:not(:disabled) { background: var(--red); border-color: var(--red); color: #fff; }
.foot button:hover:not(:disabled) { background: var(--hover); }
/* Not available in the demo. */
.tools button:disabled, .foot button:disabled { opacity: 0.45; cursor: default; }
/* New file ▾ and its menu. */
.new-menu { position: relative; display: flex; margin-left: auto; }
.quiet { padding: 6px 10px; border: 1px solid transparent; color: var(--muted-2); white-space: nowrap; }
.quiet:hover:not(:disabled), .quiet.open { background: var(--hover); color: var(--ink); }
.trigger { display: inline-flex; align-items: center; gap: 9px; }
.caret { flex: none; width: 9px; height: 6px; background: currentColor; clip-path: polygon(0 0, 100% 0, 50% 100%); }
.panel {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  min-width: 230px;
  padding: 4px 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  font-size: 13.5px;
}
.item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 14px; text-align: left; white-space: nowrap; }
.item :deep(svg) { flex: none; font-size: 16px; color: var(--muted-2); }
.item:hover, .item:focus-visible { background: var(--hover); outline: none; }
.empty { display: flex; flex-direction: column; gap: 6px; padding: 28px 8px; text-align: center; }
.empty p { margin: 0; }
.empty .muted { max-width: 52ch; margin: 0 auto; }
.lead { font-weight: 600; }
.muted { margin: 4px 0; color: var(--muted-2); font-size: 13px; line-height: 1.5; }
.muted strong { color: var(--ink); font-weight: 600; }
.error { display: flex; align-items: center; gap: 8px; margin: 4px 0; color: var(--red); font-size: 13px; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.link { color: var(--blue); text-decoration: underline; padding: 0; }
.foot .files { display: inline-flex; align-items: center; gap: 7px; }
.kind { font-size: 16px; color: var(--muted-2); }
.foot .spacer { flex: 1; }
@media (max-width: 480px) {
  .head { padding: 14px 14px 10px; }
  .body { padding: 2px 14px 14px; }
  .foot { padding: 10px 14px 12px; }
}
</style>
