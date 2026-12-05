<script setup>
import { ref, onMounted } from 'vue'
import { logOutAccess } from '../server.js'

// The Cloudflare Access sign-in ran out (server.js accessEnded): a modal over the page, so nothing more is edited
// while it can't be saved. No Escape: the ways out are signing in again in another tab (this one is asked every few
// seconds, then unmounts it and saves what was waiting), or Log out.
const dialog = ref(null)
const opened = ref(false)
function signIn() {
  window.open(`${location.origin}${import.meta.env.BASE_URL}`, '_blank')
  opened.value = true
}
onMounted(() => dialog.value.showModal())
// Chrome lets Esc close a modal dialog despite cancel.prevent without a user activation since: shown again.
const reopen = () => dialog.value && !dialog.value.open && dialog.value.showModal()
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog access-dialog" aria-labelledby="access-title" @cancel.prevent @close="reopen">
    <form method="dialog">
      <h2 id="access-title">Your session has ended</h2>
      <p class="lead">Your Cloudflare Access sign-in has ended, so CSVmax is locked: nothing can be opened or saved until you sign in again.</p>
      <p class="lead">
        Sign in again in a new tab. This one unlocks by itself and saves any changes that were waiting; then close the
        other tab.
      </p>
      <p v-if="opened" class="note" role="status">Waiting for you to sign in…</p>
      <div class="actions">
        <button type="button" @click="logOutAccess">Log out</button>
        <button type="button" class="primary" @click="signIn">Sign in again</button>
      </div>
      <p class="note">Log out leaves CSVmax; changes not saved yet are lost.</p>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.access-dialog { width: min(480px, calc(100vw - 32px)); }
.lead { margin: 0; font-size: 13.5px; line-height: 1.5; }
</style>
