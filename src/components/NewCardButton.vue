<script setup>
import { ref } from 'vue'
import { useDropdown } from './dropdown.js'
import { shiftHeld } from '../shift.js'

// The Gallery toolbar's \"+ New card\": a split button. Its main part adds a card at the end (with Shift, at the
// beginning, and it says so while Shift is held); ▾ offers both. emits add(top).
defineProps({ disabled: Boolean })
const emit = defineEmits(['add'])
const root = ref(null)
const { open, alignEnd, toggle, close, onKeydown, onFocusout } = useDropdown(root)

function pick(top) {
  close()
  emit('add', top)
}
</script>

<template>
  <div ref="root" class="dropdown new-card-button" @keydown="onKeydown" @focusout="onFocusout">
    <button
      class="main"
      :disabled="disabled"
      title="Add a card at the end and open it; with Shift, at the beginning"
      @click="emit('add', $event.shiftKey)"
    >
      + New card{{ shiftHeld ? ' at beginning' : '' }}
    </button>
    <button
      class="trigger"
      :class="{ on: open }"
      :disabled="disabled"
      aria-haspopup="menu"
      :aria-expanded="open"
      aria-label="New card options"
      @click="toggle($event.detail === 0)"
    >
      <span class="caret" />
    </button>
    <div v-if="open" class="panel" :class="{ end: alignEnd }" role="menu" aria-label="New card">
      <button class="item" role="menuitem" @click="pick(false)"><span class="title">Add to end</span></button>
      <button class="item" role="menuitem" @click="pick(true)"><span class="title">Add to beginning</span></button>
    </div>
  </div>
</template>

<style scoped src="./dropdown.css"></style>
<style scoped>
.new-card-button { display: flex; align-items: stretch; }
.new-card-button .main {
  padding: 5px 10px;
  border: none;
  background: transparent;
  white-space: nowrap;
}
.new-card-button .main:hover:not(:disabled) { background: var(--hover); }
.new-card-button .main:disabled { color: var(--muted); cursor: default; }
/* The ▾ half: a thin line parts it from the main one. */
.new-card-button .trigger { padding: 5px 7px; box-shadow: inset 1px 0 0 var(--line); }
.panel { width: max-content; min-width: 180px; }
</style>
