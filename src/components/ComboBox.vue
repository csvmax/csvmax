<script setup>
import { ref, computed, watch, nextTick, onUnmounted, useId } from 'vue'
import { NO_FILL } from '../pickers.js'

// A text box with a list to pick from, in place of a <datalist>: browsers only suggest a datalist's entries that
// match what is in the box, so with "$" in it only "$" shows. Here the whole list shows when it opens, and only
// what is typed after that narrows it. Any text can still be typed; the parent decides what to take.
const props = defineProps({
  modelValue: { type: String, default: '' },
  // [{ value, label?, search? }] or strings: value is what goes in the box, label a name beside it,
  // search more words to find it by (an ISO code).
  options: { type: Array, default: () => [] },
  // The most entries listed at once; the rest are reached by typing.
  limit: { type: Number, default: Infinity },
  // A heading over the entries from this index on, such as "ISO codes".
  splitAt: { type: Number, default: -1 },
  splitLabel: { type: String, default: '' },
  inputId: { type: String, default: undefined },
  inputClass: { type: [String, Array, Object], default: '' },
})
// update:modelValue as the text changes; pick when an entry is picked (its value).
const emit = defineEmits(['update:modelValue', 'pick', 'open'])
// Other attributes (aria-label, placeholder) go to the text box.
defineOptions({ inheritAttrs: false })
const uid = useId()

const root = ref(null)
const input = ref(null)
const list = ref(null)
const open = ref(false)
// What the box shows: while it has the focus, what was typed, even when the parent didn't take it.
const text = ref(props.modelValue)
// Typed since the list opened: only then does it narrow the list.
const typed = ref(false)
const active = ref(-1)
const place = ref({})
watch(
  () => props.modelValue,
  (v) => {
    if (document.activeElement !== input.value) text.value = v
  }
)

const entries = computed(() =>
  props.options.map((o, i) => {
    const e = typeof o === 'string' ? { value: o } : o
    return { ...e, index: i, find: [e.value, e.label, e.search].filter(Boolean).join(' ').toLowerCase() }
  })
)
const shown = computed(() => {
  const q = typed.value ? text.value.trim().toLowerCase() : ''
  if (!q) return entries.value.slice(0, props.limit)
  // Within each part of the list (see splitAt): an exact value first, then values that start with it, then the rest.
  const part = (e) => (props.splitAt >= 0 && e.index >= props.splitAt ? 1 : 0)
  const rank = (e) => (e.value.toLowerCase() === q ? 0 : e.value.toLowerCase().startsWith(q) ? 1 : 2)
  return entries.value
    .filter((e) => e.find.includes(q))
    .sort((a, b) => part(a) - part(b) || rank(a) - rank(b) || a.index - b.index)
    .slice(0, props.limit)
})
// The heading goes before the first entry past splitAt.
const headingAt = computed(() => (props.splitAt < 0 ? -1 : shown.value.findIndex((e) => e.index >= props.splitAt)))

/** Under the box, or over it when there is more room there. Fixed, so a dialog or a scrolling panel doesn't clip it. */
function position() {
  const r = input.value?.getBoundingClientRect()
  if (!r) return
  const below = innerHeight - r.bottom
  const up = below < 220 && r.top > below
  const room = Math.max(120, (up ? r.top : below) - 12)
  place.value = {
    left: `${Math.min(r.left, innerWidth - 260)}px`,
    minWidth: `${Math.max(r.width, 220)}px`,
    maxHeight: `${Math.min(300, room)}px`,
    ...(up ? { bottom: `${innerHeight - r.top + 2}px` } : { top: `${r.bottom + 2}px` }),
  }
}

async function show(typing = false) {
  if (open.value) return
  open.value = true
  typed.value = typing
  active.value = -1
  emit('open')
  position()
  addEventListener('scroll', position, true)
  addEventListener('resize', position)
  if (typing) return
  await nextTick()
  // The current value, highlighted where the list has it.
  const i = shown.value.findIndex((e) => e.value === text.value)
  if (i >= 0) {
    active.value = i
    scrollActive()
  }
}
function hide() {
  open.value = false
  removeEventListener('scroll', position, true)
  removeEventListener('resize', position)
}
onUnmounted(hide)

