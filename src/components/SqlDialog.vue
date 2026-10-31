<script setup>
import { ref, shallowRef, onMounted, onUnmounted, nextTick } from 'vue'
import { Tabulator, FormatModule, ResizeColumnsModule, ResizeTableModule, SortModule } from 'tabulator-tables'

Tabulator.registerModule([FormatModule, ResizeColumnsModule, ResizeTableModule, SortModule])

const props = defineProps({
  // Returns the file as parsed now, { columns, rows }: all rows, in file order.
  source: { type: Function, required: true },
})
const emit = defineEmits(['close'])

const QUERY_KEY = 'csvhaus:sql'
const MAX_WIDTH = 320

const dialog = ref(null)
const host = ref(null)
const results = ref(null)
const ready = ref(false)
const examples = ref([])
const error = ref('')
// { rows, ms } of the last run, or null before the first.
const outcome = shallowRef(null)

let sqlLib = null
let editor = null
let table = null
let data = []
let query = ''

const load = () => {
  try {
    return localStorage.getItem(QUERY_KEY)
  } catch {
    return null
  }
}
function remember(text) {
  query = text
  try {
    localStorage.setItem(QUERY_KEY, text)
  } catch {}
}

function show({ columns, rows }) {
  table?.destroy()
  const numeric = columns.map((_, i) => {
    const vs = rows.map((r) => r[i]).filter((v) => v !== '')
    return vs.length > 0 && vs.every((v) => typeof v === 'number')
  })
  table = new Tabulator(results.value, {
    // Fields by position: a result column can be called anything, dots and all.
    data: rows.map((r) => Object.fromEntries(r.map((v, i) => [`c${i}`, v]))),
    columns: columns.map((title, i) => ({
      title,
      field: `c${i}`,
      maxInitialWidth: MAX_WIDTH,
      hozAlign: numeric[i] ? 'right' : 'left',
      sorter: numeric[i] ? 'number' : 'string',
      headerSortTristate: true,
    })),
    layout: 'fitData',
    height: '100%',
    placeholder: 'No rows',
    rowHeader: { formatter: 'rownum', headerSort: false, hozAlign: 'right', resizable: false, width: 56, cssClass: 'rownum' },
  })
}

function runQuery() {
  if (!sqlLib) return
  try {
    const result = sqlLib.run(query, data)
    error.value = ''
    outcome.value = { rows: result.rows.length, ms: result.ms }
    show(result)
  } catch (e) {
    table?.destroy()
    table = null
    outcome.value = null
    error.value = String(e?.message ?? e).trim()
  }
}

function useExample(text) {
  editor.setDoc(text)
  remember(text)
  runQuery()
  editor.focus()
}

onMounted(async () => {
  dialog.value.showModal()
  const { columns, rows, types } = props.source()
  sqlLib = await import('../sql.js')
  if (!host.value) return
  const names = sqlLib.columnNames(columns)
  data = sqlLib.records(names, rows, types)
  examples.value = sqlLib.examples(names, data)
  query = load() ?? examples.value[0]
  editor = sqlLib.createSqlEditor(host.value, { doc: query, onChange: remember, onRun: runQuery })
  ready.value = true
  await nextTick()
  editor.focus()
})
onUnmounted(() => {
  editor?.destroy()
  table?.destroy()
})

const plural = (n, word) => `${n.toLocaleString()} ${n === 1 ? word : `${word}s`}`
</script>

<template>
  <dialog ref="dialog" class="sql" aria-labelledby="sql-title" @close="emit('close')">
    <div class="head">
      <h2 id="sql-title">Run SQL</h2>
      <p class="note">
        Query the whole file as <code>data</code>, formula columns too, in file order: filters and sorting don't apply.
        Typed columns are values: amounts are numbers, dates <code>YYYY-MM-DD</code>, durations seconds. Read-only.
      </p>
      <button class="close" aria-label="Close" title="Close (Esc)" @click="dialog.close()"><span class="x" /></button>
    </div>
    <div class="examples">
      <span class="label">Examples</span>
      <button v-for="q in examples" :key="q" class="example mono" :title="q" @click="useExample(q)">{{ q }}</button>
    </div>
    <div ref="host" class="editor">
      <p v-if="!ready" class="loading">Loading SQL…</p>
    </div>
    <div class="bar">
      <button class="primary" :disabled="!ready" title="Run (⌘Enter)" @click="runQuery">
        Run <span class="keys">⌘↵</span>
      </button>
      <div v-if="error" class="error" role="alert"><span class="dot" /><span class="message mono">{{ error }}</span></div>
      <div v-else-if="outcome" class="ok">
        <span class="tick" />{{ plural(outcome.rows, 'row') }}<span class="meta">in {{ outcome.ms < 1 ? '<1' : Math.round(outcome.ms) }} ms</span>
      </div>
      <div v-else class="meta">Columns are the headers; bracket names with spaces, like [Unit price].</div>
    </div>
    <div class="results">
      <div ref="results" class="grid" />
      <p v-if="!outcome && !error" class="empty">Run a query, or pick an example, to see its results here.</p>
    </div>
  </dialog>
</template>

<style scoped>
.sql {
  display: flex;
  flex-direction: column;
  width: min(1100px, calc(100vw - 48px));
  height: min(820px, calc(100vh - 48px));
  max-width: none;
  max-height: none;
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--bg);
  color: var(--ink);
}
.sql:not([open]) { display: none; }
.sql::backdrop { background: color-mix(in srgb, #000 40%, transparent); }

.head {
  display: flex;
  align-items: baseline;
  gap: 16px;
  padding: 14px 20px 10px;
}
h2 { margin: 0; font-size: 17px; font-weight: 600; letter-spacing: 0.02em; }
.note { flex: 1; margin: 0; color: var(--muted-2); font-size: 13px; }
code { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; padding: 0 4px; background: var(--hover); }
.close {
  align-self: center;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  background: transparent;
}
.close:hover { background: var(--hover); }
.x { position: relative; width: 12px; height: 12px; }
.x::before, .x::after {
  content: '';
  position: absolute;
  inset: 5px -1px;
  background: currentColor;
  transform: rotate(45deg);
}
.x::after { transform: rotate(-45deg); }

.examples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 0 20px 12px;
}
.label { margin-right: 4px; font-size: 13px; font-weight: 600; letter-spacing: 0.02em; }
.example {
  max-width: 100%;
  overflow: hidden;
  padding: 4px 10px;
  border: 1px solid var(--edge);
  background: var(--surface);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.example:hover { background: var(--hover); }

.editor {
  display: flex;
  flex: none;
  height: 150px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}
.loading { margin: 12px 20px; color: var(--muted); font-size: 13px; }

.bar {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 48px;
  padding: 8px 20px;
  border-bottom: 2px solid var(--edge);
  font-size: 13px;
}
.primary {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 14px;
  border: none;
  background: var(--fill);
  color: var(--fill-ink);
  font-weight: 600;
}
.primary:hover:not(:disabled) { background: var(--red); color: #fff; }
.primary:disabled { opacity: 0.5; cursor: default; }
.keys { font-weight: 400; opacity: 0.7; font-size: 12px; }
.error, .ok { display: flex; align-items: center; gap: 8px; min-width: 0; }
.error { color: color-mix(in srgb, var(--red) 80%, var(--ink)); }
.message { font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 5.4em; overflow: auto; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.tick { flex: none; width: 10px; height: 10px; background: var(--blue); border-radius: 50%; }
.meta { color: var(--muted-2); }

.results { position: relative; display: flex; flex: 1; min-height: 0; background: var(--surface); }
.grid { flex: 1; min-width: 0; }
.empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}
</style>
