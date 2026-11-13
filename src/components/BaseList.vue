<script setup>
import { ref, computed, watch } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { readFile } from '../server.js'
import { readBase, nameFromKey } from '../base.js'
import { DEFAULT_ICON, DEFAULT_ICON_COLOR } from '../base-icons.js'

// The Open file dialog's Bases: every *.base.yaml file on the server with its icon and name, above the files. Each
// is read to find them (kept here while its size and time stay the same); one that can't be read shows its file
// name and says so.
const props = defineProps({
  // [{ key, size, uploaded }]
  bases: { type: Array, required: true },
  query: { type: String, default: '' },
  openKey: { type: String, default: '' },
})
const emit = defineEmits(['pick'])

const read = ref(new Map())
watch(
  () => props.bases,
  (bases) => {
    for (const f of bases) {
      const id = `${f.key}\n${f.size}\n${f.uploaded}`
      if (!cache.has(id))
        cache.set(
          id,
          readFile(f.key)
            .then((text) => readBase(text, f.key))
            .then((b) => ({ name: b.name, icon: b.icon, iconColor: b.iconColor, tables: b.tables.length }), () => null)
        )
      cache.get(id).then((info) => (read.value = new Map(read.value).set(f.key, info ?? { broken: true })))
    }
  },
  { immediate: true }
)

const rows = computed(() => {
  const q = props.query.trim().toLowerCase()
  return props.bases
    .map((f) => ({ key: f.key, info: read.value.get(f.key) }))
    .map((r) => ({ ...r, name: r.info?.name ?? nameFromKey(r.key) }))
    .filter((r) => !q || r.key.toLowerCase().includes(q) || r.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
})
</script>

<script>
// By key, size and time: a base read once per change.
const cache = new Map()
</script>

<template>
  <section v-if="rows.length" class="bases" aria-label="Bases">
    <h3>Bases</h3>
    <button v-for="r in rows" :key="r.key" class="row" :title="`Open the base ${r.key}`" @click="emit('pick', r.key)">
      <BaseIcon :icon="r.info?.icon ?? DEFAULT_ICON" :color="r.info?.iconColor ?? DEFAULT_ICON_COLOR" class="tile" :class="{ waiting: !r.info }" />
      <span class="name">{{ r.name }}</span>
      <span v-if="r.key === openKey" class="open-mark">open</span>
      <span class="meta mono">{{ r.info?.broken ? 'can’t be read' : r.key }}</span>
      <span v-if="r.info && !r.info.broken" class="meta">{{ r.info.tables }} {{ r.info.tables === 1 ? 'table' : 'tables' }}</span>
    </button>
  </section>
</template>

<style scoped>
.bases { display: flex; flex-direction: column; margin-bottom: 6px; }
h3 { margin: 4px 0 2px; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted-2); }
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 34px;
  padding: 4px 10px;
  border: none;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: left;
}
.row:hover, .row:focus-visible { background: var(--hover); outline: none; }
.tile { font-size: 22px; }
.tile.waiting { opacity: 0.35; }
.name { flex: 1; min-width: 0; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.meta { flex: none; color: var(--muted); font-size: 12px; }
.meta.mono { max-width: 45%; overflow: hidden; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.open-mark { flex: none; padding: 0 6px; border: 1px solid var(--line); color: var(--muted-2); font-size: 11px; }
</style>
