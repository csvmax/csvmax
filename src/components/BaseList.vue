<script setup>
import { ref, computed, watch } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { basesInfo, nameFromKey } from '../base.js'
import { DEFAULT_ICON, DEFAULT_ICON_COLOR } from '../base-icons.js'
import { isSealed } from '../sealed.js'
import { Icon } from '../icons.js'

// The Open file dialog's bases as a grid of cards, by name: every *.base.yaml and *.base.enc file on the server with its
// icon, name and table count (or that it is encrypted), the file's path in its tooltip. The server's list says which
// there are; what they hold comes from one GET /?bases where the server has it (none when the demo's picker or an
// earlier open already asked it of these files), else each file is read (base.js basesInfo). One that can't be read
// shows its file name and says so.
const props = defineProps({
  // [{ key, size, uploaded }]
  bases: { type: Array, required: true },
  openKey: { type: String, default: '' },
})
const emit = defineEmits(['pick'])

const read = ref(new Map())
watch(
  () => props.bases,
  async (bases) => {
    const infos = await basesInfo(bases)
    if (bases === props.bases) read.value = new Map([...infos].map(([key, info]) => [key, info ?? { broken: true }]))
  },
  { immediate: true }
)

const cards = computed(() =>
  props.bases
    .map((f) => ({ key: f.key, info: read.value.get(f.key), sealed: isSealed(f.key) }))
    .map((r) => ({ ...r, name: r.info?.name ?? nameFromKey(r.key) }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || a.key.localeCompare(b.key))
)
</script>

<template>
  <ul class="bases" aria-label="Bases">
    <li v-for="r in cards" :key="r.key">
      <button class="card" :class="{ open: r.key === openKey }" :aria-current="r.key === openKey || undefined" :title="r.key" @click="emit('pick', r.key)">
        <span class="tile-wrap">
          <BaseIcon :icon="r.info?.icon ?? DEFAULT_ICON" :color="r.info?.iconColor ?? DEFAULT_ICON_COLOR" class="tile" :class="{ waiting: !r.info }" />
          <span v-if="r.sealed" class="lock" title="Encrypted: opens with its passphrase"><Icon name="lock" /></span>
        </span>
        <span class="text">
          <span class="name">{{ r.name }}</span>
          <span class="meta">
            <template v-if="r.info?.broken">can’t be read</template>
            <template v-else-if="r.sealed">encrypted</template>
            <template v-else-if="r.info">{{ r.info.tables }} {{ r.info.tables === 1 ? 'table' : 'tables' }}</template>
            <template v-else>&nbsp;</template>
          </span>
        </span>
        <span v-if="r.key === openKey" class="open-mark">open</span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.bases {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(210px, 100%), 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  height: 100%;
  min-height: 76px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  text-align: left;
}
.card:hover { border-color: var(--edge); background: var(--hover); }
.card:focus-visible { outline: 2px solid var(--blue); outline-offset: -1px; }
/* The base open in this tab. */
.card.open { border-color: var(--edge); box-shadow: inset 0 0 0 1px var(--edge); }
.card.open .text { padding-right: 30px; }
.tile { font-size: 44px; }
.tile.waiting { opacity: 0.35; }
.tile-wrap { position: relative; display: flex; flex: none; }
.lock {
  position: absolute;
  right: -5px;
  bottom: -4px;
  display: flex;
  padding: 2px;
  border: 1px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-size: 12px;
}
.text { display: flex; flex: 1; flex-direction: column; gap: 3px; min-width: 0; }
.name { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.meta { color: var(--muted); font-size: 13px; }
.open-mark { position: absolute; top: 6px; right: 6px; padding: 0 6px; border: 1px solid var(--line); color: var(--muted-2); font-size: 11px; }
/* Phones: one column of smaller cards, so more of them show. */
@media (max-width: 480px) {
  .bases { gap: 8px; }
  .card { min-height: 60px; padding: 10px 12px; gap: 12px; }
  .tile { font-size: 36px; }
}
</style>
