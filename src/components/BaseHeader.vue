<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import BaseIcon from './BaseIcon.vue'
import ReportsMenu from './ReportsMenu.vue'
import AppsMenu from './AppsMenu.vue'
import { baseSqlPrompt } from '../prompts.js'
import { Icon } from '../icons.js'
import { demo, DEMO_OFF } from '../server.js'

// Base mode's part of the header, in place of the Table / Gallery / Text tabs: the base's icon and name, a menu
// (its path, Edit details…, SQL reports, Open another base…, Close this base), then a tab per table. Tables that
// don't fit go into a "N more" menu; the one shown always stays a tab.
const props = defineProps({
  base: { type: Object, required: true },
  baseKey: { type: String, required: true },
  // [{ id, name, path }]
  tables: { type: Array, default: () => [] },
  activeId: { type: Number, default: null },
  // A table's save state by id (App's saveState): 'saving' and 'error' are marked on its tab.
  states: { type: Object, default: () => ({}) },
  // () → [{ name, columns }] for Copy prompt for AI.
  columns: { type: Function, required: true },
  // An encrypted base (a .base.enc file): a lock by its name, Decrypt… in place of Encrypt this base….
  sealed: Boolean,
  // How the base file says to show it ('tabs' or 'desktop'), and how it shows: as tabs on a small screen whatever
  // the file says (small), without tabs here as a desktop (BaseApp's own header, desktop).
  layout: { type: String, default: 'tabs' },
  desktop: Boolean,
  small: Boolean,
  // The base's apps ([{ name, path, icon? }]): a tab each after the tables; activeApp the path of the one shown, or ''.
  apps: { type: Array, default: () => [] },
  activeApp: { type: String, default: '' },
})
const emit = defineEmits([
  'layout', 'pick', 'edit', 'open-report', 'new-report', 'delete-report', 'move-report', 'open-another', 'close', 'encrypt', 'decrypt',
  'pick-app', 'new-app', 'edit-app', 'delete-app', 'move-app',
])

const root = ref(null)
const list = ref(null)
const menu = ref(false)
const more = ref(false)

function toggle(which) {
  const was = which === 'menu' ? menu.value : more.value
  menu.value = more.value = false
  ;(which === 'menu' ? menu : more).value = !was
}
function act(event, ...args) {
  menu.value = more.value = false
  emit(event, ...args)
}
const outside = (e) => {
  if ((menu.value || more.value) && !root.value?.contains(e.target)) menu.value = more.value = false
}
function onKeydown(e) {
  if (e.key !== 'Escape' || e.defaultPrevented || !(menu.value || more.value)) return
  e.preventDefault()
  menu.value = more.value = false
}

// --- Tables (and apps) that fit -------------------------------------------------
// Each tab: { key, name, title, table (its id) or app (its path), on }.
const items = computed(() => [
  ...props.tables.map((t) => ({ key: `t${t.id}`, name: t.name, title: t.path, table: t.id, on: !props.activeApp && t.id === props.activeId })),
  ...props.apps.map((a) => ({ key: `a${a.path}`, name: a.name, title: a.path.includes('#') ? `${a.name}: an app inside the encrypted base` : a.path, app: a.path, icon: a.icon || 'app-window', on: a.path === props.activeApp })),
])
const fitting = ref(items.value.length)
// The tabs shown: the first ones that fit, with the shown one in place of the last when it isn't among them.
const shown = computed(() => {
  const first = items.value.slice(0, fitting.value)
  const active = items.value.find((t) => t.on)
  if (!active || first.some((t) => t.key === active.key) || !first.length) return first
  return [...first.slice(0, -1), active]
})
const hidden = computed(() => items.value.filter((t) => !shown.value.some((x) => x.key === t.key)))
const pickItem = (t) => (t.app ? emit('pick-app', t.app) : emit('pick', t.table))
let busy = false
async function fit() {
  const el = list.value
  if (busy || !el?.clientWidth) return
  busy = true
  fitting.value = items.value.length
  await nextTick()
  while (fitting.value > 1 && el.scrollWidth > el.clientWidth + 1) {
    fitting.value--
    await nextTick()
  }
  busy = false
}
const observer = new ResizeObserver(() => fit())
onMounted(() => {
  observer.observe(root.value.parentElement)
  document.addEventListener('pointerdown', outside)
})
onUnmounted(() => {
  observer.disconnect()
  document.removeEventListener('pointerdown', outside)
})
watch(() => items.value.map((t) => t.name).join('\n'), () => nextTick(fit))
</script>

