<script setup>
import { ref, onMounted } from 'vue'
import { Icon } from '../icons.js'

defineProps({
  // [{ field, title, type, label, filled, matched, flagged, sample: [from, to] }], one per Text column that looks
  // typed: type is the field type suggested (types.js columnType), label it in a few words.
  rows: { type: Array, required: true },
})
// apply and dismiss take a list of fields; change-type one field.
const emit = defineEmits(['apply', 'dismiss', 'change-type', 'close'])

const dialog = ref(null)
const n = (count) => count.toLocaleString()

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog
    ref="dialog"
    class="suggestions"
    aria-labelledby="suggestions-title"
    @close="emit('close')"
    @pointerdown.self="dialog.close()"
  >
    <form method="dialog" @submit.prevent>
      <h2 id="suggestions-title">Review suggestions</h2>
      <p class="intro">
        These Text columns look like another field type. A number, date or time type rewrites the cells whose meaning is
        clear in its format and marks the rest; URL and Email show links and mark text that isn't one; Chips and Long text
        only change how cells show and edit. ⌘Z undoes it.
      </p>

      <ul class="list">
        <li v-for="r in rows" :key="r.field" class="row">
          <div class="what">
            <span class="name mono" :title="r.title">{{ r.title || 'untitled' }}</span>
            <span class="type"><Icon :name="`type-${r.type.type}`" class="type-icon" />{{ r.label }}</span>
            <button type="button" class="link" @click="emit('change-type', r.field)">Change…</button>
          </div>
          <div class="facts">
            <span>{{ n(r.matched) }} of {{ n(r.filled) }} cells match</span>
            <span v-if="r.sample[0] !== r.sample[1]" class="sample mono" :title="`${r.sample[0]} → ${r.sample[1]}`">
              {{ r.sample[0] }} <span class="arrow">→</span> {{ r.sample[1] }}
            </span>
            <span v-else class="sample mono" :title="r.sample[0]">{{ r.sample[0] }} <span class="arrow">stays</span></span>
            <span v-if="r.flagged" class="bad"><span class="dot" />{{ n(r.flagged) }} would be flagged</span>
            <span v-else class="muted">none flagged</span>
          </div>
          <div class="row-actions">
            <button type="button" @click="emit('dismiss', [r.field])">Dismiss</button>
            <button type="button" class="primary" @click="emit('apply', [r.field])">Apply</button>
          </div>
        </li>
      </ul>

      <div class="actions">
        <button type="button" @click="emit('dismiss', rows.map((r) => r.field))">Dismiss all</button>
        <div class="spacer" />
        <button type="button" @click="dialog.close()">Close</button>
        <button type="button" class="primary" autofocus @click="emit('apply', rows.map((r) => r.field))">Apply all</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.suggestions {
  width: min(720px, calc(100vw - 32px));
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.suggestions::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 10px; padding: 16px 18px 18px; }
h2 { margin: 0; font-size: 16px; font-weight: 600; }
.intro { margin: 0; color: var(--muted-2); font-size: 13px; }
.list {
  display: flex;
  flex-direction: column;
  max-height: min(420px, 55vh);
  margin: 0;
  padding: 0;
  overflow-y: auto;
  border: 1px solid var(--edge);
  list-style: none;
}
.row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 16px;
  align-items: center;
  padding: 9px 12px;
  font-size: 13px;
}
.row + .row { border-top: 1px solid var(--line); }
.what { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.name { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.type { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.type-icon { color: var(--muted); }
.facts {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 16px;
  grid-column: 1;
  color: var(--muted-2);
  font-size: 12.5px;
}
.sample { max-width: 32ch; overflow: hidden; color: var(--ink); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.arrow { color: var(--muted); }
.row-actions { display: flex; gap: 6px; grid-column: 2; grid-row: 1 / span 2; }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.bad { color: color-mix(in srgb, var(--red) 80%, var(--ink)); }
.dot { display: inline-block; width: 8px; height: 8px; margin-right: 6px; background: var(--red); }
.muted { color: var(--muted); }
button { border: none; background: transparent; color: var(--ink); }
.link { padding: 0; color: var(--blue); font-size: 12.5px; }
[data-theme='dark'] .link { color: #8fb0ef; }
.link:hover { text-decoration: underline; }
.row-actions button, .actions button { padding: 5px 14px; border: 1px solid var(--edge); }
.row-actions button:hover, .actions button:hover { background: var(--hover); }
.row-actions button.primary, .actions button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.row-actions button.primary:hover, .actions button.primary:hover { background: var(--red); border-color: var(--red); color: #fff; }
.actions { display: flex; gap: 8px; margin-top: 4px; }
.spacer { flex: 1; }
</style>
