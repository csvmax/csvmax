<script setup>
import { ref, nextTick } from 'vue'
import AiPrompt from './AiPrompt.vue'
import { useDropdown } from './dropdown.js'
import { appPrompt } from '../prompts.js'
import { readGuide } from '../apps.js'

// The base's apps (apps.js), in the base's menu as SQL reports are: open one, edit its name and HTML, reorder, take
// it out of the base; New app…, and Copy prompt for AI (the guide and the base's tables).
const props = defineProps({
  // [{ name, path }], in the base's order.
  apps: { type: Array, default: () => [] },
  // () → [{ name, columns }] for the prompt.
  columns: { type: Function, required: true },
  baseName: { type: String, default: '' },
  // An encrypted base: an app taken out is gone (it is inside the file), not left on the server.
  sealed: Boolean,
})
const emit = defineEmits(['open', 'new', 'edit', 'delete', 'move'])

const root = ref(null)
const list = ref(null)
const { open, alignEnd, toggle, close, onKeydown, onFocusout } = useDropdown(root)
const confirming = ref(null)
// The guide, once read for Copy prompt for AI; '' while it isn't shown.
const guide = ref('')
const guideError = ref('')
const promptColumns = ref(null)

function onTrigger(e) {
  confirming.value = null
  promptColumns.value = null
  toggle(e.detail === 0)
}
function pick(event, ...args) {
  close()
  emit(event, ...args)
}
function remove(i) {
  confirming.value = null
  emit('delete', i)
  nextTick(() => root.value?.querySelector('.item')?.focus())
}
async function step(i, by, e) {
  const to = i + by
  if (to < 0 || to >= props.apps.length) return
  const which = e.currentTarget.dataset.dir
  emit('move', i, to)
  await nextTick()
  const button = list.value?.children[to]?.querySelector(`[data-dir="${which}"]`)
  ;(button && !button.disabled ? button : list.value?.children[to]?.querySelector('.item'))?.focus()
}
async function togglePrompt() {
  if (promptColumns.value) return void (promptColumns.value = null)
  guideError.value = ''
  try {
    guide.value = await readGuide()
  } catch (e) {
    guideError.value = `Couldn’t read the guide for the prompt: ${e.message}.`
    return
  }
  promptColumns.value = props.columns()
}
</script>

<template>
  <div ref="root" class="dropdown" @keydown="onKeydown" @focusout="onFocusout">
    <button class="trigger" :class="{ on: open }" aria-haspopup="true" :aria-expanded="open" title="The base's apps: HTML pages that show its tables" @click="onTrigger">
      Apps<span class="caret" />
    </button>
    <div v-if="open" class="panel" :class="{ end: alignEnd }" role="group" aria-label="Apps">
      <ul v-if="apps.length" ref="list" class="list">
        <li v-for="(a, i) in apps" :key="a.path" class="row">
          <template v-if="confirming === i">
            <span class="confirm">{{ sealed ? `Delete “${a.name}”?` : `Take “${a.name}” out of the base?` }}</span>
            <button class="small danger" @click="remove(i)">{{ sealed ? 'Delete' : 'Take out' }}</button>
            <button class="small" @click="confirming = null">Cancel</button>
          </template>
          <template v-else>
            <button class="item" :title="`Open ${a.name}`" @click="pick('open', i)">
              <span class="title">{{ a.name }}</span>
              <span class="path mono">{{ sealed ? 'inside the encrypted base' : a.path }}</span>
            </button>
            <button class="icon edit" :aria-label="`Edit ${a.name}`" title="Edit name and HTML" @click="pick('edit', i)">Edit</button>
            <button class="icon" data-dir="up" :disabled="i === 0" :aria-label="`Move ${a.name} up`" title="Move up" @click="step(i, -1, $event)">
              <span class="arrow up" />
            </button>
            <button class="icon" data-dir="down" :disabled="i === apps.length - 1" :aria-label="`Move ${a.name} down`" title="Move down" @click="step(i, 1, $event)">
              <span class="arrow down" />
            </button>
            <button
              class="icon delete"
              :aria-label="`${sealed ? 'Delete' : 'Take out'} ${a.name}`"
              :title="sealed ? 'Delete the app (it is inside the encrypted base)' : 'Take it out of the base (its file stays on the server)'"
              @click="confirming = i"
            >
              <span class="x" />
            </button>
          </template>
        </li>
      </ul>
      <p v-else class="empty">No apps yet. An app is an HTML page that shows the base's tables: a chart, a board, a calendar.</p>
      <div class="sep" />
      <button class="item" @click="pick('new')"><span class="title">New app…</span></button>
      <button class="item" :aria-expanded="!!promptColumns" @click="togglePrompt"><span class="title">Copy prompt for AI</span></button>
      <p v-if="guideError" class="empty bad">{{ guideError }}</p>
      <AiPrompt v-if="promptColumns" :build="(samples) => appPrompt(guide, baseName, promptColumns, samples)" @close="promptColumns = null" />
    </div>
  </div>
</template>

<style scoped src="./dropdown.css"></style>
<style scoped>
.item { padding-left: 14px; }
.path { max-width: 100%; overflow: hidden; color: var(--muted-2); font-size: 11.5px; text-overflow: ellipsis; white-space: nowrap; }
.icon.edit { width: auto; padding: 0 8px; font-size: 12px; }
.arrow { width: 9px; height: 7px; background: currentColor; }
.arrow.up { clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.arrow.down { clip-path: polygon(0 0, 100% 0, 50% 100%); }
.confirm { flex: 1; min-width: 0; padding: 9px 14px; overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.small { align-self: center; margin-right: 6px; padding: 3px 10px; border: 1px solid var(--edge); background: transparent; font-size: 12.5px; white-space: nowrap; }
.small:hover { background: var(--hover); }
.small.danger { border-color: var(--red); background: var(--red); color: #fff; }
.bad { color: var(--red); }
</style>
