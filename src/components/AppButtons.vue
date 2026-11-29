<script setup>
import { computed } from 'vue'
import BaseIcon from './BaseIcon.vue'
import PickMenu from './PickMenu.vue'

// A base's apps that aren't views of tables (base-level), in the header left of Full screen (tabs mode only): one
// app is a button with its icon and name, two or three are icon buttons (the name as tooltip), more are the first two
// and a dropdown with the rest. On a small screen they all fold into one dropdown. The app shown looks pressed.
// pick (path, promote): promote when it was picked from the dropdown of the rest, so BaseApp moves it to the front
// (for this page only) and it stays in sight.
const props = defineProps({
  // [{ name, path, icon }], in the order they show (BaseApp's, the base's with the ones picked from the dropdown first).
  apps: { type: Array, required: true },
  // The path of the app shown, or ''.
  active: { type: String, default: '' },
  small: Boolean,
  // The base's icon color.
  color: { type: String, required: true },
})
const emit = defineEmits(['pick'])

const iconOf = (a) => a.icon || 'app-window'
const item = (a) => ({ id: a.path, label: a.name, icon: iconOf(a), on: a.path === props.active })
const folded = computed(() => props.small && props.apps.length > 1)
const buttons = computed(() => (folded.value ? [] : props.apps.length > 3 ? props.apps.slice(0, 2) : props.apps))
const rest = computed(() => (folded.value ? props.apps : props.apps.slice(buttons.value.length)))
const restActive = computed(() => rest.value.find((a) => a.path === props.active) ?? null)
</script>

<template>
  <div v-if="apps.length" class="app-buttons" role="group" aria-label="Apps">
    <button
      v-for="a in buttons"
      :key="a.path"
      class="app-button"
      :class="{ on: a.path === active, named: apps.length === 1 }"
      :aria-pressed="a.path === active"
      :aria-label="apps.length === 1 ? undefined : a.name"
      :title="a.name"
      @click="emit('pick', a.path, false)"
    >
      <BaseIcon :icon="iconOf(a)" :color="color" class="tile" /><span v-if="apps.length === 1" class="name">{{ a.name }}</span>
    </button>
    <PickMenu
      v-if="rest.length"
      :items="rest.map(item)"
      :color="color"
      :pressed="!!restActive"
      :label="folded ? 'Apps' : `${rest.length} more apps`"
      :title="folded ? (restActive ? `${restActive.name} — the base's apps` : 'The base’s apps') : `${rest.length} more apps`"
      @pick="(path) => emit('pick', path, !folded)"
    >
      <BaseIcon v-if="folded" :icon="restActive ? iconOf(restActive) : 'app-window'" :color="color" class="tile" />
      <span v-else class="count">+{{ rest.length }}</span>
    </PickMenu>
  </div>
</template>

<style scoped>
/* A bordered group as the view switcher's (ViewSwitch), as tall as Full screen beside it. */
.app-buttons { display: flex; flex: none; align-items: stretch; margin: 0 8px 8px 0; border: 1px solid var(--edge); font-size: 13px; }
.app-buttons > * + * { border-left: 1px solid var(--line); }
.app-button {
  display: flex;
  align-items: center;
  gap: 7px;
  max-width: 200px;
  padding: 4px 7px;
  border: none;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.app-button.named { padding-right: 11px; }
.app-button:hover:not(.on) { background: var(--hover); }
.app-button.on { background: var(--fill); color: var(--fill-ink); }
.tile { flex: none; font-size: 19px; }
.name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.app-buttons :deep(.trigger) { padding: 4px 8px; }
.count { font-size: 12.5px; }
</style>
