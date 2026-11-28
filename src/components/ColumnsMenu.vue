<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { NO_FILL } from '../pickers.js'

const props = defineProps({
  // [{ field, title, visible }], in table order.
  columns: { type: Array, default: () => [] },
})
const emit = defineEmits(['toggle', 'show-all'])

// A search box only earns its place on wide files.
const SEARCH_FROM = 10

const open = ref(false)
const query = ref('')
const root = ref(null)
const list = ref(null)

const hiddenCount = computed(() => props.columns.filter((c) => !c.visible).length)
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  return props.columns
    .map((c, i) => ({ ...c, name: c.title || `Column ${i + 1}` }))
    .filter((c) => !q || c.name.toLowerCase().includes(q))
})

const items = () => [...(root.value?.querySelectorAll('[role^="menuitem"]') ?? [])]

async function toggleOpen(focusFirst = false) {
  open.value = !open.value
  query.value = ''
  if (!open.value) return
  await nextTick()
  if (props.columns.length >= SEARCH_FROM) root.value.querySelector('.search')?.focus()
  else if (focusFirst) items()[0]?.focus()
}

function close(refocus = false) {
  open.value = false
  if (refocus) root.value?.querySelector('.trigger')?.focus()
}

function onKeydown(e) {
  // Handled: a desktop window it is in (BaseApp) stays open.
  if (e.key === 'Escape') {
    if (open.value) e.preventDefault()
    return close(true)
  }
  if (e.key === 'Tab') return close()
  const all = items()
  const i = all.indexOf(document.activeElement)
  let next
  if (e.key === 'ArrowDown') next = (i + 1) % all.length
  else if (e.key === 'ArrowUp') next = i <= 0 ? all.length - 1 : i - 1
  else return
  e.preventDefault()
  all[next]?.focus()
}

const outside = (e) => {
  if (open.value && !root.value?.contains(e.target)) close()
}
onMounted(() => document.addEventListener('pointerdown', outside))
onUnmounted(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <div ref="root" class="columns-menu" @keydown="onKeydown">
    <button
      class="trigger"
      :class="{ on: open }"
      :disabled="!columns.length"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click="toggleOpen($event.detail === 0)"
    >
      Hide columns<span v-if="hiddenCount" class="count">{{ hiddenCount }} hidden</span><span class="caret" />
    </button>
    <div v-if="open" class="menu" role="menu" aria-label="Columns">
      <input
        v-if="columns.length >= SEARCH_FROM"
        id="column-search"
        v-model="query"
        v-bind="NO_FILL"
        name="column-search"
        class="search"
        type="search"
        placeholder="Find a column…"
        aria-label="Find a column"
      />
      <div ref="list" class="list">
        <button
          v-for="c in shown"
          :key="c.field"
          role="menuitemcheckbox"
          tabindex="-1"
          :aria-checked="c.visible"
          :title="c.name"
          @click="emit('toggle', c.field, !c.visible)"
        >
          <span class="check" :class="{ on: c.visible }" /><span class="name" :class="{ untitled: !c.title }">{{ c.name }}</span>
        </button>
        <p v-if="!shown.length" class="none">No matching columns</p>
      </div>
      <div class="sep" role="separator" />
      <button role="menuitem" tabindex="-1" :disabled="!hiddenCount" @click="emit('show-all')">Show all</button>
    </div>
  </div>
</template>

<style scoped>
.columns-menu { position: relative; }
.trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border: none;
  background: transparent;
  white-space: nowrap;
}
.trigger:hover:not(:disabled), .trigger.on { background: var(--hover); }
.trigger:disabled { color: var(--muted); cursor: default; }
.count {
  padding: 0 6px;
  background: var(--yellow);
  color: #141414;
  font-size: 12px;
  font-weight: 600;
}
.caret {
  width: 9px;
  height: 7px;
  background: currentColor;
  clip-path: polygon(0 0, 100% 0, 50% 100%);
}
.menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  width: max-content;
  min-width: 220px;
  max-width: min(360px, 90vw);
  max-height: min(60vh, 520px);
  padding: 4px 0;
  border: 2px solid var(--edge);
  background: var(--surface);
}
.search {
  margin: 6px 10px 6px;
  padding: 5px 10px;
  border: 1px solid var(--edge);
  background: var(--surface);
}
.list { overflow-y: auto; min-height: 0; }
.menu button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 6px 14px;
  border: none;
  background: transparent;
  text-align: left;
  white-space: nowrap;
}
.menu button:hover:not(:disabled), .menu button:focus-visible { background: var(--hover); outline: none; }
.menu button:disabled { color: var(--muted); cursor: default; }
.name { overflow: hidden; text-overflow: ellipsis; }
.untitled { color: var(--muted); font-style: italic; }
.check {
  flex: none;
  width: 12px;
  height: 12px;
  border: 1px solid var(--edge);
}
.check.on { background: var(--blue); border-color: var(--blue); }
.none { margin: 6px 14px; color: var(--muted); font-size: 13px; }
.sep { height: 1px; margin: 4px 0; background: var(--line); }
</style>
