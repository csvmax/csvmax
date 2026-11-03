<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { TYPES } from '../types.js'
import { NO_FILL } from '../pickers.js'

const props = defineProps({
  // The "+" button it hangs under.
  anchor: { type: Object, required: true },
  // The name it suggests ("Column 5"); without a header row the name is the next letter and can't be changed.
  name: { type: String, required: true },
  header: { type: Boolean, default: true },
})
// add: { name, kind }, kind 'text', a types.js type name, or 'formula'.
const emit = defineEmits(['add', 'close'])

const KINDS = [...TYPES, { value: 'formula', label: 'Formula…' }]
const root = ref(null)
const input = ref(null)
const name = ref(props.name)
const kind = ref('text')
const pos = ref({ left: 0, top: 0 })

function place() {
  const r = props.anchor.getBoundingClientRect()
  const w = root.value?.offsetWidth ?? 260
  pos.value = { left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)), top: r.bottom + 2 }
}

function add() {
  emit('add', { name: name.value, kind: kind.value })
}

// A press outside it, or on the "+" again, closes it.
function away(e) {
  if (!root.value?.contains(e.target)) {
    if (props.anchor.contains(e.target)) e.stopPropagation()
    emit('close')
  }
}

onMounted(() => {
  place()
  ;(input.value ?? root.value.querySelector('select')).focus()
  input.value?.select()
  document.addEventListener('pointerdown', away, true)
  window.addEventListener('resize', place)
  window.addEventListener('scroll', place, true)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', away, true)
  window.removeEventListener('resize', place)
  window.removeEventListener('scroll', place, true)
})
</script>

<template>
  <Teleport to="body">
    <form
      ref="root"
      class="add-column"
      :style="{ left: `${pos.left}px`, top: `${pos.top}px` }"
      @submit.prevent="add"
      @keydown.esc.stop="emit('close')"
    >
      <label>
        <span>Name</span>
        <input v-if="header" id="column-title" ref="input" v-model="name" v-bind="NO_FILL" name="column-title" spellcheck="false" />
        <input v-else :value="name" disabled />
      </label>
      <label>
        <span>Kind</span>
        <select v-model="kind">
          <option v-for="k in KINDS" :key="k.value" :value="k.value">{{ k.label }}</option>
        </select>
      </label>
      <div class="actions">
        <button type="button" @click="emit('close')">Cancel</button>
        <button type="submit" class="primary">{{ kind === 'formula' ? 'Next…' : 'Add' }}</button>
      </div>
    </form>
  </Teleport>
</template>

<style scoped>
.add-column {
  position: fixed;
  z-index: 10001;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 260px;
  padding: 12px;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-family: 'Jost', Helvetica, Arial, sans-serif;
  font-size: 13px;
}
label { display: flex; flex-direction: column; gap: 4px; }
label span { color: var(--muted-2); font-size: 12px; }
input, select {
  padding: 5px 8px;
  border: 1px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font: inherit;
}
input:disabled { color: var(--muted); }
.actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 2px; }
button { padding: 5px 14px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font: inherit; }
button:hover { background: var(--hover); }
button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
button.primary:hover { background: var(--red); border-color: var(--red); color: #fff; }
</style>
