<script setup>
import { ref, nextTick, onMounted, onUnmounted, useId } from 'vue'

defineProps({
  // [{ id, title, note, off? }]: one menu item per way of downloading, the note saying what is and isn't in the file;
  // off: why the item is disabled (shown in its note's place), or '' for none.
  options: { type: Array, default: () => [] },
  disabled: Boolean,
  // The trigger's text; the Copy as menu uses this one too.
  label: { type: String, default: 'Download' },
  // A note in the trigger, such as "Copied" for a moment.
  status: { type: String, default: '' },
})
const uid = useId()
const emit = defineEmits(['pick'])

const open = ref(false)
const root = ref(null)

const items = () => [...(root.value?.querySelectorAll('[role="menuitem"]:not(:disabled)') ?? [])]

async function toggleOpen(focusFirst = false) {
  open.value = !open.value
  if (!open.value) return
  await nextTick()
  if (focusFirst) items()[0]?.focus()
}

function close(refocus = false) {
  open.value = false
  if (refocus) root.value?.querySelector('.trigger')?.focus()
}

function pick(id) {
  close(true)
  emit('pick', id)
}

function onKeydown(e) {
  // Handled: a desktop window it is in (BaseApp) stays open.
  if (e.key === 'Escape') {
    if (open.value) e.preventDefault()
    return close(true)
  }
  if (e.key === 'Tab') return close()
  const all = items()
  const i = all.indexOf(document.activeElement)
  let next
  if (e.key === 'ArrowDown') next = (i + 1) % all.length
  else if (e.key === 'ArrowUp') next = i <= 0 ? all.length - 1 : i - 1
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = all.length - 1
  else return
  e.preventDefault()
  if (!open.value) return toggleOpen(true)
  all[next]?.focus()
}

const outside = (e) => {
  if (open.value && !root.value?.contains(e.target)) close()
}
onMounted(() => document.addEventListener('pointerdown', outside))
onUnmounted(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <div ref="root" class="download-menu" @keydown="onKeydown">
    <button
      class="trigger"
      :class="{ on: open }"
      :disabled="disabled"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click="toggleOpen($event.detail === 0)"
    >
      {{ label }}<span v-if="status" class="status">{{ status }}</span><span class="caret" />
    </button>
    <div v-if="open" class="menu" role="menu" :aria-label="label">
      <button
        v-for="o in options"
        :key="o.id"
        role="menuitem"
        tabindex="-1"
        :aria-labelledby="`${uid}-${o.id}-title`"
        :aria-describedby="`${uid}-${o.id}-note`"
        :disabled="!!o.off"
        :title="o.off || undefined"
        @click="pick(o.id)"
      >
        <span :id="`${uid}-${o.id}-title`" class="title">{{ o.title }}</span>
        <span :id="`${uid}-${o.id}-note`" class="note">{{ o.off || o.note }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.download-menu { position: relative; }
.trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border: none;
  background: transparent;
  white-space: nowrap;
}
.trigger:hover:not(:disabled), .trigger.on { background: var(--hover); }
.trigger:disabled { color: var(--muted); cursor: default; }
.caret {
  width: 9px;
  height: 7px;
  background: currentColor;
  clip-path: polygon(0 0, 100% 0, 50% 100%);
}
.menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  width: max-content;
  max-width: min(600px, 90vw);
  padding: 4px 0;
  border: 2px solid var(--edge);
  background: var(--surface);
}
.menu button {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  padding: 7px 14px;
  border: none;
  background: transparent;
  text-align: left;
}
.menu button:hover:not(:disabled), .menu button:focus-visible { background: var(--hover); outline: none; }
.menu button:disabled { color: var(--muted); cursor: default; }
.title { font-weight: 600; }
.status { color: var(--blue); font-size: 12.5px; }
.note { font-size: 12px; color: var(--muted-2); line-height: 1.35; }
</style>
