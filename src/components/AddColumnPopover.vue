<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { TYPES, LINK_TYPES } from '../types.js'
import { NO_FILL } from '../pickers.js'
import { Icon } from '../icons.js'

const props = defineProps({
  // The "+" button it hangs under.
  anchor: { type: Object, required: true },
  // The name it suggests ("Column 5"); without a header row the name is the next letter and can't be changed.
  name: { type: String, required: true },
  header: { type: Boolean, default: true },
  // A base's CSVY table: Link, Lookup and Rollup are offered too (each opens Field settings).
  links: Boolean,
})
// add: { name, kind }, kind a types.js type name ('formula' and 'button' open the Field settings dialog for one).
const emit = defineEmits(['add', 'close'])

const KINDS = TYPES.filter((t) => props.links || !LINK_TYPES.includes(t.value)).map((t) =>
  t.value === 'formula' || t.value === 'button' || LINK_TYPES.includes(t.value) ? { ...t, label: `${t.label}…` } : t
)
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
  ;(input.value ?? root.value.querySelector('.kinds button.on')).focus()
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
      <div class="kind">
        <span id="add-column-type">Type</span>
        <div class="kinds" role="radiogroup" aria-labelledby="add-column-type">
          <button
            v-for="k in KINDS"
            :key="k.value"
            type="button"
            role="radio"
            :aria-checked="kind === k.value"
            :class="{ on: kind === k.value }"
            @click="kind = k.value"
            @dblclick="add"
          >
            <Icon :name="`type-${k.value}`" class="type-icon" />{{ k.label }}
          </button>
        </div>
      </div>
      <div class="actions">
        <button type="button" @click="emit('close')">Cancel</button>
        <button type="submit" class="primary">{{ kind === 'formula' || kind === 'button' ? 'Next…' : 'Add' }}</button>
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
  width: 300px;
  padding: 12px;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-family: 'Jost', Helvetica, Arial, sans-serif;
  font-size: 13px;
}
label, .kind { display: flex; flex-direction: column; gap: 4px; }
label span, .kind > span { color: var(--muted-2); font-size: 12px; }
.kinds { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--line); border-left: 1px solid var(--line); }
.kinds button {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 8px;
  border: none;
  border-right: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  text-align: left;
}
.kinds .type-icon { flex: none; color: var(--muted); }
.kinds button.on { background: var(--fill); color: var(--fill-ink); font-weight: 400; }
.kinds button.on .type-icon { color: inherit; opacity: 0.8; }
.kinds button.on:hover { background: var(--fill); color: var(--fill-ink); }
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