<template>
  <div ref="root" class="base-head" @keydown="onKeydown">
    <div class="base-menu">
      <button
        class="base-trigger"
        :class="{ on: menu }"
        aria-haspopup="true"
        :aria-expanded="menu"
        :title="`${base.name} — the base's menu`"
        @click="toggle('menu')"
      >
        <BaseIcon :icon="base.icon" :color="base.iconColor" class="tile" />
        <span class="base-name">{{ base.name }}</span>
        <Icon v-if="sealed" name="lock" class="lock" aria-label="Encrypted" />
        <span class="caret" />
      </button>
      <div v-if="menu" class="panel" role="menu" aria-label="Base">
        <p class="path mono" :title="baseKey">{{ baseKey }}</p>
        <p v-if="sealed" class="sealed-note">
          <Icon name="lock" /><span>Encrypted in this browser: the tables and the base’s settings. <strong>Not encrypted:</strong> files on
          the server the tables point to (Server path images, Markdown and other files), nor the base’s name, icon and colors.</span>
        </p>
        <button class="item" role="menuitem" @click="act('edit')">Edit details…</button>
        <button
          v-if="layout === 'desktop'"
          class="item"
          role="menuitem"
          :title="small ? 'Saved in the base: tabs for everyone. This screen shows tabs anyway: desktop needs a wider window' : 'Saved in the base: tabs for everyone who opens it'"
          @click="act('layout', 'tabs')"
        >
          Show as Tabs
        </button>
        <button
          v-else
          class="item"
          role="menuitem"
          :disabled="small"
          :title="small ? 'Desktop needs a wider window (800 px or more) or a bigger screen' : 'Saved in the base: each table an icon on a desktop, opened in a window, for everyone who opens it'"
          @click="act('layout', 'desktop')"
        >
          Show as Desktop
        </button>
        <ReportsMenu
          class="reports"
          :reports="base.reports"
          :columns="columns"
          :prompt="baseSqlPrompt"
          hint="Saved SQL queries over the base's tables, saved in the base"
          @open="(i) => act('open-report', i)"
          @new="act('new-report')"
          @delete="(i) => emit('delete-report', i)"
          @move="(from, to) => emit('move-report', from, to)"
        />
        <AppsMenu
          class="reports"
          :apps="apps"
          :columns="columns"
          :base-name="base.name"
          :sealed="sealed"
          @open="(i) => act('pick-app', apps[i].path)"
          @new="act('new-app')"
          @edit="(i) => act('edit-app', i)"
          @delete="(i) => emit('delete-app', i)"
          @move="(from, to) => emit('move-app', from, to)"
        />
        <button v-if="sealed" class="item" role="menuitem" title="Write a plain base and a CSVY file per table, readable, to a folder you pick" @click="act('decrypt')">Decrypt…</button>
        <button
          v-else
          class="item"
          role="menuitem"
          :disabled="demo"
          :title="demo ? DEMO_OFF : 'Pack the base and its tables into one file encrypted with a passphrase'"
          @click="act('encrypt')"
        >
          Encrypt this base…
        </button>
        <button class="item" role="menuitem" @click="act('open-another')">Open another base…</button>
        <div class="sep" />
        <button class="item" role="menuitem" @click="act('close')">Close this base</button>
      </div>
    </div>
    <span v-if="!desktop" class="rule" />
    <div v-if="!desktop" ref="list" class="tables" role="tablist" aria-label="Tables">
      <button
        v-for="t in shown"
        :key="t.key"
        class="tab"
        role="tab"
        :aria-selected="t.on"
        :class="{ on: t.on, app: !!t.app }"
        :title="t.title"
        @click="pickItem(t)"
      >
        <BaseIcon v-if="t.app" :icon="t.icon" :color="base.iconColor" class="tab-icon" />{{ t.name
        }}<span v-if="t.table && (states[t.table] === 'saving' || states[t.table] === 'error')" class="mark" :class="states[t.table]" :title="states[t.table] === 'error' ? 'Not saved' : 'Saving…'" />
      </button>
    </div>
    <div v-if="hidden.length && !desktop" class="base-menu">
      <button class="more-tables" :class="{ on: more }" aria-haspopup="true" :aria-expanded="more" @click="toggle('more')">
        {{ hidden.length }} more<span class="caret" />
      </button>
      <div v-if="more" class="panel end" role="menu" aria-label="More tables">
        <button v-for="t in hidden" :key="t.key" class="item" role="menuitem" :title="t.title" @click="(menu = more = false), pickItem(t)">
          {{ t.name }}<span v-if="t.table && (states[t.table] === 'saving' || states[t.table] === 'error')" class="mark" :class="states[t.table]" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Over the toolbar (its own layer, z-index 30), so the menus open over it. */
