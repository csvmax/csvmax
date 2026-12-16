<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { connection, host, connect, connectNext, homePath, demo, stopped, hostedUrl, serverInfo, ACCESS_TOKEN, viaAccess, filesOffered } from '../server.js'
import { Icon } from '../icons.js'
import CopyCommand from './CopyCommand.vue'

const KeysDialog = defineAsyncComponent(() => import('./KeysDialog.vue'))

const emit = defineEmits(['disconnect'])
// Server files, where it is offered (server.js filesOffered): the page's own way to open it (App's openServerFiles,
// BaseApp's openFiles), given as @server-files. A prop rather than an emit so the button shows only where a page
// listens: Server files itself uses this form too, without it.
const props = defineProps({ onServerFiles: Function })
const files = ref(false)

// In the demo the button is the one for connecting your own server: the demo isn't a connection of yours (it is kept
// in this page only, server.js use), and connecting yours replaces it (submit).
const mine = computed(() => (demo.value ? null : connection.value))
const open = ref(false)
// Opened from the page (the empty page's Connect…): the same form, as a dialog in the middle of the window over a
// backdrop, instead of over the button. opener gets the focus back when it closes.
const centered = ref(false)
let opener = null
const root = ref(null)
// On a page csvmax's own server serves (server.js hostedUrl), its URL is filled in: only the key is asked for.
const url = ref(mine.value?.url ?? hostedUrl)
const hosted = computed(() => !!hostedUrl && url.value.trim().replace(/\/+$/, '') === hostedUrl)
// Connected with csvmax's own server's admin key (or an admin's Cloudflare Access login): Manage keys… (KeysDialog).
const admin = ref(false)
// Connected with a Cloudflare Access login: who, as whoami says.
const login = ref('')
const managing = ref(false)
const token = ref('')
const error = ref('')
const testing = ref(false)

// Local mode is started from a terminal, not from here (bin/csvmax.mjs opens its own tab, connected): the form only
// says how, with the command to copy (CopyCommand).

async function openForm(middle) {
  centered.value = middle
  opener = middle ? document.activeElement : null
  open.value = true
  error.value = ''
  if (mine.value && !mine.value.local)
    serverInfo(mine.value).then((info) => {
      admin.value = info?.server === 'csvmax' && info.admin === true
      login.value = mine.value?.token === ACCESS_TOKEN ? `${info?.key ?? ''}${info?.access === 'read-only' ? ', read-only' : ''}` : ''
    })
  if (props.onServerFiles && mine.value) filesOffered(mine.value).then((yes) => (files.value = yes))
  await nextTick()
  // The remote server's URL when the form shows (below the local folder's Copy), else the panel's first button.
  // On csvmax's own server, the key: its URL is filled in.
  ;(root.value?.querySelector(hosted.value ? '.panel input[type=password]' : '.panel input') ?? root.value?.querySelector('.panel button'))?.focus()
}
const toggle = () => (open.value && !centered.value ? close() : openForm(false))
/** Open the form, from the page rather than the button: with centered, in the middle of the window. */
const show = ({ centered = false } = {}) => openForm(centered)
defineExpose({ show })
function close(refocus = false) {
  open.value = false
  if (refocus) (opener?.isConnected ? opener : root.value?.querySelector('.trigger'))?.focus()
  opener = null
}

async function submit() {
  error.value = ''
  testing.value = true
  try {
    // From the demo: kept for this browser, then the page starts afresh on it at the app's home, leaving nothing open
    // from the demo that could save to it. The demo's own server and key just close the form.
    if (demo.value) {
      if (await connectNext(url.value, token.value)) return void location.assign(homePath)
    } else await connect(url.value, token.value)
    url.value = mine.value?.url ?? hostedUrl
    token.value = ''
    close(true)
    return true
  } catch (e) {
    error.value = e.message
  } finally {
    testing.value = false
  }
}

function manageKeys() {
  close()
  managing.value = true
}

