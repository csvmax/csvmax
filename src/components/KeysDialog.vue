<script setup>
import { ref, onMounted } from 'vue'
import { host, listKeys, createKey, revokeKey } from '../server.js'
import CopyCommand from './CopyCommand.vue'

// Manage keys… on csvmax's own server (server/api.js), with its admin key: the named keys, each read-write or
// read-only, made here (its token shown once, with Copy) and revoked here (a second click confirms).
const emit = defineEmits(['close'])

const dialog = ref(null)
const keys = ref(null)
const error = ref('')
const name = ref('')
const access = ref('read-write')
const made = ref(null)
const busy = ref(false)
const revoking = ref('')

async function load() {
  try {
    keys.value = await listKeys()
  } catch (e) {
    error.value = `Couldn’t list the keys: ${e.message}.`
  }
}

async function create() {
  error.value = ''
  if (!name.value.trim()) return void (error.value = 'Name the key, such as the person or device it is for.')
  busy.value = true
  try {
    made.value = await createKey(name.value.trim(), access.value)
    name.value = ''
    await load()
  } catch (e) {
    error.value = `Couldn’t make the key: ${e.reason || e.message}.`
  } finally {
    busy.value = false
  }
}

async function revoke(key) {
  if (revoking.value !== key.id) return void (revoking.value = key.id)
  error.value = ''
  busy.value = true
  try {
    await revokeKey(key.id)
    if (made.value?.key.id === key.id) made.value = null
    revoking.value = ''
    await load()
  } catch (e) {
    error.value = `Couldn’t revoke ${key.name}: ${e.message}.`
  } finally {
    busy.value = false
  }
}

const date = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

onMounted(() => {
  dialog.value.showModal()
  load()
})
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog keys-dialog" aria-labelledby="keys-title" @close="emit('close')" @pointerdown.self="dialog.close()">
    <form novalidate @submit.prevent="create">
      <h2 id="keys-title">Keys <span class="name">{{ host }}</span></h2>
      <p class="note">
        Your admin key opens every file and makes these. Give each person or device its own key, and revoke it when it is
        no longer needed. A read-only key can list and read files, and can be shared in a link.
      </p>
      <p v-if="!keys && !error" class="note">Loading…</p>
      <ul v-else-if="keys?.length" class="keys">
        <li v-for="k in keys" :key="k.id">
          <span class="key-name">{{ k.name }}</span>
          <span class="muted">{{ k.access === 'read-only' ? 'Read-only' : 'Read-write' }} · {{ date(k.created) }}</span>
          <button type="button" class="revoke" :class="{ confirm: revoking === k.id }" :disabled="busy" @click="revoke(k)" @blur="revoking === k.id && (revoking = '')">
            {{ revoking === k.id ? 'Revoke?' : 'Revoke' }}
          </button>
        </li>
      </ul>
      <p v-else-if="keys" class="note">No other keys yet.</p>
      <div v-if="made" class="made" role="status">
        <p><strong>{{ made.key.name }}</strong>’s key. Copy it now: it isn’t shown again.</p>
        <CopyCommand :command="made.token" />
      </div>
      <div class="row">
        <input v-model="name" aria-label="Name" placeholder="Name, such as Laptop or Anna" maxlength="100" />
        <select v-model="access" aria-label="Access">
          <option value="read-write">Read-write</option>
          <option value="read-only">Read-only</option>
        </select>
        <button type="submit" class="make" :disabled="busy">Make key</button>
      </div>
      <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }}</p>
      <div class="actions">
        <button type="button" class="primary" @click="dialog.close()">Done</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.keys-dialog { width: min(520px, calc(100vw - 32px)); }
.keys { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); font-size: 13px; }
.keys li { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--line); }
.key-name { flex: 1; min-width: 0; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.revoke, .make { padding: 3px 12px; border: 1px solid var(--edge); font-size: 13px; }
.revoke:hover:not(:disabled), .make:hover:not(:disabled) { background: var(--hover); }
.revoke.confirm { border-color: var(--red); background: var(--red); color: #fff; }
.made { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.made p { margin: 0; }
.error { display: flex; gap: 8px; margin: 0; color: var(--red); font-size: 13px; line-height: 1.4; }
.dot { flex: none; width: 10px; height: 10px; margin-top: 4px; background: var(--red); }
</style>
