<script setup>
import { ref, computed, onMounted } from 'vue'
import { host, listFiles, keyProblem } from '../server.js'
import ComboBox from './ComboBox.vue'
import { NO_FILL } from '../pickers.js'
import { Icon } from '../icons.js'

const props = defineProps({
  // 'new' for New file (an existing key is refused), 'upload' for a local file or the table stored in this browser,
  // uploaded as it is (App then asks whether to open it), 'copy' for Save a copy to server…
  // and 'fork' for Save mine as a copy, when the server's copy changed too (an existing key is overwritten after
  // asking; a copy never goes over the open file, current). 'gone' is Save mine as a copy when the open file, current,
  // is gone from the server: the copy may take its old path. 'move' is Rename / Move… of current, in its format; a
  // file already at the new path is replaced only after asking. 'base' is New base…: a .base.yaml file, or with its
  // Encrypted box a .base.enc file whose passphrase is asked next (an existing key is refused), created by action (key). 'table' is New table… in a base's Edit details: always a CSVY file (an
  // existing key is refused), created by action (key). 'sealed' is the file Encrypt this base… makes: a .base.enc
  // file (an existing key is refused), whose passphrase is asked next by action (key). 'decrypt' is Decrypt…: a .base.yaml file (an existing key is refused), with the tables' CSVY
  // files beside it.
  mode: { type: String, default: 'new' },
  // Upload: the name to start from, without its extension, and whether CSVY is picked at first.
  name: { type: String, default: '' },
  csvy: Boolean,
  // Save a copy and fork: the open server file's key. The copy starts in its folder as "<name> copy", in its format.
  // Move and gone: the file to move, or the one that is gone, which starts as it is.
  current: { type: String, default: '' },
  // Move: the field to start in, 'name' or 'folder'.
  focus: { type: String, default: 'name' },
  // The folder to start in, without current.
  folder: { type: String, default: '' },
  // async (key, csvy): creates or uploads the file; what it throws shows in the dialog. Move: async (key, overwrite),
  // which throws a ServerError with status 409 when the key is taken and overwrite is false.
  action: { type: Function, required: true },
})
const emit = defineEmits(['close'])

const dialog = ref(null)
const [, startDir = '', startName = '', startExt = ''] = props.current.match(/^(?:(.*)\/)?(.*?)(?:\.(csvy?))?$/i) ?? []
const folder = ref(props.current ? startDir : props.folder)
const moving = props.mode === 'move'
const base = ref(moving || props.mode === 'gone' ? startName : props.current ? `${startName} copy` : props.name)
const format = ref(props.current ? (startExt.toLowerCase() === 'csvy' ? 'csvy' : 'csv') : props.csvy || props.mode === 'table' ? 'csvy' : 'csv')
const files = ref([])
const error = ref('')
const busy = ref(false)
// The key the user was asked about overwriting; a second submit with it goes ahead.
const confirming = ref('')

const folders = computed(() => [...new Set(files.value.flatMap((f) => f.key.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))))].sort())
// New base's Encrypted box: a .base.enc file in place of a .base.yaml one.
const encrypted = ref(false)
const sealed = computed(() => props.mode === 'sealed' || (props.mode === 'base' && encrypted.value))
const newBase = computed(() => props.mode === 'decrypt' || (props.mode === 'base' && !encrypted.value))
// New file, New base, Encrypt this base, New table and Decrypt: a key that is taken is refused.
const fresh = ['new', 'base', 'table', 'sealed', 'decrypt'].includes(props.mode)
const key = computed(() => {
  const dir = folder.value.trim().replace(/^\/+|\/+$/g, '')
  const file = base.value.trim().replace(newBase.value ? /(\.base)?\.ya?ml$/i : sealed.value ? /(\.base)?\.enc$/i : /\.csvy?$/i, '')
  return file ? `${dir ? `${dir}/` : ''}${file}.${newBase.value ? 'base.yaml' : sealed.value ? 'base.enc' : format.value}` : ''
})

// Move within the same folder: a rename.
const folderOf = (k) => k.split('/').slice(0, -1).join('/')
const renaming = computed(() => !key.value || folderOf(key.value) === folderOf(props.current))

