<script setup>
import { ref, computed, onMounted, defineAsyncComponent } from 'vue'
import { host, connection, listFiles, recentFiles, isTable, isCsvy, isBase, fileTree, demo, DEMO_OFF, viaAccess, hasHistory, remoteFiles } from '../server.js'
import { Icon } from '../icons.js'
import { NO_FILL } from '../pickers.js'

// The server's bases, above its files: loaded with the first one (it reads them, and draws their icons).
const BaseList = defineAsyncComponent(() => import('./BaseList.vue'))

const props = defineProps({
  // Why the dialog opened by itself, such as a link to a file that isn't on the server; '' for none.
  note: { type: String, default: '' },
  // The server file open in this tab, marked in the list; '' for none.
  openKey: { type: String, default: '' },
  // Opened from a base's menu (Open another base…): bases and files to open, without New file…, Upload… or a file's
  // Rename, Move and Delete.
  inBase: Boolean,
  // Nothing is open behind it (connected, only server files are worked on): it can't be closed, only left by opening
  // something or by Disconnect. A pick doesn't close it either: App does once the file is open.
  locked: Boolean,
})
// move (key, 'name' or 'folder') and delete (key) ask App for Rename, Move and Delete of a file; it calls refresh after.
// open-base (key) and new-base: a base, as open-server and new are for a file; new-sealed-base: an encrypted one. upload: Upload… (a file from this
// computer, which App uploads; one dropped on the dialog goes to App's drop) and paste (CSV text from the clipboard,
// uploaded the same way). disconnect: the locked dialog's way out.
const emit = defineEmits(['server-files', 'open-server', 'open-base', 'new', 'new-base', 'new-sealed-base', 'move', 'delete', 'history', 'upload', 'paste', 'disconnect', 'close'])

const dialog = ref(null)
const files = ref(null)
// The *.base.yaml and *.base.enc files, [{ key, size, uploaded }].
const bases = ref([])
const error = ref('')
const query = ref('')
// Folder paths the user opened; while searching, folders with matches open by themselves.
const expanded = ref(new Set())

async function refresh() {
  error.value = ''
  try {
    const all = await listFiles()
    bases.value = all.filter((f) => isBase(f.key))
    files.value = all.filter((f) => isTable(f.key))
  } catch (e) {
    error.value = `Couldn’t list the files: ${e.message}.`
  }
}

// A file's Rename, Move and Delete in the demo: disabled, saying why.
const off = computed(() => (demo.value ? { disabled: true, title: DEMO_OFF } : {}))
// History… beside them, on a server that keeps it (csvmax's own on Cloudflare).
const history = ref(false)
hasHistory().then((yes) => (history.value = yes))
// Server files (FileManager), on a remote server: all its files, not only tables and bases.
const serverFiles = ref(false)
remoteFiles().then((yes) => (serverFiles.value = yes))

const byKey = computed(() => new Map((files.value ?? []).map((f) => [f.key, f])))
const recent = computed(() => recentFiles().filter((k) => byKey.value.has(k)))

/** The tree flattened into the rows shown: folders first, then files, by name; only matches while searching. */
const rows = computed(() => fileTree(files.value ?? [], { query: query.value, expanded: expanded.value }))

function toggle(path) {
  const next = new Set(expanded.value)
  next.has(path) ? next.delete(path) : next.add(path)
  expanded.value = next
}

