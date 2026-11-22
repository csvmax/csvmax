<script setup>
import { ref, computed, onMounted } from 'vue'

// Local mode's folder server is gone (npx csvmax stopped: server.js stopped): a modal over the page, so nothing more is
// edited where it can't be saved. No Escape: the ways out are npx csvmax answering again (a pause), or a new run of it in
// the same folder (self: the page npx csvmax serves, which reconnects), either of which unmounts it (App and BaseApp
// show it only while stopped), or else Disconnect, on csvmax.com only (--direct): a page npx csvmax served has nowhere to
// go once it is gone, and is closed instead. here: stopped from this tab (Stop the local server). files: the keys with
// edits not saved to the folder, each with a Download of the file as it would have been saved (download(key)).
const props = defineProps({
  root: { type: String, required: true },
  files: { type: Array, default: () => [] },
  self: Boolean,
  here: Boolean,
})
const emit = defineEmits(['download', 'disconnect'])

// To keep working: npx csvmax run again in the folder, which opens a new tab (this one's key was that run's only).
// The folder quoted when the shell would split it.
const command = computed(() => `cd ${/^[\w@%+=:,./\\~-]+$/.test(props.root) ? props.root : `"${props.root}"`}\nnpx csvmax`)
const copied = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(command.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {}
}

const dialog = ref(null)
const downloaded = ref(new Set())
function download(key) {
  emit('download', key)
  downloaded.value = new Set([...downloaded.value, key])
}
onMounted(() => dialog.value.showModal())
// Chrome lets Esc close a modal dialog despite cancel.prevent when the page had no user activation since: shown again,
// as it stays up for as long as it is mounted (until Disconnect, or the server answering again).
const reopen = () => dialog.value && !dialog.value.open && dialog.value.showModal()
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog stopped-dialog" aria-labelledby="stopped-title" @cancel.prevent @close="reopen">
    <form method="dialog">
      <h2 id="stopped-title">{{ here ? 'Local server stopped' : 'Disconnected: npx csvmax stopped' }}</h2>
      <p class="lead">
        <template v-if="here">You stopped npx csvmax from this tab.</template> This tab can’t reach <span class="mono">{{ root }}</span> any more, so nothing can be opened from it or saved
        to it.
      </p>
      <template v-if="files.length">
        <p class="note">{{ files.length > 1 ? 'These have' : 'This has' }} changes that aren’t saved to the folder. Download them to keep them:</p>
        <ul class="files">
          <li v-for="key in files" :key="key">
            <span class="mono name" :title="key">{{ key }}</span>
            <button type="button" :class="{ done: downloaded.has(key) }" @click="download(key)">
              {{ downloaded.has(key) ? 'Downloaded' : 'Download' }}
            </button>
          </li>
        </ul>
      </template>
      <p v-if="self" class="lead">
        To keep working, run it again in the folder. This tab reconnects by itself{{ files.length ? ' and saves the changes' : '' }}.
        Otherwise, close the tab.
      </p>
      <p v-else class="lead">To keep working, run it again in the folder. It opens csvmax in a new tab.</p>
      <div class="command">
        <pre class="mono">{{ command }}</pre>
        <button type="button" @click="copy">{{ copied ? 'Copied' : 'Copy' }}</button>
      </div>
      <p v-if="!self" class="note">
        If it was only paused (a sleeping laptop), this closes by itself once it answers{{ files.length ? ', and the changes are saved' : '' }}.
      </p>
      <div v-if="!self" class="actions">
        <button type="button" class="primary" @click="emit('disconnect')">
          {{ files.length && files.some((k) => !downloaded.has(k)) ? 'Disconnect without them' : 'Disconnect' }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.stopped-dialog { width: min(560px, calc(100vw - 32px)); }
.lead { margin: 0; font-size: 13.5px; line-height: 1.5; }
.lead .mono { font-size: 12.5px; }
.files { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; border: 1px solid var(--line); }
.files li { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 3px 4px 3px 10px; }
.files li + li { border-top: 1px solid var(--line); }
.files .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.files button { flex: none; padding: 4px 12px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font: inherit; }
.files button:hover { background: var(--hover); }
.files button.done { color: var(--muted-2); }
.command { display: flex; align-items: flex-start; gap: 10px; padding: 8px 8px 8px 12px; border: 1px solid var(--line); background: var(--bg); }
.command pre { flex: 1; min-width: 0; margin: 0; overflow-x: auto; font-size: 12.5px; line-height: 1.6; }
.command button { flex: none; padding: 4px 12px; border: 1px solid var(--edge); }
.command button:hover { background: var(--hover); }
</style>
