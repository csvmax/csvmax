<script setup>
import { ref, nextTick, onMounted, onUnmounted } from 'vue'
import { connection, host, connect, demo } from '../server.js'
import { DEMO } from '../demo.js'

// demo: connected with Try the demo.
const emit = defineEmits(['disconnect', 'demo'])

const open = ref(false)
const root = ref(null)
const url = ref(connection.value?.url ?? '')
const token = ref('')
const error = ref('')
const testing = ref(false)

async function toggle() {
  open.value = !open.value
  error.value = ''
  if (!open.value) return
  await nextTick()
  root.value?.querySelector('.panel input, .panel button')?.focus()
}
/** Open the form (a link to a server file while not connected). */
async function show() {
  if (!open.value) await toggle()
}
defineExpose({ show })
function close(refocus = false) {
  open.value = false
  if (refocus) root.value?.querySelector('.trigger')?.focus()
}

async function submit() {
  error.value = ''
  testing.value = true
  try {
    await connect(url.value, token.value)
    token.value = ''
    close(true)
    return true
  } catch (e) {
    error.value = e.message
  } finally {
    testing.value = false
  }
}

/** Try the demo: its server and read-only key filled in, then connected. */
async function tryDemo() {
  url.value = DEMO.server
  token.value = DEMO.key
  if (await submit()) emit('demo')
}

function disconnect() {
  close(true)
  emit('disconnect')
}

const outside = (e) => open.value && !root.value?.contains(e.target) && close()
onMounted(() => document.addEventListener('pointerdown', outside))
onUnmounted(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <div ref="root" class="connect" @keydown.esc="close(true)">
    <button
      class="trigger"
      :class="{ on: open, connected: connection }"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :title="connection ? `Connected to ${connection.url}` : 'Open and save files on your own server'"
      @click="toggle"
    >
      <span class="led" />
      <template v-if="connection">{{ host }}</template>
      <template v-else>Connect to your server</template>
    </button>
    <div v-if="open" class="panel" role="dialog" :aria-label="connection ? 'Server connection' : 'Connect to your server'">
      <template v-if="connection">
        <p class="title">{{ demo ? 'Connected to the demo' : 'Connected' }}</p>
        <p class="url mono">{{ connection.url }}</p>
        <p v-if="demo" class="note">Nothing is saved to the demo: your changes stay in this tab until you reload.</p>
        <p v-else-if="connection.tab" class="note">The link’s key is read-only, so changes can’t be saved there.</p>
        <p v-else class="note">Files opened from it save back there as you edit.</p>
        <p v-if="connection.tab" class="note">Opened from a link, for this tab only.</p>
        <div class="actions">
          <button type="button" class="primary" @click="disconnect">Disconnect</button>
        </div>
        <p v-if="connection.tab" class="note">
          Disconnecting forgets the link’s server in this tab and closes a file open from it. A connection saved in this
          browser is back in a new tab.
        </p>
        <p v-else class="note">Disconnecting forgets the URL and token in this browser and closes a file open from the server.</p>
      </template>
      <form v-else novalidate @submit.prevent="submit">
        <p class="title">Connect to your server</p>
        <label class="field">
          <span>Server URL</span>
          <input v-model="url" type="url" placeholder="https://files.example.com" autocomplete="url" spellcheck="false" required />
        </label>
        <label class="field">
          <span>Bearer token</span>
          <input v-model="token" type="password" autocomplete="off" spellcheck="false" required />
        </label>
        <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }}</p>
        <div class="actions">
          <button v-if="DEMO.server && DEMO.key" type="button" class="demo" :disabled="testing" title="Connect to the csvmax demo: sample files, nothing saved" @click="tryDemo">
            Try the demo
          </button>
          <button type="button" @click="close(true)">Cancel</button>
          <button type="submit" class="primary" :disabled="testing">{{ testing ? 'Connecting…' : 'Connect' }}</button>
        </div>
        <p class="note">
          Kept in this browser’s storage. The server must allow cross-origin requests (CORS) with an Authorization
          header.
        </p>
      </form>
    </div>
  </div>
</template>

<style scoped>
.connect { position: relative; }
.trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  border: 1px solid var(--edge);
  background: transparent;
  font-size: 13px;
  white-space: nowrap;
}
.trigger:hover, .trigger.on { background: var(--hover); }
.led { flex: none; width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid var(--muted); }
.connected .led { border: none; background: #2f9e44; box-shadow: 0 0 0 2px color-mix(in srgb, #2f9e44 25%, transparent); }
.panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  z-index: 30;
  width: min(380px, calc(100vw - 24px));
  padding: 14px 16px;
  border: 2px solid var(--edge);
  background: var(--surface);
}
form { display: flex; flex-direction: column; gap: 10px; }
.panel p { margin: 0; }
.title { font-size: 15px; font-weight: 600; }
.url { margin: 6px 0 4px !important; font-size: 12px; overflow-wrap: anywhere; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.field > span { font-weight: 600; }
input {
  padding: 5px 8px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
}
input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.error { display: flex; gap: 8px; color: var(--red); font-size: 13px; line-height: 1.4; }
.dot { flex: none; width: 10px; height: 10px; margin-top: 4px; background: var(--red); }
.note { color: var(--muted); font-size: 12.5px; line-height: 1.4; }
.actions { display: flex; justify-content: flex-end; gap: 8px; margin: 4px 0; }
.actions button { padding: 6px 16px; border: 1px solid var(--edge); background: transparent; }
.actions button:hover:not(:disabled) { background: var(--hover); }
.actions .primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions .primary:hover:not(:disabled) { background: var(--red); border-color: var(--red); color: #fff; }
.actions button:disabled { opacity: 0.6; cursor: default; }
/* Try the demo: at the start of the row, away from Cancel and Connect. */
.actions .demo { margin-right: auto; }
</style>
