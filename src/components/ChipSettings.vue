<script setup>
import { ref, onMounted } from 'vue'
import { NO_FILL } from '../pickers.js'

const props = defineProps({
  // The column's name, for the heading.
  title: { type: String, default: '' },
  // { multi, dictionary: string[] | null, strict }; a null dictionary means none was saved yet.
  settings: { type: Object, required: true },
  // multi → the column's distinct values (or parts of lists), to fill an unsaved dictionary with.
  values: { type: Function, required: true },
  // (values, multi) → how many cells hold one of them (case aside), so taking them out can be confirmed.
  usage: { type: Function, required: true },
})
const emit = defineEmits(['save', 'close'])

const dialog = ref(null)
const multi = ref(props.settings.multi)
const strict = ref(props.settings.strict)
const prefill = (m) => props.values(m).join('\n')
const text = ref(props.settings.dictionary ? props.settings.dictionary.join('\n') : prefill(multi.value))

/** Single and multi split the column's values differently; an untouched prefill follows the switch. */
function setMulti(value) {
  if (value === multi.value) return
  if (!props.settings.dictionary && text.value === prefill(multi.value)) text.value = prefill(value)
  multi.value = value
}

const lines = () => {
  const all = text.value.split('\n').flatMap((line) => (multi.value ? line.split(',') : [line]))
  return [...new Set(all.map((v) => v.trim()).filter(Boolean))]
}

/** Append the column's values the dictionary doesn't have yet. */
function addMissing() {
  const have = new Set(lines())
  const missing = props.values(multi.value).filter((v) => !have.has(v))
  if (missing.length) text.value = [text.value.replace(/\n+$/, ''), ...missing].filter(Boolean).join('\n')
}

// Values match cells ignoring case and surrounding spaces, as the editor matches them.
const key = (v) => v.trim().toLowerCase()
const list = (values) => {
  const names = values.slice(0, 3).map((v) => `“${v}”`)
  const more = values.length - names.length
  if (more) return `${names.join(', ')} and ${more} more`
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
}
const plural = (n) => `${n.toLocaleString()} ${n === 1 ? 'cell' : 'cells'}`

// The question on saving when values taken out of the dictionary are in cells:
// { message, button, edit, removed: [[value, index in the old list]] }, or null.
const confirming = ref(null)

/**
 * Save, but when values the cells use were taken out of the dictionary, ask
 * first: take them out of those cells, or, when one value was swapped for
 * another on the same line, rename it in them. Unused values just go.
 */
function save() {
  const next = lines()
  const settings = { multi: multi.value, dictionary: next, strict: strict.value }
  const old = props.settings.dictionary ?? []
  const keep = new Set(next.map(key))
  const had = new Set(old.map(key))
  const removed = old.map((v, i) => [v, i]).filter(([v]) => !keep.has(key(v)))
  const used = removed.filter(([v]) => props.usage([v], multi.value) > 0)
  if (!used.length) return finish(settings)
  const added = next.filter((v) => !had.has(key(v)))
  if (removed.length === 1 && added.length === 1 && next.indexOf(added[0]) === removed[0][1]) {
    const [from] = removed[0]
    const to = added[0]
    confirming.value = {
      message: `Rename “${from}” to “${to}” in ${plural(props.usage([from], multi.value))}?`,
      button: 'Rename',
      settings,
      edit: { rename: [from, to] },
      removed,
    }
    return
  }
  const values = used.map(([v]) => v)
  confirming.value = {
    message: `Remove ${list(values)} from ${plural(props.usage(values, multi.value))}? ${
      multi.value ? 'These cells will become empty, or lose that value if they hold several.' : 'These cells will become empty.'
    }`,
    button: 'Remove',
    settings,
    edit: { remove: values },
    removed,
  }
}

function finish(settings, edit = null) {
  emit('save', settings, edit)
  dialog.value.close()
}

/** Not now: the values taken out go back where they were, other edits stay. */
function keepValues() {
  const next = lines()
  for (const [v, i] of confirming.value.removed) next.splice(Math.min(i, next.length), 0, v)
  text.value = next.join('\n')
  confirming.value = null
}

onMounted(() => dialog.value.showModal())
</script>