async function submit() {
  error.value = ''
  const problem = keyProblem(key.value)
  if (problem) return (error.value = problem)
  if (moving && key.value === props.current) return (error.value = `That is where ${props.current} is now.`)
  if (props.current && key.value === props.current && props.mode !== 'gone')
    return (error.value = `${key.value} is the file you are editing. Pick another name for the copy.`)
  busy.value = true
  if (moving) {
    try {
      await props.action(key.value, confirming.value === key.value)
      dialog.value.close()
    } catch (e) {
      if (e.status === 409) confirming.value = key.value
      else error.value = `Couldn’t move ${props.current} on ${host.value}: ${e.message}.`
    } finally {
      busy.value = false
    }
    return
  }
  try {
    files.value = await listFiles()
    const exists = files.value.some((f) => f.key === key.value)
    if (exists && fresh) {
      error.value = `${key.value} already exists on the server. Open it from the list, or pick another name.`
      return
    }
    if (exists && confirming.value !== key.value) {
      confirming.value = key.value
      return
    }
    await props.action(key.value, format.value === 'csvy')
    dialog.value.close()
  } catch (e) {
    error.value = `Couldn’t ${props.mode === 'table' ? `create ${key.value} on` : props.mode === 'decrypt' ? `decrypt to ${key.value} on` : fresh ? 'check the files on' : 'save to'} ${host.value}: ${e.message}.`
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  dialog.value.showModal()
  if (props.focus === 'folder') {
    const input = document.getElementById('path-folder')
    input?.focus()
    input?.select()
  }
  try {
    files.value = await listFiles()
  } catch {}
})
</script>

