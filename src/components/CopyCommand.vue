<script setup>
import { ref } from 'vue'

// A terminal command to run, with Copy: npx csvmax in the connect form and the disconnected picker, and with the
// folder's cd before it in StoppedDialog (several lines).
const props = defineProps({ command: { type: String, default: 'npx csvmax' } })

const copied = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(props.command)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {}
}
</script>

<template>
  <div class="command" :class="{ lines: command.includes('\n') }">
    <pre class="mono">{{ command }}</pre>
    <button type="button" @click="copy">{{ copied ? 'Copied' : 'Copy' }}</button>
  </div>
</template>

<style scoped>
.command { display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 12px; border: 1px solid var(--line); background: var(--bg); }
.command.lines { align-items: flex-start; padding: 8px 8px 8px 12px; }
pre { flex: 1; min-width: 0; margin: 0; overflow-x: auto; font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
.lines pre { font-size: 12.5px; line-height: 1.6; }
button { flex: none; padding: 3px 12px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font: inherit; font-size: 13px; }
button:hover { background: var(--hover); }
</style>
