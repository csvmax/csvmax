<script setup>
import { Icon } from '../icons.js'
import { supported, on, toggle } from '../fullscreen.js'
</script>

<!-- The header's Full screen button, beside the theme switch (App and BaseApp); not shown where the browser can't. -->
<template>
  <button
    v-if="supported"
    class="fullscreen"
    :aria-pressed="on"
    aria-label="Full screen"
    :title="on ? 'Exit full screen' : 'Full screen'"
    @click="toggle"
  >
    <Icon :name="on ? 'minimize' : 'maximize'" /><span class="strut">&#8203;</span>
  </button>
</template>

<style scoped>
.fullscreen {
  display: flex;
  align-items: center;
  margin: 0 8px 8px 0;
  padding: 5px 7px;
  border: 1px solid var(--edge);
  background: transparent;
  font-size: 13px;
}
.fullscreen .icon { font-size: 15px; }
/* A text line as tall as the theme switch's beside it, so both buttons are the same height. */
.strut { width: 0; }
.fullscreen:hover { background: var(--hover); }
</style>