<template>
  <dialog ref="dialog" class="path-dialog" aria-labelledby="path-title" @close="emit('close')" @pointerdown.self="dialog.close()">
    <form @submit.prevent="submit">
      <h2 id="path-title">{{ { new: 'New file on the server', base: 'New base on the server', sealed: 'Encrypt this base', decrypt: 'Decrypt to a plain base', table: 'New table on the server', upload: 'Save to server', copy: 'Save a copy to server', fork: 'Save mine as a copy', gone: 'Save mine as a copy', move: 'Rename or move' }[mode] }}</h2>
      <div class="field">
        <label for="path-folder">Folder</label>
        <ComboBox
          v-model="folder"
          input-id="path-folder"
          v-bind="NO_FILL"
          :options="folders"
          placeholder="top level, or a/b"
          @update:model-value="confirming = ''"
          @pick="(f) => ((folder = f), (confirming = ''))"
        />
      </div>
      <label class="field">
        <span>Name</span>
        <input id="path-name" v-model="base" name="path-name" required spellcheck="false" autofocus v-bind="NO_FILL" @input="confirming = ''" />
      </label>
      <fieldset v-if="!moving && !newBase && !sealed && mode !== 'table'" class="formats">
        <legend>Format</legend>
        <label class="format" :class="{ on: format === 'csv' }">
          <input v-model="format" type="radio" value="csv" @change="confirming = ''" />
          <span><strong>CSV</strong> Just the data, readable by any tool. View settings stay in this browser.</span>
        </label>
        <label class="format" :class="{ on: format === 'csvy' }">
          <input v-model="format" type="radio" value="csvy" @change="confirming = ''" />
          <span><strong>CSVY</strong> Data plus all view settings, so the setup comes back anywhere.</span>
        </label>
      </fieldset>
      <label v-if="mode === 'base'" class="check" title="A base whose tables and settings are encrypted in this browser with a passphrase">
        <input v-model="encrypted" type="checkbox" @change="confirming = ''" />
        <Icon name="lock" />Encrypted
      </label>
      <p class="key">
        <template v-if="key && moving">Becomes <span class="mono">{{ key }}</span> on {{ host }}</template>
        <template v-else-if="key">Saves as <span class="mono">{{ key }}</span> on {{ host }}</template>
        <template v-else>&nbsp;</template>
      </p>
      <p v-if="confirming" class="warn" role="alert">
        <span class="tri" /><span><span class="mono">{{ confirming }}</span> already exists on the server. {{ moving ? 'Replace it?' : 'Overwrite it with this file?' }}</span>
      </p>
      <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }}</p>
      <p v-if="sealed" class="note">
        One file holds the base and all its tables, encrypted in this browser with a passphrase you choose next.{{
          mode === 'sealed' ? ' The plain base and its table files stay until you choose to delete them.' : ''
        }}
      </p>
      <p v-else-if="mode === 'decrypt'" class="note">
        The base file is written here with a CSVY file for each table beside it, all readable by anyone who can read the
        server. The encrypted base stays as it is.
      </p>
      <p v-else-if="newBase" class="note">A base opens several CSVY files together. It starts with none: pick them in Edit details, which opens next.</p>
      <p v-else-if="mode === 'table'" class="note">The CSVY file is created now with one column, Name, and added to the base’s tables. Save in Edit details keeps it in the base.</p>
      <p v-else-if="mode === 'new'" class="note">The file starts empty. It is created on the server with your first edit, and saves there as you edit.</p>
      <p v-else-if="mode === 'copy'" class="note">The copy is uploaded as this file is now. You keep editing {{ current }}.</p>
      <p v-else-if="moving" class="note">The file keeps its format ({{ format.toUpperCase() }}).</p>
      <p v-else-if="mode === 'gone'" class="note">Your version is uploaded as the copy, and you go on editing the copy.</p>
      <p v-else-if="mode === 'fork'" class="note">Your version is uploaded as the copy, and you go on editing the copy. {{ current }} stays as it was saved elsewhere.</p>
      <p v-else class="note">The table is uploaded as it is now. Open it for editing next, or later from Open file.</p>
      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="busy">
          {{ confirming ? (moving ? 'Replace' : 'Overwrite') : { new: 'Create', base: encrypted ? 'Next' : 'Create base', sealed: 'Next', decrypt: 'Decrypt', table: 'Create table', upload: 'Save to server', copy: 'Save copy', fork: 'Save copy', gone: 'Save copy', move: renaming ? 'Rename' : 'Move' }[mode] }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.path-dialog {
  width: min(480px, calc(100vw - 32px));
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.path-dialog::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 10px; padding: 16px 18px 18px; }
h2 { margin: 0 0 4px; font-size: 16px; font-weight: 600; }
p { margin: 0; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.field > span, .field > label, legend { font-weight: 600; font-size: 13px; }
.field :deep(input) {
  padding: 5px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
}
.field :deep(input:focus) { outline: 1px solid var(--blue); outline-offset: -1px; }
.formats { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; border: none; }
legend { padding: 0; margin-bottom: 4px; }
.format { display: flex; gap: 10px; align-items: flex-start; padding: 8px 10px; border: 1px solid var(--line); font-size: 13px; line-height: 1.4; cursor: pointer; }
.format.on { border-color: var(--edge); background: var(--hover); }
.format input { margin: 3px 0 0; accent-color: var(--blue); }
.format strong { margin-right: 6px; }
.check { display: inline-flex; align-self: flex-start; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; cursor: pointer; }
.check input { margin: 0; accent-color: var(--blue); }
.key { font-size: 13px; color: var(--muted-2); }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--ink); }
.error, .warn { display: flex; gap: 8px; font-size: 13px; line-height: 1.4; }
.error { color: var(--red); }
.dot { flex: none; width: 10px; height: 10px; margin-top: 4px; background: var(--red); }
.tri { flex: none; width: 11px; height: 11px; margin-top: 3px; background: var(--yellow); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.note { color: var(--muted); font-size: 12.5px; }
button { border: none; background: transparent; color: var(--ink); font: inherit; }
.actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
.actions button { padding: 6px 16px; border: 1px solid var(--edge); }
.actions button:hover:not(:disabled) { background: var(--hover); }
.actions .primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions .primary:hover:not(:disabled) { background: var(--red); border-color: var(--red); color: #fff; }
.actions button:disabled { opacity: 0.6; cursor: default; }
</style>
