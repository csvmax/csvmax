<script setup>
import { computed, inject } from 'vue'

// A desktop window's Minimize button, and Maximize / Restore with maximize (windows.js), for its title bar, left of
// its ×. Each is as big as the × beside it: size, its width and height in px.
const props = defineProps({ winKey: { type: String, required: true }, maximize: Boolean, size: { type: Array, default: () => [30, 28] } })
const desk = inject('desk')
const max = computed(() => !!desk.wins[props.winKey]?.max)
</script>

<template>
  <span class="win-controls" :style="{ '--w': `${size[0]}px`, '--h': `${size[1]}px` }">
    <button type="button" aria-label="Minimize" title="Minimize" @click="desk.minimize(winKey)">
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 6h9" /></svg>
    </button>
    <button v-if="maximize" type="button" :aria-label="max ? 'Restore' : 'Maximize'" :title="max ? 'Restore' : 'Maximize'" @click="desk.toggleMax(winKey)">
      <svg v-if="max" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 4V1.5h6.5V8H8" /><rect x="1.5" y="4" width="6.5" height="6.5" /></svg>
      <svg v-else viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" /></svg>
    </button>
  </span>
</template>

<style scoped>
.win-controls { display: flex; flex: none; align-self: center; }
button {
  display: grid;
  place-items: center;
  width: var(--w);
  height: var(--h);
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
}
button:hover { background: var(--hover); }
svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.8; }
</style>