<template>
  <dialog
    ref="dialog"
    class="chip-settings"
    aria-labelledby="chip-settings-title"
    @close="emit('close')"
    @pointerdown.self="dialog.close()"
  >
    <form method="dialog" @submit.prevent="save">
      <h2 id="chip-settings-title">Chip settings <span class="name">{{ title || 'untitled' }}</span></h2>

      <div class="mode" role="radiogroup" aria-label="Values per cell">
        <button type="button" role="radio" :aria-checked="!multi" :class="{ on: !multi }" @click="setMulti(false)">
          Single select
        </button>
        <button type="button" role="radio" :aria-checked="multi" :class="{ on: multi }" @click="setMulti(true)">
          Multi select
        </button>
      </div>
      <p class="hint">
        {{ multi ? 'A cell like “a, b” shows two chips and is saved as that text.' : 'Each cell is one chip.' }}
      </p>

      <div class="dict">
        <div class="label">
          <label for="chip-dictionary">Dictionary <span class="muted">one value per line</span></label>
          <button type="button" class="link" @click="addMissing">Add values from column</button>
        </div>
        <textarea id="chip-dictionary" v-model="text" v-bind="NO_FILL" name="chip-dictionary" rows="9" spellcheck="false" />
      </div>

      <button
        type="button"
        class="toggle"
        role="checkbox"
        :aria-checked="!strict"
        @click="strict = !strict"
      >
        <span class="check" :class="{ on: !strict }" />Allow values outside the dictionary
      </button>
      <p class="hint">
        {{
          strict
            ? 'Only dictionary values can be picked; other values are marked in the table.'
            : 'The editor suggests dictionary values and accepts new ones.'
        }}
      </p>

      <div v-if="confirming" class="confirm" role="alertdialog" aria-live="assertive">
        <p>{{ confirming.message }}</p>
        <div class="actions">
          <button type="button" @click="keepValues">Cancel</button>
          <button type="button" class="primary" @click="finish(confirming.settings, confirming.edit)">{{ confirming.button }}</button>
        </div>
      </div>
      <div v-else class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary">Save</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.chip-settings {
  width: min(400px, calc(100vw - 32px));
  padding: 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
}
.chip-settings::backdrop { background: color-mix(in srgb, var(--bg) 60%, transparent); }
form { display: flex; flex-direction: column; gap: 8px; padding: 16px 18px 18px; }
h2 {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0 0 6px;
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
button { border: none; background: transparent; }
.mode { display: flex; align-self: flex-start; border: 1px solid var(--edge); }
.mode button { padding: 5px 12px; }
.mode button + button { border-left: 1px solid var(--line); }
.mode button:hover:not(.on) { background: var(--hover); }
.mode button.on { background: var(--fill); color: var(--fill-ink); }
.hint { margin: 0 0 6px; color: var(--muted-2); font-size: 13px; }
.dict { display: flex; flex-direction: column; gap: 6px; }
.label { display: flex; align-items: baseline; gap: 8px; font-weight: 600; font-size: 13px; }
.muted { color: var(--muted); font-weight: 400; }
.link {
  margin-left: auto;
  padding: 0;
  color: var(--blue);
  font-size: 13px;
  font-weight: 400;
}
[data-theme='dark'] .link { color: #8fb0ef; }
.link:hover { text-decoration: underline; }
textarea {
  padding: 6px 8px;
  border: 1px solid var(--edge);
  background: var(--surface);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
  line-height: 18px;
  resize: vertical;
}
textarea:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.toggle { display: flex; align-items: center; gap: 10px; align-self: flex-start; margin-top: 6px; padding: 2px 0; }
.check { flex: none; width: 12px; height: 12px; border: 1px solid var(--edge); }
.check.on { background: var(--blue); border-color: var(--blue); }
.actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
.confirm {
  margin-top: 6px;
  padding: 10px 12px;
  border: 1px solid var(--edge);
  border-left: 4px solid var(--red);
  background: var(--bg);
  font-size: 13px;
}
.confirm p { margin: 0; }
.actions button { padding: 6px 16px; border: 1px solid var(--edge); }
.actions button:hover { background: var(--hover); }
.actions button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions button.primary:hover { background: var(--red); border-color: var(--red); color: #fff; }
</style>
