<script setup>
import { ref, computed, onMounted } from 'vue'

// One question and its answers, the same look and buttons for every one the app asks about the local table and
// uploads (App's choose): reload with a table stored, work stored while connected, Clear, opening over a table, and
// opening an upload. With preview, a stored table's first rows and columns, its size and when it last changed.
const props = defineProps({
  // The question. An array alternates plain text and names shown in mono: ['Open ', key, ' for editing?'].
  title: { type: [String, Array], required: true },
  text: { type: String, default: '' },
  // { columns, rows, rowCount, columnCount, changed (ms, or null) } of a table, or null.
  preview: { type: Object, default: null },
  // [{ id, label, primary }], left to right; Enter gives the primary one.
  buttons: { type: Array, required: true },
  // The answer Esc or a click on the backdrop gives; '' for none: the dialog can't be closed without an answer.
  cancel: { type: String, default: '' },
  // The button focused at first (default: the primary one).
  focus: { type: String, default: '' },
  // Wider, for long answers (an encrypted base's question for a table changed on both sides).
  wide: Boolean,
})
const emit = defineEmits(['answer'])

const dialog = ref(null)
const parts = computed(() => (Array.isArray(props.title) ? props.title : [props.title]))
const primary = computed(() => props.buttons.find((b) => b.primary)?.id ?? props.buttons.at(-1)?.id)
let answered = false
function answer(id) {
  if (answered) return
  answered = true
  dialog.value?.close()
  emit('answer', id)
}
// Closed some other way (the browser closes a dialog on a second Esc whatever the page says): that is cancel, or,
// without one, the question comes back.
function onClose() {
  if (answered) return
  if (props.cancel) answer(props.cancel)
  else dialog.value?.showModal()
}

const rtf = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' })
const UNITS = [['year', 31536e3], ['month', 2592e3], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]
function ago(t) {
  const s = (t - Date.now()) / 1000
  for (const [unit, n] of UNITS) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), unit)
  return 'just now'
}
const count = (n, one) => `${n.toLocaleString('en-US')} ${n === 1 ? one : `${one}s`}`
const size = computed(() => {
  const p = props.preview
  if (!p) return ''
  return [`${count(p.rowCount, 'row')} × ${count(p.columnCount, 'column')}`, p.changed && `last changed ${ago(p.changed)}`].filter(Boolean).join(' · ')
})

onMounted(() => {
  dialog.value.showModal()
  dialog.value.querySelector(`[data-answer="${props.focus || primary.value}"]`)?.focus()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="cleanup-dialog confirm-dialog"
    :class="{ wide: preview || wide }"
    aria-labelledby="confirm-title"
    @cancel="cancel || $event.preventDefault()"
    @close="onClose"
    @pointerdown.self="cancel && answer(cancel)"
  >
    <form @submit.prevent="answer(primary)">
      <h2 id="confirm-title">
        <span><template v-for="(p, i) in parts" :key="i"><span v-if="i % 2" class="mono subject">{{ p }}</span><template v-else>{{ p }}</template></template></span>
      </h2>
      <p v-if="text" class="text">{{ text }}</p>
      <figure v-if="preview" class="preview">
        <div class="frame">
          <table>
            <thead>
              <tr><th v-for="(c, i) in preview.columns" :key="i" :title="c">{{ c }}</th></tr>
            </thead>
            <tbody>
              <tr v-for="(r, i) in preview.rows" :key="i">
                <td v-for="(_, k) in preview.columns" :key="k" :title="r[k]">{{ r[k] }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <figcaption class="note">{{ size }}</figcaption>
      </figure>
      <div class="actions">
        <button
          v-for="b in buttons"
          :key="b.id"
          :type="b.id === primary ? 'submit' : 'button'"
          :class="{ primary: b.primary }"
          :data-answer="b.id"
          @click="b.id === primary || answer(b.id)"
        >
          {{ b.label }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.confirm-dialog.wide { width: min(560px, calc(100vw - 32px)); }
h2 { line-height: 1.35; }
.subject { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.text { margin: 0; font-size: 13.5px; line-height: 1.45; }
.preview { display: flex; flex-direction: column; gap: 6px; margin: 2px 0 0; }
.frame { overflow: hidden; border: 1px solid var(--line); }
table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 12px; }
th, td {
  overflow: hidden;
  padding: 4px 8px;
  border-right: 1px solid var(--line);
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}
th:last-child, td:last-child { border-right: none; }
th { border-bottom: 1px solid var(--edge); background: var(--bg); font-weight: 600; }
tbody tr + tr td { border-top: 1px solid var(--line); }
td { color: var(--ink); }
</style>
