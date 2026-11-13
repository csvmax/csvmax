<script setup>
import { ref, nextTick, onMounted, onUnmounted } from 'vue'

// "⋯ More" (More options), last on the toolbar's left side. Its items are the default slot, so each is
// written where its state lives (App.vue): a settings row is a .more-item, a checkbox one a button with
// role="menuitemcheckbox" and a .check inside. The panel stays in the page while closed (v-show), so
// toolbar items that don't fit can be teleported into its overflow part, #overflowId (see App.vue fitBar).
const props = defineProps({
  // The overflow part's id: one per toolbar, as a base has one per table.
  overflowId: { type: String, default: 'toolbar-overflow' },
  // A small dot on the button: something in the menu differs from how it starts.
  dot: Boolean,
  dotTitle: { type: String, default: '' },
  // Toolbar items are in the menu: a line parts them from its own items.
  overflowing: Boolean,
})

const open = ref(false)
const root = ref(null)

async function toggle() {
  open.value = !open.value
  if (!open.value) return
  await nextTick()
  root.value?.querySelector('.more-panel button, .more-panel select, .more-panel input')?.focus()
}
function close(refocus = false) {
  open.value = false
  if (refocus) root.value?.querySelector('.more-trigger')?.focus()
}
function onKeydown(e) {
  if (e.key === 'Escape' && open.value && !e.defaultPrevented) {
    e.preventDefault()
    close(true)
  }
}
// A toolbar item's own menu, opened in here, is moved sideways to stay in the window: "⋯ More" opens
// rightwards from the toolbar's left side, wherever that ends.
async function keepInView() {
  await nextTick()
  for (const el of root.value?.querySelectorAll('.overflow :is(.menu, .panel)') ?? []) {
    el.style.translate = ''
    const r = el.getBoundingClientRect()
    const shift = r.width && Math.max(8 - r.left, Math.min(0, document.documentElement.clientWidth - 8 - r.right))
    if (shift) el.style.translate = `${shift}px 0`
  }
}
const outside = (e) => {
  if (open.value && !root.value?.contains(e.target)) close()
}
onMounted(() => document.addEventListener('pointerdown', outside))
onUnmounted(() => document.removeEventListener('pointerdown', outside))
defineExpose({ close })
</script>

<template>
  <div ref="root" class="more" @keydown="onKeydown">
    <button
      class="more-trigger"
      :class="{ on: open }"
      aria-haspopup="true"
      :aria-expanded="open"
      :title="dot && dotTitle ? `More options — ${dotTitle}` : 'More options'"
      @click="toggle"
    >
      <span class="dots" aria-hidden="true">⋯</span>More<span v-if="dot" class="dot" />
    </button>
    <div v-show="open" class="more-panel" role="group" aria-label="More options" @click="keepInView" @keyup="keepInView">
      <div :id="props.overflowId" class="overflow" :class="{ some: overflowing }" />
      <slot :close="close" />
    </div>
  </div>
</template>

<style scoped>
.more { position: relative; flex: none; }
.more-trigger {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px 0 8px;
  border: none;
  background: transparent;
  white-space: nowrap;
}
.more-trigger:hover, .more-trigger.on { background: var(--hover); }
.dots { font-size: 20px; line-height: 1; margin-top: -3px; }
.dot {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--red);
}
.more-panel {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  min-width: 240px;
  padding: 4px 0;
  border: 2px solid var(--edge);
  background: var(--surface);
  font-size: 13px;
}
.overflow { display: flex; flex-direction: column; }
.overflow.some { padding-bottom: 4px; margin-bottom: 4px; border-bottom: 1px solid var(--line); }
</style>
