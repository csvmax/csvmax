<script setup>
import { computed } from 'vue'
import BaseIcon from './BaseIcon.vue'
import PickMenu from './PickMenu.vue'

// Base mode's Table | Gallery | Text, first on the toolbar (and the Text view's bar): the header's tabs of the
// single-file mode, for the table shown. Gallery only while the table has Gallery view on. The base's apps that are
// views of this table come after Table and Gallery, Text always last: with one, it is a button as the others; with
// two or more, the whole switcher is one dropdown (PickMenu, as the header's apps) showing the view now.
const props = defineProps({
  tab: { type: String, required: true },
  gallery: Boolean,
  // The apps that are views of this table: [{ name, icon }]; a view's id is its name.
  views: { type: Array, default: () => [] },
  // The base's icon color, for the apps' icons.
  color: { type: String, default: '#1f49a6' },
})
const emit = defineEmits(['pick'])
const list = computed(() => [
  { id: 'table', label: 'Table' },
  ...(props.gallery ? [{ id: 'gallery', label: 'Gallery' }] : []),
  ...props.views.map((v) => ({ id: v.name, label: v.name, icon: v.icon || 'app-window' })),
  { id: 'text', label: 'Text' },
])
const current = computed(() => list.value.find((v) => v.id === props.tab) ?? list.value[0])
</script>

<template>
  <div class="views" role="group" aria-label="View">
    <PickMenu
      v-if="views.length > 1"
      :items="list.map((v) => ({ ...v, on: v.id === current.id }))"
      :color="color"
      :label="`View: ${current.label}`"
      title="Pick how to see this table"
      @pick="(id) => emit('pick', id)"
    >
      <span class="current"><BaseIcon v-if="current.icon" :icon="current.icon" :color="color" class="tile" />{{ current.label }}</span>
    </PickMenu>
    <template v-else>
      <button v-for="v in list" :key="v.id" :class="{ on: tab === v.id }" :aria-pressed="tab === v.id" :title="v.icon ? `${v.label} (app)` : undefined" @click="emit('pick', v.id)">
        <BaseIcon v-if="v.icon" :icon="v.icon" :color="color" class="tile" />{{ v.label }}
      </button>
    </template>
  </div>
</template>

<style scoped>
/* As Row height's buttons: one box, the picked one filled. */
.views { display: flex; flex: none; align-items: stretch; border: 1px solid var(--edge); }
.views button {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 12px;
  border: none;
  background: transparent;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.views > button + button { border-left: 1px solid var(--line); }
.views > button:hover:not(.on) { background: var(--hover); }
.views > button.on { background: var(--fill); color: var(--fill-ink); }
.views :deep(.trigger) { min-width: 120px; justify-content: space-between; gap: 10px; }
.current { display: flex; align-items: center; gap: 6px; }
.tile { flex: none; font-size: 16px; }
</style>