function serverFiles() {
  close()
  props.onServerFiles()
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
      :class="{ on: open && !centered, connected: mine && !stopped, stopped: mine?.local && stopped }"
      aria-haspopup="dialog"
      :aria-expanded="open && !centered"
      :title="mine?.local && stopped ? `npx csvmax stopped: ${mine.local.root} isn’t connected` : mine ? `Connected to ${mine.local?.root ?? mine.url}` : 'Open and save files in a folder on this computer, or on your own server'"
      @click="toggle"
    >
      <span class="led" />
      <template v-if="mine">{{ host }}<span v-if="mine.local && stopped" class="state"> · stopped</span></template>
      <template v-else>Connect a folder or server</template>
    </button>
    <div v-if="open && centered" class="backdrop" @pointerdown="close(true)" />
    <div
      v-if="open"
      class="panel"
      :class="{ centered }"
      role="dialog"
      :aria-modal="centered || undefined"
      :aria-label="mine?.local ? 'Local folder' : mine ? 'Server connection' : 'Connect a folder or server'"
    >
      <template v-if="mine?.local">
        <p class="title">Local folder</p>
        <p class="url mono">{{ mine.local.root }}</p>
        <p v-if="stopped" class="error" role="alert">
          <span class="dot" />npx csvmax stopped, so nothing here is saved to the folder.
          <template v-if="mine.local.self">Run npx csvmax again in the folder: this tab reconnects.</template>
          <template v-else>To keep unsaved changes, download the file first. Then run npx csvmax again: it opens a new tab.</template>
        </p>
        <p class="note">Served by npx csvmax at {{ mine.url }}. Files opened from it save back to the folder as you edit.</p>
        <p class="note">{{ mine.local.self ? 'Every CSVmax tab at this address connects to it while npx csvmax runs.' : 'For this tab only, while npx csvmax runs.' }}</p>
        <template v-if="!stopped">
          <div class="actions">
            <button v-if="files && onServerFiles" type="button" class="files" @click="serverFiles"><Icon name="hard-drive" />Server files</button>
            <button type="button" class="primary" @click="disconnect">{{ mine.local.self ? 'Stop the local server' : 'Stop the local server and disconnect' }}</button>
          </div>
          <p class="note">
            Saves your changes first, then ends npx csvmax, as Ctrl+C in its terminal does. Other CSVmax tabs on this folder
            stop with it. To continue, run npx csvmax in the folder again{{ mine.local.self ? ': this tab reconnects' : '' }}.
          </p>
        </template>
      </template>
      <template v-else-if="mine">
        <p class="title">Connected</p>
        <p class="url mono">{{ mine.url }}</p>
        <p v-if="login" class="note">Signed in with Cloudflare Access as {{ login }}.</p>
        <p v-if="mine.tab" class="note">The link’s key is read-only, so changes can’t be saved there.</p>
        <p v-else class="note">Files opened from it save back there as you edit.</p>
        <p v-if="mine.tab" class="note">Opened from a link, for this tab only.</p>
        <div class="actions">
          <button v-if="files && onServerFiles" type="button" class="files" @click="serverFiles"><Icon name="hard-drive" />Server files</button>
          <button v-if="admin" type="button" @click="manageKeys">Manage keys…</button>
          <button type="button" class="primary" @click="disconnect">{{ viaAccess ? 'Log out' : 'Disconnect' }}</button>
        </div>
        <p v-if="mine.tab" class="note">
          Disconnecting forgets the link’s server in this tab and closes a file open from it. A connection saved in this
          browser is back in a new tab.
        </p>
        <p v-else-if="viaAccess" class="note">Logging out saves your changes, then signs you out of Cloudflare Access.</p>
        <p v-else class="note">Disconnecting forgets the URL and token in this browser and closes a file open from the server.</p>
      </template>
      <form v-else novalidate :class="{ hosted }" @submit.prevent="submit">
        <section class="local" aria-labelledby="connect-local-title">
          <p id="connect-local-title" class="title">Connect a local folder</p>
          <p class="note">Run this in a terminal, in the folder you want to work on. CSVmax opens in a new tab, connected to it, and saves back to the folder as you edit.</p>
          <CopyCommand />
          <p class="note">Needs Node.js.</p>
        </section>
        <p class="or" aria-hidden="true"><span>or</span></p>
        <p class="title">{{ hosted ? 'Connect to this server' : 'Connect to a remote server' }}</p>
        <label class="field">
          <span>Server URL</span>
          <input v-model="url" type="url" placeholder="https://files.example.com" autocomplete="url" spellcheck="false" required />
        </label>
        <label class="field">
          <span>{{ hosted ? 'Key' : 'Bearer token' }}</span>
          <input v-model="token" type="password" autocomplete="off" spellcheck="false" required />
        </label>
        <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }}</p>
        <div class="actions">
          <button type="button" @click="close(true)">Cancel</button>
          <button type="submit" class="primary" :disabled="testing">{{ testing ? 'Connecting…' : 'Connect' }}</button>
        </div>
        <p v-if="demo" class="note">You’re in the demo. Connecting leaves it: the page reloads on your server, and changes made in the demo are dropped.</p>
        <p v-if="hosted" class="note">Kept in this browser’s storage. Your admin key, or one it made for you.</p>
        <p v-else class="note">
          Kept in this browser’s storage. The server must allow cross-origin requests (CORS) with an Authorization
          header.
        </p>
      </form>
    </div>
    <KeysDialog v-if="managing" @close="managing = false" />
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
.stopped { color: var(--red); font-weight: 600; }
.stopped .led { border: none; background: var(--red); box-shadow: 0 0 0 2px color-mix(in srgb, var(--red) 25%, transparent); }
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
/* Opened from the page: the same panel, in the middle of the window. */
.panel.centered {
  position: fixed;
  top: 50%;
  left: 50%;
  right: auto;
  bottom: auto;
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  transform: translate(-50%, -50%);
}
.backdrop { position: fixed; inset: 0; z-index: 30; background: color-mix(in srgb, var(--bg) 60%, transparent); }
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
.actions .files { display: inline-flex; align-items: center; gap: 6px; margin-right: auto; padding-left: 12px; }
.actions button:disabled { opacity: 0.6; cursor: default; }
.local { display: flex; flex-direction: column; gap: 8px; }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.or { display: flex; align-items: center; gap: 10px; margin: 4px 0 !important; color: var(--muted-2); font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; }
/* On csvmax's own server, connecting to it comes first, the local folder after. */
.hosted .or { order: 1; }
.hosted .local { order: 2; }
.or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--line); }
</style>
