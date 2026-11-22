<script setup>
import { inject } from 'vue'
import { demo } from '../server.js'
import { showWelcome } from '../demo.js'

// Root's: back to the browser's own connection, or none, on the app's home.
const exitDemo = inject('exitDemo')
</script>

<!-- In the header while in the demo (App and BaseApp): About this demo opens the welcome popup again; Exit demo leaves it. -->
<template>
  <template v-if="demo">
    <button class="about" title="What the csvmax demo is: nothing in it is saved" @click="showWelcome(true)">About this demo</button>
    <button class="exit" title="Leave the demo: nothing in it is saved" @click="exitDemo">Exit demo</button>
  </template>
</template>

<style scoped>
/* As tall as the Full screen button and theme switch beside them (same font size, padding and border). */
button {
  margin: 0 8px 8px 0;
  padding: 5px 10px;
  border: 1px solid transparent;
  font-size: 13px;
}
.about { background: transparent; color: var(--link); }
.about:hover { text-decoration: underline; }
/* Ink on the page's color: black on light. */
.exit { border-color: var(--ink); background: var(--ink); color: var(--ink-inv); font-weight: 600; }
.exit:hover { opacity: 0.85; }
/* Dark theme: dark blue, so it still stands out. */
[data-theme='dark'] .exit { border-color: #1f49a6; background: #1f49a6; color: #fff; }
</style>