const size = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
const when = (iso) => {
  const d = new Date(iso)
  return isNaN(d) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

// Locked, it stays up behind whatever a pick opens (App closes it once a file is open).
function pick(event, ...args) {
  if (!props.locked) dialog.value.close()
  emit(event, ...args)
}
// Locked: no Esc, backdrop or Close. The browser closes a dialog on a second Esc whatever the page says: it comes back.
function onClose() {
  if (props.locked) dialog.value?.showModal()
  else emit('close')
}

onMounted(() => {
  dialog.value.showModal()
  refresh()
})
defineExpose({ refresh })
</script>

<template>
  <dialog
    ref="dialog"
    class="open-dialog"
    aria-labelledby="open-title"
    @cancel="locked && $event.preventDefault()"
    @close="onClose"
    @pointerdown.self="locked || dialog.close()"
  >
    <div class="inner">
      <h2 id="open-title">{{ inBase ? 'Open a base or file' : 'Open file' }}</h2>
      <p v-if="note" class="error" role="alert"><span class="dot" />{{ note }}</p>

      <div class="pane">
        <div class="tools">
          <input id="file-search" v-model="query" v-bind="NO_FILL" name="file-search" type="search" placeholder="Search files…" aria-label="Search files" autofocus />
          <button v-if="!inBase" class="primary" :disabled="demo" :title="demo ? DEMO_OFF : undefined" @click="pick('new', files)">New file…</button>
          <button :class="inBase ? 'primary' : 'second'" :disabled="demo" :title="demo ? DEMO_OFF : undefined" @click="pick('new-base')">New base…</button>
          <button
            class="second sealed"
            :disabled="demo"
            :title="demo ? DEMO_OFF : 'A base whose tables and settings are encrypted in this browser with a passphrase'"
            @click="pick('new-sealed-base')"
          >
            <Icon name="lock" />New encrypted base…
          </button>
        </div>
        <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }} <button class="link" @click="refresh">Try again</button></p>
        <p v-else-if="!files" class="muted">Loading the files on {{ host }}…</p>
        <template v-else>
          <BaseList v-if="bases.length" :bases="bases" :query="query" :open-key="openKey" @pick="(k) => pick('open-base', k)" />
          <section v-if="recent.length && !query.trim()" class="recent" aria-label="Recent">
            <h3>Recent</h3>
            <div v-for="k in recent" :key="k" class="item">
              <button class="row file" @click="pick('open-server', k)">
                <Icon :name="isCsvy(k) ? 'file-csvy' : 'file-csv'" class="kind" /><span class="name">{{ k }}</span>
                <span v-if="k === openKey" class="open-mark">open</span>
                <span class="meta">{{ when(byKey.get(k).uploaded) }}</span>
              </button>
              <span v-if="!inBase" class="acts">
                <button v-if="history" :aria-label="`History of ${k}`" @click="emit('history', k)">History</button>
                <button :aria-label="`Rename ${k}`" v-bind="off" @click="emit('move', k, 'name')">Rename</button>
                <button :aria-label="`Move ${k}`" v-bind="off" @click="emit('move', k, 'folder')">Move</button>
                <button :aria-label="`Delete ${k}`" class="del" v-bind="off" @click="emit('delete', k)">Delete</button>
              </span>
            </div>
          </section>
          <h3 v-if="(recent.length || bases.length) && !query.trim()">All files</h3>
          <div class="tree" role="tree" aria-label="Files on the server">
            <div v-for="r in rows" :key="r.type + r.path" class="item">
              <button
                class="row"
                :class="r.type"
                role="treeitem"
                :aria-expanded="r.type === 'folder' ? r.open : undefined"
                :style="{ paddingLeft: `${10 + r.depth * 18}px` }"
                @click="r.type === 'folder' ? toggle(r.path) : pick('open-server', r.path)"
              >
                <span class="caret" :class="{ open: r.open, none: r.type !== 'folder' }" />
                <Icon :name="r.type === 'folder' ? 'folder' : isCsvy(r.path) ? 'file-csvy' : 'file-csv'" class="kind" :class="r.type" />
                <span class="name">{{ r.name }}</span>
                <span v-if="r.path === openKey" class="open-mark">open</span>
                <span v-if="r.file" class="meta">{{ size(r.file.size) }} · {{ when(r.file.uploaded) }}</span>
              </button>
              <span v-if="r.file && !inBase" class="acts">
                <button v-if="history" :aria-label="`History of ${r.path}`" @click="emit('history', r.path)">History</button>
                <button :aria-label="`Rename ${r.path}`" v-bind="off" @click="emit('move', r.path, 'name')">Rename</button>
                <button :aria-label="`Move ${r.path}`" v-bind="off" @click="emit('move', r.path, 'folder')">Move</button>
                <button :aria-label="`Delete ${r.path}`" class="del" v-bind="off" @click="emit('delete', r.path)">Delete</button>
              </span>
            </div>
            <p v-if="!rows.length" class="muted">
              {{ query.trim() ? 'No .csv or .csvy file matches.' : 'No .csv or .csvy files on the server yet.' }}
            </p>
          </div>
        </template>
      </div>

      <div class="foot">
        <button v-if="serverFiles" class="files" :title="`Every file on ${host}: folders, images, uploads, public links`" @click="pick('server-files')">
          <Icon name="folder" class="kind folder" />Server files
        </button>
        <!-- A file from this computer goes to the server first (App's upload), as does one dropped on the page. -->
        <button
          v-if="!inBase"
          :disabled="demo"
          :title="demo ? DEMO_OFF : 'Upload a CSV or CSVY file from this computer to the server, then open it. You can also drop one here.'"
          @click="pick('upload')"
        >
          Upload…
        </button>
        <button v-if="!inBase" :disabled="demo" :title="demo ? DEMO_OFF : 'Upload CSV text from the clipboard to the server as a new file, then open it'" @click="pick('paste')">
          Paste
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
  width: min(620px, calc(100vw - 32px));
  max-height: calc(100vh - 64px);
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.open-dialog::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
.inner { display: flex; flex-direction: column; gap: 12px; padding: 16px 18px 14px; max-height: calc(100vh - 68px); }
h2 { margin: 0; font-size: 16px; font-weight: 600; }
h3 { margin: 4px 0 2px; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted-2); }
button { border: none; background: transparent; color: var(--ink); font: inherit; }
.pane { display: flex; flex-direction: column; gap: 6px; min-height: 260px; overflow: auto; }
.tools { display: flex; gap: 8px; margin-bottom: 4px; }
.tools input {
  flex: 1;
  min-width: 0;
  padding: 5px 10px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
}
.tools input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.primary, .foot button { padding: 6px 14px; border: 1px solid var(--edge); }
.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.primary:hover:not(:disabled) { background: var(--red); border-color: var(--red); color: #fff; }
.second { padding: 6px 14px; border: 1px solid var(--edge); }
.second:hover:not(:disabled) { background: var(--hover); }
.second.sealed { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
/* Not available in the demo. */
.tools button:disabled { opacity: 0.45; cursor: default; }
.foot button:hover:not(:disabled) { background: var(--hover); }
.recent, .tree { display: flex; flex-direction: column; }
.recent { margin-bottom: 6px; }
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 30px;
  padding: 4px 10px;
  text-align: left;
}
.row:hover, .row:focus-visible { background: var(--hover); outline: none; }
.name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name.mono { font-size: 12.5px; }
.folder .name { font-weight: 600; }
.meta { flex: none; color: var(--muted); font-size: 12px; }
.caret {
  flex: none;
  width: 8px;
  height: 10px;
  background: currentColor;
  clip-path: polygon(0 0, 100% 50%, 0 100%);
  transition: transform 0.1s;
}
.caret.open { transform: rotate(90deg); }
.caret.none { visibility: hidden; }
.recent .row { padding-left: 10px; }
/* A file's Rename, Move and Delete: at the row's end while it is hovered or focused (always on touch screens). */
.item { display: flex; align-items: center; }
/* The row gives way to the actions: its name shortens with … instead of the list scrolling sideways. */
.item > .row { flex: 1; min-width: 0; }
.item:hover, .item:focus-within { background: var(--hover); }
.item .row:hover, .item .row:focus-visible { background: none; }
.acts { display: none; flex: none; gap: 2px; padding-right: 6px; }
.item:hover .acts, .item:focus-within .acts { display: flex; }
.acts button { padding: 2px 8px; font-size: 12.5px; color: var(--muted-2); }
.acts button:disabled { opacity: 0.5; cursor: default; }
.acts button:hover:not(:disabled), .acts button:focus-visible { background: var(--surface); color: var(--ink); outline: 1px solid var(--edge); outline-offset: -1px; }
.acts .del:hover:not(:disabled), .acts .del:focus-visible { color: var(--red); }
@media (hover: none) { .acts { display: flex; } }
.open-mark { flex: none; padding: 0 6px; border: 1px solid var(--line); color: var(--muted-2); font-size: 11px; }
/* File and folder icons (icons.js), centered on the name's line by the row's align-items. */
.kind { font-size: 16px; color: var(--muted-2); }
.kind.folder { color: var(--ink); }
.kind.folder :deep(path) { fill: var(--yellow); }
.muted { margin: 4px 0; color: var(--muted-2); font-size: 13px; }
.error { display: flex; align-items: center; gap: 8px; margin: 4px 0; color: var(--red); font-size: 13px; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.link { color: var(--blue); text-decoration: underline; padding: 0; }
.foot { display: flex; gap: 8px; }
.foot .files { display: inline-flex; align-items: center; gap: 7px; }
.foot .spacer { flex: 1; }
.foot button:disabled { opacity: 0.45; cursor: default; }
</style>
