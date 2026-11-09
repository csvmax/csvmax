<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { connection, host, connect, listFiles, fileTree, pathKey, isImageKey, isMarkdownKey } from '../server.js'
import { Icon } from '../icons.js'
import { NO_FILL } from '../pickers.js'

// The Server path picker: a cell's path from the server root, picked from the server's files as the Open file
// dialog shows them (a tree, a search that opens folders with matches), only the kind the column takes (types.js
// PATH_PICKS), or typed in the Path box. Not connected, it offers to connect right here; the Path box works
// either way. Opened with server.js pickPath; done(path) or done(null) for cancel.
const props = defineProps({
  value: { type: String, default: '' },
  pick: { type: String, default: 'all' },
})
const emit = defineEmits(['done'])

const TITLES = { all: 'Pick a file', images: 'Pick an image', markdown: 'Pick a Markdown file', folders: 'Pick a folder' }
const NONE = { all: 'No files', images: 'No images', markdown: 'No Markdown files', folders: 'No folders' }
const fits = { all: () => true, images: isImageKey, markdown: isMarkdownKey, folders: () => true }[props.pick] ?? (() => true)

const dialog = ref(null)
const path = ref(props.value)
const query = ref('')
const files = ref(null)
const error = ref('')
// Folders opened by hand: the current path's to start with.
const current = pathKey(props.value)
const parts = current.split('/')
const expanded = ref(new Set(parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'))))
const folders = props.pick === 'folders'

async function refresh() {
  error.value = ''
  files.value = null
  try {
    files.value = await listFiles()
  } catch (e) {
    error.value = `Couldn’t list the files: ${e.message}.`
  }
}

const rows = computed(() =>
  fileTree((files.value ?? []).filter((f) => folders || fits(f.key)), { query: query.value, expanded: expanded.value, folders })
)
function toggle(p) {
  const next = new Set(expanded.value)
  next.has(p) ? next.delete(p) : next.add(p)
  expanded.value = next
}
const kindIcon = (r) => (r.type === 'folder' ? 'folder' : isImageKey(r.path) ? 'file-image' : isMarkdownKey(r.path) ? 'file-text' : 'file')

// Connecting from here, when not connected.
const connecting = ref(false)
const url = ref('')
const token = ref('')
const connectError = ref('')
const testing = ref(false)
async function startConnect() {
  connecting.value = true
  await nextTick()
  dialog.value.querySelector('#picker-url')?.focus()
}
async function connectNow() {
  connectError.value = ''
  testing.value = true
  try {
    await connect(url.value, token.value)
    token.value = ''
    connecting.value = false
    refresh()
  } catch (e) {
    connectError.value = e.message
  } finally {
    testing.value = false
  }
}

let answered = false
function done(value) {
  answered = true
  emit('done', value)
  dialog.value?.close()
}
const use = () => done(pathKey(path.value))
const onClose = () => answered || emit('done', null)

onMounted(() => {
  dialog.value.showModal()
  if (connection.value) refresh()
})
</script>

<template>
  <dialog ref="dialog" class="path-picker" aria-labelledby="picker-title" @close="onClose" @keydown.esc.stop @pointerdown.self="dialog.close()">
    <form @submit.prevent="use">
      <h2 id="picker-title">{{ TITLES[pick] ?? TITLES.all }}</h2>
      <template v-if="connection">
        <input id="picker-search" v-model="query" v-bind="NO_FILL" name="picker-search" type="search" :placeholder="`Search ${host}…`" aria-label="Search files" autofocus />
        <div class="tree" role="tree" :aria-label="`Files on ${host}`">
          <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }} <button type="button" class="link" @click="refresh">Try again</button></p>
          <p v-else-if="!files" class="muted">Loading the files on {{ host }}…</p>
          <template v-else>
            <div v-for="r in rows" :key="r.type + r.path" class="item" :class="{ current: r.path === current }">
              <button
                v-if="folders"
                type="button"
                class="caret-button"
                :tabindex="-1"
                :aria-label="r.open ? `Close ${r.path}` : `Open ${r.path}`"
                :disabled="r.empty"
                :style="{ marginLeft: `${4 + r.depth * 18}px` }"
                @click="toggle(r.path)"
              >
                <span class="caret" :class="{ open: r.open, none: r.empty }" />
              </button>
              <button
                type="button"
                class="row"
                role="treeitem"
                :aria-expanded="r.type === 'folder' && !folders ? r.open : undefined"
                :style="folders ? {} : { paddingLeft: `${10 + r.depth * 18}px` }"
                @click="r.type === 'folder' && !folders ? toggle(r.path) : done(r.path)"
              >
                <span v-if="!folders" class="caret" :class="{ open: r.open, none: r.type !== 'folder' }" />
                <Icon :name="kindIcon(r)" class="kind" :class="r.type" />
                <span class="name">{{ r.name }}</span>
                <span v-if="r.path === current" class="mark">now</span>
              </button>
            </div>
            <p v-if="!rows.length" class="muted">{{ query.trim() ? 'Nothing matches.' : `${NONE[pick] ?? NONE.all} on the server.` }}</p>
          </template>
        </div>
      </template>
      <div v-else class="offline">
        <p>Connect to your server to browse files.</p>
        <button v-if="!connecting" type="button" class="primary" @click="startConnect">Connect</button>
        <div v-else class="connect">
          <label class="field">
            <span>Server URL</span>
            <input id="picker-url" v-model="url" type="url" placeholder="https://files.example.com" autocomplete="url" spellcheck="false" @keydown.enter.prevent="connectNow" />
          </label>
          <label class="field">
            <span>Bearer token</span>
            <input v-model="token" type="password" autocomplete="off" spellcheck="false" @keydown.enter.prevent="connectNow" />
          </label>
          <p v-if="connectError" class="error" role="alert"><span class="dot" />{{ connectError }}</p>
          <div class="row-actions">
            <button type="button" @click="connecting = false">Cancel</button>
            <button type="button" class="primary" :disabled="testing" @click="connectNow">{{ testing ? 'Connecting…' : 'Connect' }}</button>
          </div>
        </div>
      </div>

      <label class="field">
        <span>Path</span>
        <input id="picker-path" v-model="path" v-bind="NO_FILL" name="picker-path" class="mono" spellcheck="false" :placeholder="folders ? 'folder/subfolder' : 'folder/name.md'" />
      </label>
      <p class="note">From the server root, like <span class="mono">personal/books/notes/dune.md</span>. Type or edit it by hand, or pick above.</p>
      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary">Use this path</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.path-picker {
  width: min(560px, calc(100vw - 32px));
  max-height: calc(100vh - 64px);
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.path-picker::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 10px; padding: 16px 18px 18px; max-height: calc(100vh - 68px); }
h2 { margin: 0; font-size: 16px; font-weight: 600; }
p { margin: 0; }
button { border: none; background: transparent; color: var(--ink); font: inherit; }
input {
  padding: 5px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
}
input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.tree { display: flex; flex-direction: column; min-height: 200px; max-height: 340px; overflow: auto; border: 1px solid var(--line); }
.item { display: flex; align-items: center; }
.item:hover, .item:focus-within { background: var(--hover); }
.item.current { box-shadow: inset 3px 0 0 var(--blue); }
.row { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; min-height: 30px; padding: 4px 10px; text-align: left; }
.row:focus-visible { outline: 2px solid var(--blue); outline-offset: -2px; }
.caret-button { display: flex; align-items: center; justify-content: center; flex: none; width: 18px; height: 26px; padding: 0; }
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
.name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.folder + .name, .kind.folder ~ .name { font-weight: 600; }
.kind { font-size: 16px; color: var(--muted-2); }
.kind.folder { color: var(--ink); }
.kind.folder :deep(path) { fill: var(--yellow); }
.mark { flex: none; padding: 0 6px; border: 1px solid var(--line); color: var(--muted-2); font-size: 11px; }
.muted { margin: 8px 10px; color: var(--muted-2); font-size: 13px; }
.error { display: flex; align-items: center; gap: 8px; margin: 8px 10px; color: var(--red); font-size: 13px; line-height: 1.4; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.link { padding: 0; color: var(--blue); text-decoration: underline; }
.offline { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 14px; border: 1px dashed var(--line); }
.connect { display: flex; flex-direction: column; gap: 8px; align-self: stretch; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.field > span { font-weight: 600; }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
.note { color: var(--muted); font-size: 12.5px; }
.note .mono { color: var(--ink); font-size: 12px; }
.actions, .row-actions { display: flex; justify-content: flex-end; gap: 8px; }
.actions button, .row-actions button, .offline > .primary { padding: 6px 16px; border: 1px solid var(--edge); }
.actions button:hover:not(:disabled), .row-actions button:hover:not(:disabled) { background: var(--hover); }
.primary { font-weight: 600; background: var(--fill) !important; border-color: var(--fill) !important; color: var(--fill-ink) !important; }
.primary:hover:not(:disabled) { background: var(--red) !important; border-color: var(--red) !important; color: #fff !important; }
button:disabled { opacity: 0.6; cursor: default; }
</style>
