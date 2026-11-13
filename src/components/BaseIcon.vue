<script setup>
import { computed } from 'vue'
import { iconMarkup, tileColors } from '../base-icons.js'
import { theme } from '../theme.js'

// A base's icon on its colour's tile (base-icons.js), 1em square: set its size with font-size. The theme's tile;
// empty while the full icon set loads for an icon that isn't one of the suggested ones.
const props = defineProps({
  icon: { type: String, required: true },
  color: { type: String, required: true },
  // 'light' or 'dark' to draw it as in that theme (Edit details' previews); the page's theme by default.
  theme: { type: String, default: '' },
})
const colors = computed(() => tileColors(props.color, props.theme || theme.value))
const svg = computed(() => {
  const inner = iconMarkup(props.icon)
  return inner
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`
    : ''
})
</script>

<template>
  <span class="base-icon" :style="{ background: colors.tile, color: colors.ink }" aria-hidden="true" v-html="svg" />
</template>

<style scoped>
.base-icon {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 1em;
  height: 1em;
  border-radius: 22%;
}
.base-icon :deep(svg) { width: 62%; height: 62%; display: block; }
</style>
