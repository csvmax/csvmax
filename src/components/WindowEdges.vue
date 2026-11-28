<script setup>
import { inject } from 'vue'

// A desktop window's edges and corners (windows.js): dragged, they resize it. Put it in the window's box, which is
// positioned (absolute); the handles reach a little past its border, or stay inside it (inside: a window that clips).
defineProps({ winKey: { type: String, required: true }, inside: Boolean })
const desk = inject('desk')
const EDGES = ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw']
</script>

<template>
  <span v-for="edge in EDGES" :key="edge" class="edge" :class="[edge, { inside }]" aria-hidden="true" @pointerdown="desk.grab($event, winKey, edge)" />
</template>

<style scoped>
.edge { position: absolute; z-index: 50; touch-action: none; }
.n, .s { left: 8px; right: 8px; height: 8px; cursor: ns-resize; }
.e, .w { top: 8px; bottom: 8px; width: 8px; cursor: ew-resize; }
.n { top: -5px; }
.s { bottom: -5px; }
.e { right: -5px; }
.w { left: -5px; }
.ne, .nw, .se, .sw { width: 14px; height: 14px; }
.ne { top: -5px; right: -5px; cursor: nesw-resize; }
.sw { bottom: -5px; left: -5px; cursor: nesw-resize; }
.nw { top: -5px; left: -5px; cursor: nwse-resize; }
.se { bottom: -5px; right: -5px; cursor: nwse-resize; }
.inside.n, .inside.ne, .inside.nw { top: 0; }
.inside.s, .inside.se, .inside.sw { bottom: 0; }
.inside.e, .inside.ne, .inside.se { right: 0; }
.inside.w, .inside.nw, .inside.sw { left: 0; }
.inside.n, .inside.s { height: 6px; }
.inside.e, .inside.w { width: 6px; }
</style>
