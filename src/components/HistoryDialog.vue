<script setup>
import { ref, computed, onMounted } from 'vue'
import { host, listVersions, readVersion, restoreVersion, isTable } from '../server.js'
import { parse } from '../csv.js'

// History… of a server file, on csvmax's own server on Cloudflare (server.js hasHistory): the versions its saves
// replaced (kept by Highland's rules: on every MCP write, a write by another key, or 15 minutes after the last, and before a delete or a restore; at most 20, for 30 days), a preview of the one
// picked, and Restore, which puts it back as the file (the server keeps the version it replaces). restored: the file
// changed on the server, so App checks it as it does on focus.
const props = defineProps({ name: { type: String, required: true } })
const emit = defineEmits(['close', 'restored'])

const dialog = ref(null)
const versions = ref(null)
const error = ref('')
const picked = ref('')
const text = ref(null)
const busy = ref(false)
const done = ref('')
// Who wrote a version (Highland's sources; csvmax's server records the same): the file manager, MCP, REST or bulk.
const SOURCES = { ui: 'File manager', mcp: 'MCP', rest: 'REST', bulk: 'Bulk' }
const who = (v) => [SOURCES[v.source] ?? v.source, v.key].filter(Boolean).join(' · ')

async function load() {
  try {
    versions.value = await listVersions(props.name)
    if (versions.value.length) pick(versions.value[0].version)
  } catch (e) {
    error.value = `Couldn’t read its history: ${e.message}.`
  }
}
async function pick(version) {
  picked.value = version
  text.value = null
  done.value = ''
  try {
    const t = await readVersion(props.name, version)
    if (picked.value === version) text.value = t
  } catch (e) {
    error.value = `Couldn’t read that version: ${e.message}.`
  }
}
// The first rows of a CSV or CSVY version as a table (a CSVY's front matter left out); other files as text.
const PREVIEW = 30
const preview = computed(() => {
  if (text.value === null) return null
  if (!isTable(props.name)) return { text: text.value.slice(0, 4000) }
  const body = text.value.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
  const { columns, rows } = parse(body)
  return { columns, rows: rows.slice(0, PREVIEW), more: Math.max(0, rows.length - PREVIEW) }
})

async function restore() {
  error.value = ''
  busy.value = true
  try {
    await restoreVersion(props.name, picked.value)
    done.value = `Restored the version from ${when(picked.value)}.`
    emit('restored')
    const keep = picked.value
    versions.value = await listVersions(props.name)
    picked.value = keep
  } catch (e) {
    error.value = `Couldn’t restore it: ${e.message}.`
  } finally {
    busy.value = false
  }
}

const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const size = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

onMounted(() => {
  dialog.value.showModal()
  load()
})
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog history-dialog" aria-labelledby="history-title" @close="emit('close')" @pointerdown.self="dialog.close()">
    <form method="dialog" @submit.prevent>
      <h2 id="history-title">History <span class="name">{{ name }}</span></h2>
      <p class="note">Earlier versions on {{ host }}, kept for 30 days, at most 20: one every 15 minutes while you edit, one for every change an agent makes, and always before a delete or a restore.</p>
      <p v-if="!versions && !error" class="note">Loading…</p>
      <p v-else-if="versions && !versions.length" class="note">No earlier versions yet. One is kept the next time the file is saved.</p>
      <div v-else-if="versions" class="body">
        <ul class="versions" role="listbox" aria-label="Versions">
          <li v-for="v in versions" :key="v.version">
            <button type="button" role="option" :aria-selected="v.version === picked" :class="{ on: v.version === picked }" @click="pick(v.version)">
              <span>{{ when(v.uploaded) }}</span>
              <span class="muted">{{ size(v.size) }}<template v-if="who(v)"> · {{ who(v) }}</template></span>
            </button>
          </li>
        </ul>
        <div class="preview" aria-label="Preview">
          <p v-if="!preview" class="note">Loading…</p>
          <pre v-else-if="preview.text !== undefined" class="mono">{{ preview.text }}</pre>
          <template v-else>
            <table>
              <thead><tr><th v-for="(c, i) in preview.columns" :key="i">{{ c }}</th></tr></thead>
              <tbody><tr v-for="(r, i) in preview.rows" :key="i"><td v-for="(c, j) in preview.columns" :key="j">{{ r[j] }}</td></tr></tbody>
            </table>
            <p v-if="preview.more" class="note">and {{ preview.more }} more rows</p>
          </template>
        </div>
      </div>
      <p v-if="done" class="note done" role="status">{{ done }}</p>
      <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }}</p>
      <div class="actions">
        <button type="button" @click="dialog.close()">Close</button>
        <button v-if="versions?.length" type="button" class="primary" :disabled="busy || !picked" @click="restore">Restore this version</button>
      </div>
      <p v-if="versions?.length" class="note">Restoring replaces the file with this version; the one it replaces is kept here first.</p>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.history-dialog { width: min(820px, calc(100vw - 32px)); }
.body { display: flex; gap: 12px; height: min(420px, 55vh); }
.versions { flex: none; width: 220px; margin: 0; padding: 0; overflow-y: auto; list-style: none; border: 1px solid var(--line); }
.versions button { display: flex; flex-direction: column; align-items: flex-start; width: 100%; padding: 6px 10px; text-align: left; font-size: 13px; }
.versions button:hover { background: var(--hover); }
.versions button.on { background: var(--fill); color: var(--fill-ink); }
.versions button.on .muted { color: inherit; opacity: 0.75; }
.preview { flex: 1; min-width: 0; overflow: auto; border: 1px solid var(--line); background: var(--bg); }
.preview .note { padding: 8px; }
pre { margin: 0; padding: 8px; font-size: 12px; white-space: pre-wrap; }
table { border-collapse: collapse; font-size: 12px; }
th, td { max-width: 240px; padding: 4px 8px; overflow: hidden; border-bottom: 1px solid var(--line); border-right: 1px solid var(--line); text-align: left; text-overflow: ellipsis; white-space: nowrap; }
th { position: sticky; top: 0; background: var(--surface); font-weight: 600; }
.done { color: var(--ink); }
.error { display: flex; gap: 8px; margin: 0; color: var(--red); font-size: 13px; line-height: 1.4; }
.dot { flex: none; width: 10px; height: 10px; margin-top: 4px; background: var(--red); }
</style>
