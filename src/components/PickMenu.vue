<script setup>
import { ref } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { Icon } from '../icons.js'
import { useDropdown } from './dropdown.js'

// A button that opens a list to pick one item from, the one shown checked: the header's base-level apps past the
// second (all of them on a small screen, AppButtons), and a table's view switcher once it has two or more apps as
// views (ViewSwitch). The trigger's content is its slot; it sits in its parent's bordered group, as one of its
// buttons, and looks pressed while what shows is one of the items. pick (id).
const props = defineProps({
  // [{ id, label, icon (a Lucide name, drawn as the base's icons are) or none, on }]
  items: { type: Array, required: true },
  // The icons' color (the base's icon color).
  color: { type: String, default: '#1f49a6' },
  label: { type: String, required: true },
  title: { type: String, default: '' },
  pressed: Boolean,
})
const emit = defineEmits(['pick'])

const root = ref(null)
const { open, alignEnd, toggle, close, onKeydown, onFocusout } = useDropdown(root)
function pick(id) {
  close(true)
  emit('pick', id)
}
</script>

<template>
  <div ref="root" class="pick-menu" @keydown="onKeydown" @focusout="onFocusout">
    <button
      class="trigger"
      :class="{ open, pressed }"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-label="label"
      :title="title || label"
      @click="toggle($event.detail === 0)"
    >
      <slot /><span class="caret" />
    </button>
    <div v-if="open" class="panel" :class="{ end: alignEnd }" role="menu" :aria-label="label">
      <button
        v-for="it in items"
        :key="it.id"
        class="item"
        :class="{ on: it.on }"
        role="menuitemradio"
        :aria-checked="!!it.on"
        @click="pick(it.id)"
      >
        <Icon name="check" class="check" />
        <BaseIcon v-if="it.icon" :icon="it.icon" :color="color" class="tile" />
        <span class="label">{{ it.label }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.pick-menu { position: relative; display: flex; }
.trigger {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 3px 10px;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.trigger:hover:not(.pressed), .trigger.open:not(.pressed) { background: var(--hover); }
.trigger.pressed { background: var(--fill); color: var(--fill-ink); }
.caret { flex: none; width: 9px; height: 7px; background: currentColor; clip-path: polygon(0 0, 100% 0, 50% 100%); }
.panel {
  position: absolute;
  top: calc(100% + 6px);
  left: -1px;
  z-index: 40;
  display: flex;
  flex-direction: column;
  min-width: 200px;
  max-height: min(420px, 70vh);
  overflow: auto;
  padding: 4px 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  font-size: 13px;
  font-weight: 400;
  letter-spacing: normal;
}
.panel.end { left: auto; right: -1px; }
.item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 14px 7px 10px;
  border: none;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: left;
  white-space: nowrap;
}
.item:hover, .item:focus-visible { background: var(--hover); outline: none; }
.item.on { font-weight: 600; }
.check { flex: none; font-size: 14px; visibility: hidden; }
.item.on .check { visibility: visible; }
.tile { flex: none; font-size: 18px; }
.label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
</style>
