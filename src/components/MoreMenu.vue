<script setup>
import { ref, nextTick, onMounted, onUnmounted } from 'vue'

// The toolbar's "⋯" (More options) menu, at its right end. Its items are the default slot, so each is
// written where its state lives (App.vue): a settings row is a .more-item, a checkbox one a button with
// role="menuitemcheckbox" and a .check inside. The panel stays in the page while closed (v-show), so
// toolbar items that don't fit can be teleported into its #toolbar-overflow part (see App.vue fitBar).
defineProps({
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
      aria-label="More options"
      :title="dot && dotTitle ? `More options — ${dotTitle}` : 'More options'"
      @click="toggle"
    >
      <span class="dots" aria-hidden="true">⋯</span><span v-if="dot" class="dot" />
    </button>
    <div v-show="open" class="more-panel" role="group" aria-label="More options">
      <div id="toolbar-overflow" class="overflow" :class="{ some: overflowing }" />
      <slot :close="close" />
    </div>
  </div>
</template>

<style scoped>
.more { position: relative; flex: none; }
.more-trigger {
  position: relative;
  display: grid;
  place-items: center;
  width: 34px;
  height: 28px;
  padding: 0;
  border: none;
  background: transparent;
}
.more-trigger:hover, .more-trigger.on { background: var(--hover); }
.dots { font-size: 20px; line-height: 1; }
.dot {
  position: absolute;
  top: 3px;
  right: 4px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--red);
}
.more-panel {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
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
