<script setup>
import { ref, computed, onMounted } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { Icon } from '../icons.js'
import { DEFAULT_ICON, DEFAULT_ICON_COLOR } from '../base-icons.js'

// An encrypted base's passphrase (sealed.js): asked for to open one ('open'), or chosen for a new one or for a base
// being encrypted ('new'). The passphrase goes to action only, which keeps it in this tab's memory; nothing here
// stores it.
const props = defineProps({
  mode: { type: String, default: 'open' },
  // The base as its readable header shows it: { name, icon, iconColor }.
  info: { type: Object, default: () => ({}) },
  // The file's key, shown under the name.
  fileKey: { type: String, default: '' },
  // 'new' only: what is being encrypted ('create' for a new base, 'encrypt' for Encrypt this base…), and tables left out.
  purpose: { type: String, default: 'create' },
  left: { type: Array, default: () => [] },
  // async (passphrase): opens or creates; what it throws shows here, and the dialog stays for another try.
  action: { type: Function, required: true },
})
const emit = defineEmits(['close'])

const MIN = 8
const dialog = ref(null)
const field = ref(null)
const pass = ref('')
const again = ref('')
const show = ref(false)
const error = ref('')
const busy = ref(false)
const opening = props.mode === 'open'
const title = computed(() => (opening ? 'Enter the passphrase' : props.purpose === 'encrypt' ? 'Encrypt this base' : 'Choose a passphrase'))

async function submit() {
  error.value = ''
  if (!opening) {
    if (pass.value.length < MIN) return (error.value = `Use at least ${MIN} characters; a few words are easier to remember than symbols.`)
    if (pass.value !== again.value) return (error.value = 'The two passphrases aren’t the same.')
  } else if (!pass.value) return (error.value = 'Enter the passphrase.')
  busy.value = true
  try {
    await props.action(pass.value)
    pass.value = again.value = ''
    dialog.value?.close()
  } catch (e) {
    error.value = e.message
    field.value?.select()
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  dialog.value.showModal()
  field.value?.focus()
})
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog passphrase" aria-labelledby="pass-title" @close="emit('close')">
    <form @submit.prevent="submit">
      <h2 id="pass-title">{{ title }}</h2>
      <div class="who">
        <span class="tile-wrap">
          <BaseIcon :icon="info.icon ?? DEFAULT_ICON" :color="info.iconColor ?? DEFAULT_ICON_COLOR" class="tile" />
          <span class="lock" title="Encrypted"><Icon name="lock" /></span>
        </span>
        <span class="text">
          <span class="base-name">{{ info.name }}</span>
          <span class="mono key">{{ fileKey }}</span>
        </span>
      </div>
      <p v-if="opening" class="note">
        This base is encrypted. Its tables and settings open only with its passphrase, here in this tab; CSVmax asks
        again after a reload.
      </p>
      <template v-else>
        <p class="note">
          {{ purpose === 'encrypt' ? 'Its tables and settings are packed into one file and' : 'Its tables and settings are' }}
          encrypted in this browser with the passphrase; the server only ever gets the encrypted file. Readable without
          it: the base’s name, icon and colors.
        </p>
        <p class="warn" role="note">
          <span class="tri" /><span><strong>If you lose the passphrase, the data is lost.</strong> Nobody can open the
          base without it: not you, not CSVmax, not the server. Keep it somewhere safe.</span>
        </p>
      </template>
      <label class="field">
        <span>Passphrase</span>
        <span class="row">
          <input
            ref="field"
            v-model="pass"
            :type="show ? 'text' : 'password'"
            name="passphrase"
            :autocomplete="opening ? 'current-password' : 'new-password'"
            spellcheck="false"
            @input="error = ''"
          />
          <button type="button" class="reveal" :aria-pressed="show" @click="show = !show">{{ show ? 'Hide' : 'Show' }}</button>
        </span>
      </label>
      <label v-if="!opening" class="field">
        <span>Repeat it</span>
        <input v-model="again" :type="show ? 'text' : 'password'" name="passphrase-again" autocomplete="new-password" spellcheck="false" @input="error = ''" />
      </label>
      <p v-if="!opening" class="note">
        Files on the server that the tables point to (Server path images, Markdown and other files) aren’t encrypted:
        only the base’s tables and settings are.
      </p>
      <p v-if="left.length" class="note">Left out, as they aren’t open as tables: {{ left.join(', ') }}.</p>
      <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }}</p>
      <div class="actions">
        <button type="button" @click="dialog.close()">Cancel</button>
        <button type="submit" class="primary" :disabled="busy">
          {{ busy ? (opening ? 'Opening…' : 'Encrypting…') : opening ? 'Open' : purpose === 'encrypt' ? 'Encrypt' : 'Create encrypted base' }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.passphrase { width: min(480px, calc(100vw - 32px)); }
.who { display: flex; align-items: center; gap: 12px; }
.tile-wrap { position: relative; flex: none; }
.tile { font-size: 36px; }
.lock {
  position: absolute;
  right: -5px;
  bottom: -5px;
  display: flex;
  padding: 2px;
  border: 1px solid var(--edge);
  background: var(--surface);
  color: var(--ink);
  font-size: 12px;
}
.text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.base-name { font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.key { overflow: hidden; color: var(--muted-2); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.note { font-size: 13px; line-height: 1.45; color: var(--muted-2); }
.warn { display: flex; gap: 8px; margin: 0; font-size: 13px; line-height: 1.45; }
.tri { flex: none; width: 11px; height: 11px; margin-top: 4px; background: var(--yellow); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.row input { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
.reveal { padding: 4px 10px; border: 1px solid var(--edge); font-size: 12.5px; }
.reveal:hover { background: var(--hover); }
.error { display: flex; align-items: baseline; gap: 8px; margin: 0; color: var(--red); font-size: 13px; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.actions button:disabled { opacity: 0.6; cursor: default; }
</style>