function onInput(e) {
  text.value = e.target.value
  typed.value = true
  show(true)
  // The best match is highlighted, for Enter; with none, Enter keeps what was typed.
  active.value = shown.value.length ? 0 : -1
  emit('update:modelValue', text.value)
}

function pick(entry) {
  text.value = entry.value
  hide()
  emit('pick', entry.value)
}

async function scrollActive() {
  await nextTick()
  list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
}

function onKeydown(e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (!open.value) return show()
    const n = shown.value.length
    if (!n) return
    active.value = e.key === 'ArrowDown' ? (active.value + 1) % n : active.value <= 0 ? n - 1 : active.value - 1
    scrollActive()
  } else if (e.key === 'Enter' && open.value && shown.value[active.value]) {
    e.preventDefault()
    pick(shown.value[active.value])
  } else if (e.key === 'Escape' && open.value) {
    // Only the list closes, not a dialog or menu around it.
    e.preventDefault()
    e.stopPropagation()
    hide()
  } else if (e.key === 'Tab') hide()
}

function onBlur(e) {
  if (root.value?.contains(e.relatedTarget)) return
  hide()
  text.value = props.modelValue
}

function toggle() {
  if (open.value) hide()
  else show()
  input.value?.focus()
}
</script>

<template>
  <div ref="root" class="combo" @focusout="onBlur">
    <input
      :id="inputId"
      ref="input"
      :class="inputClass"
      :value="text"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="open && shown.length > 0"
      :aria-controls="`${uid}-list`"
      :aria-activedescendant="open && active >= 0 ? `${uid}-${active}` : undefined"
      spellcheck="false"
      v-bind="{ ...NO_FILL, name: inputId ?? 'combo-value', ...$attrs }"
      @input="onInput"
      @click="show()"
      @keydown="onKeydown"
    />
    <button
      type="button"
      class="combo-toggle"
      tabindex="-1"
      aria-label="Show the list"
      :disabled="!options.length"
      @mousedown.prevent
      @click="toggle"
    >
      <slot name="arrow"><span class="caret" /></slot>
    </button>
    <ul
      v-show="open && shown.length"
      :id="`${uid}-list`"
      ref="list"
      class="combo-list"
      role="listbox"
      :style="place"
      @mousedown.prevent
    >
      <template v-for="(e, i) in shown" :key="e.index">
        <li v-if="i === headingAt && splitLabel" class="heading" role="presentation">{{ splitLabel }}</li>
        <li
          :id="`${uid}-${i}`"
          role="option"
          :aria-selected="i === active"
          :class="{ on: i === active, current: e.value === modelValue }"
          @click="pick(e)"
          @mousemove="active = i"
        >
          <span class="value">{{ e.value }}</span><span v-if="e.label" class="label">{{ e.label }}</span>
          <span v-if="e.search" class="search">{{ e.search }}</span>
        </li>
      </template>
    </ul>
  </div>
</template>

<style scoped>
.combo { position: relative; display: flex; align-items: stretch; min-width: 0; }
.combo input { flex: 1; min-width: 0; padding-right: 22px; }
.combo-toggle {
  position: absolute;
  top: 1px;
  right: 1px;
  bottom: 1px;
  display: grid;
  place-items: center;
  width: 20px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--muted-2);
}
.combo-toggle:hover:not(:disabled) { color: var(--ink); }
.combo-toggle:disabled { opacity: 0.4; }
.caret { width: 8px; height: 6px; background: currentColor; clip-path: polygon(0 0, 100% 0, 50% 100%); }
.combo-list {
  position: fixed;
  z-index: 100;
  max-width: min(420px, calc(100vw - 16px));
  margin: 0;
  padding: 3px 0;
  overflow-y: auto;
  border: 2px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  list-style: none;
  font-size: 13px;
  text-align: left;
}
.combo-list li[role='option'] {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 4px 10px;
  cursor: pointer;
  white-space: nowrap;
}
.combo-list li.on { background: var(--hover); }
.combo-list li.current .value { color: var(--blue); }
.combo-list .heading {
  margin-top: 3px;
  padding: 6px 10px 2px;
  border-top: 1px solid var(--line);
  color: var(--muted-2);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.value { min-width: 3.2em; overflow: hidden; font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; text-overflow: ellipsis; }
.value:last-child { flex: 1; }
.label { flex: 1; overflow: hidden; text-overflow: ellipsis; }
.search { color: var(--muted); font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
</style>
