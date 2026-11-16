<script setup>
import { demo } from '../server.js'
import { showWelcome } from '../demo.js'
</script>

<!-- In the header while in the demo (App and BaseApp): opens the welcome popup again. -->
<template>
  <button v-if="demo" class="demo-badge" title="You’re in the csvmax demo: nothing is saved. Click for more." @click="showWelcome">Demo</button>
</template>

<style scoped>
/* As tall as the Full screen button and theme switch beside it (same font size, padding and border). */
.demo-badge {
  margin: 0 8px 8px 0;
  padding: 5px 10px;
  border: 1px solid var(--blue);
  background: transparent;
  color: var(--blue);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
[data-theme='dark'] .demo-badge { border-color: var(--link); color: var(--link); }
.demo-badge:hover { background: var(--hover); }
</style>
