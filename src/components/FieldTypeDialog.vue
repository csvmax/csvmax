<script setup>
import { ref, computed, onMounted } from 'vue'
import FormatFields from './FormatFields.vue'
import { TYPES } from '../types.js'

const props = defineProps({
  // The column's name, for the heading.
  title: { type: String, default: '' },
  // The type picked first, { type, ...settings } (types.js), or null for Text: its own, or one suggested for it.
  settings: { type: Object, default: null },
  // Whether it shows as chips now: only a Text column can.
  chips: { type: Boolean, default: false },
  // Whether it renders as Markdown now: only a Text column can either.
  markdown: { type: Boolean, default: false },
  // Whether it renders as links now (Render as URL): only a Text column can either.
  url: { type: Boolean, default: false },
  // type → what applying it would do to the cells: { changed, failed, samples: [[from, to]], bad: [text] }.
  preview: { type: Function, required: true },
})
const emit = defineEmits(['save', 'close'])

const dialog = ref(null)
const field = ref(props.settings)
const result = computed(() => (field.value ? props.preview(field.value) : null))
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

function save() {
  emit('save', field.value)
}

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog
    ref="dialog"
    class="field-type"
    aria-labelledby="field-type-title"
    @close="emit('close')"
    @pointerdown.self="dialog.close()"
  >
    <form method="dialog" @submit="save">
      <h2 id="field-type-title">Field type <span class="name">{{ title || 'untitled' }}</span></h2>

      <FormatFields v-model="field" :types="TYPES" layout="sidebar">
      <div class="effect" aria-live="polite">
        <template v-if="!field">
          <p>Cells hold any text; nothing is checked.</p>
        </template>
        <template v-else-if="result">
          <p v-if="result.changed">
            Applying rewrites {{ plural(result.changed, 'cell') }} in this format.
          </p>
          <p v-else>Every filled cell is already in this format or can't be read.</p>
          <ul v-if="result.samples.length" class="samples mono">
            <li v-for="[from, to] in result.samples" :key="from">{{ from }} <span class="arrow">→</span> {{ to }}</li>
          </ul>
          <p v-if="result.failed" class="bad">
            <span class="dot" />{{ plural(result.failed, 'cell') }} can't be read safely: left as {{ result.failed === 1 ? 'it is' : 'they are' }} and marked,
            like <span class="mono">{{ result.bad.join(', ') }}</span>.
          </p>
        </template>
        <p v-if="field && chips" class="muted">The column stops showing as chips; its chip settings are kept for later.</p>
        <p v-if="field && markdown" class="muted">The column stops rendering Markdown.</p>
        <p v-if="field && url" class="muted">The column stops rendering as links.</p>
      </div>
      </FormatFields>

      <p class="note">The file holds the cells' text as shown. The type decides how cells are typed, checked, sorted and read by formulas and SQL, and is kept in this browser.</p>

      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary">Apply</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.field-type {
  width: min(680px, calc(100vw - 32px));
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.field-type::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 10px; padding: 16px 18px 18px; }
h2 {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 600;
}
.name {
  overflow: hidden;
  color: var(--muted-2);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.effect { display: flex; flex-direction: column; gap: 4px; min-height: 40px; padding-top: 10px; border-top: 1px solid var(--line); font-size: 13px; }
.effect p { margin: 0; }
.samples { margin: 0; padding: 0; list-style: none; color: var(--ink); font-size: 12px; }
.samples li { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.arrow { color: var(--muted); }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.bad { color: color-mix(in srgb, var(--red) 80%, var(--ink)); }
.dot { display: inline-block; width: 9px; height: 9px; margin-right: 8px; background: var(--red); }
.muted { color: var(--muted-2); }
.note { margin: 0; color: var(--muted); font-size: 12.5px; }
button { border: none; background: transparent; color: var(--ink); }
.actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
.actions button { padding: 6px 16px; border: 1px solid var(--edge); }
.actions button:hover { background: var(--hover); }
.actions button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions button.primary:hover { background: var(--red); border-color: var(--red); color: #fff; }
</style>