.base-head { position: relative; z-index: 35; display: flex; flex: 0 1 auto; align-items: flex-end; gap: 4px; min-width: 0; }
.base-menu { position: relative; flex: none; }
.base-trigger {
  display: flex;
  align-items: center;
  gap: 9px;
  max-width: 280px;
  margin-bottom: 5px;
  padding: 4px 10px 4px 6px;
  border: none;
  background: transparent;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.01em;
}
.base-trigger:hover, .base-trigger.on { background: var(--hover); }
.tile { font-size: 26px; }
.lock { flex: none; font-size: 14px; color: var(--muted-2); }
.sealed-note { display: flex; gap: 8px; max-width: 320px; margin: 0 0 4px; padding: 2px 14px 8px; border-bottom: 1px solid var(--line); color: var(--muted-2); font-size: 12px; line-height: 1.45; white-space: normal; }
.sealed-note .icon { flex: none; margin-top: 2px; }
.item:disabled { opacity: 0.5; cursor: default; }
.base-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.caret { flex: none; width: 9px; height: 7px; background: currentColor; clip-path: polygon(0 0, 100% 0, 50% 100%); }
.rule { flex: none; align-self: center; width: 1px; height: 22px; margin: 0 8px 4px; background: var(--edge); }
.tables { display: flex; flex: 0 1 auto; align-items: flex-end; gap: 4px; min-width: 0; overflow: hidden; }
/* As the header's Table / Gallery / Text tabs in single-file mode. */
.tab {
  display: flex;
  flex: none;
  align-items: center;
  gap: 7px;
  max-width: 220px;
  padding: 8px 16px 10px;
  margin-bottom: -2px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  font-weight: 600;
  letter-spacing: 0.02em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tab:hover:not(.on) { background: var(--hover); }
.tab.on { background: var(--fill); color: var(--fill-ink); border-bottom-color: var(--fill); }
.tab-icon { font-size: 18px; }
.mark { flex: none; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid currentColor; opacity: 0.7; }
.mark.error { border: none; border-radius: 0; background: var(--red); opacity: 1; }
.more-tables { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; padding: 5px 10px; border: none; background: transparent; font-weight: 600; white-space: nowrap; }
.more-tables:hover, .more-tables.on { background: var(--hover); }

.panel {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  min-width: 250px;
  padding: 4px 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  font-size: 13px;
}
.panel.end { left: auto; right: 0; }
.path { margin: 0; padding: 6px 14px 8px; overflow: hidden; color: var(--muted-2); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; border-bottom: 1px solid var(--line); margin-bottom: 4px; }
.item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 14px;
  border: none;
  background: transparent;
  text-align: left;
  white-space: nowrap;
}
.item:hover, .item:focus-visible { background: var(--hover); outline: none; }
.sep { height: 1px; margin: 4px 0; background: var(--line); }
/* SQL reports: its dropdown as an item of this menu, its list opening to the side. */
.reports :deep(.trigger) { width: 100%; justify-content: space-between; padding: 7px 14px; font-size: 13px; }
.reports :deep(.trigger .caret) { transform: rotate(-90deg); }
.reports { position: static; }
.reports :deep(.panel), .reports :deep(.panel.end) { top: -2px; left: calc(100% + 2px); right: auto; }
</style>
