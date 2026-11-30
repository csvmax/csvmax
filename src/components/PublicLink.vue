<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { publicLink, isImageKey } from '../server.js'
import { notify } from '../files.js'
import { Icon } from '../icons.js'

// Server files' "Public link" (Highland's PublicLink) for a file, or a folder (a path ending in "/"): a panel that
// turns its link (/p/<id>/<name>, no key needed) on or off and copies it, with an image's thumbnail link and a
// Markdown file's rendered page. Inside a public folder it is public through it (via): the links are the folder's and
// the toggle is locked. Only with a read-write key on a server with public links (whoami modules.public).
const props = defineProps({ path: { type: String, required: true }, compact: Boolean })
const emit = defineEmits(['change'])

const open = ref(false)
const link = ref(null) // { path, public, url?, thumbUrl?, renderedUrl?, via?, ownUrl? }
const busy = ref(false)
const el = ref(null)
const folder = computed(() => props.path.endsWith('/'))
const thumbLink = computed(() => !folder.value && isImageKey(props.path) && !/\.svg$/i.test(props.path))
const via = computed(() => link.value?.via)

async function load() {
  try {
    link.value = await publicLink(props.path)
  } catch (e) {
    notify(`Couldn’t read the public link: ${e.message}`, 'error')
  }
}
onMounted(load)

async function set(on) {
  busy.value = true
  try {
    link.value = await publicLink(props.path, on)
    notify(on ? `${props.path} is public` : `Public link to ${props.path} turned off`)
    emit('change', link.value)
  } catch (e) {
    notify(`Not changed: ${e.message}`, 'error')
  } finally {
    busy.value = false
  }
}

const URLS = { link: ['url', 'Public link copied'], thumb: ['thumbUrl', 'Thumbnail link copied'], rendered: ['renderedUrl', 'Rendered link copied'], own: ['ownUrl', 'Its own link copied'] }
async function copy(kind = 'link') {
  const [field, done] = URLS[kind]
  try {
    await navigator.clipboard.writeText(link.value[field])
    notify(done)
  } catch {
    notify('Couldn’t copy; select the link and copy it.', 'error')
  }
}

const outside = (e) => {
  if (!el.value?.contains(e.target)) open.value = false
}
onMounted(() => addEventListener('pointerdown', outside))
onBeforeUnmount(() => removeEventListener('pointerdown', outside))
</script>

<template>
  <div ref="el" class="public-link" :class="{ compact }">
    <button
      :class="{ on: link?.public }"
      :aria-expanded="open"
      :title="compact ? (via ? `Public through folder /${via}` : link?.public ? 'Public link on' : 'Public link') : undefined"
      :aria-label="compact ? 'Public link' : undefined"
      @click="open = !open"
    >
      <Icon name="globe" /><template v-if="!compact"> {{ link?.public ? 'Public' : 'Public link' }}</template>
    </button>
    <div v-if="open" class="panel" role="dialog" aria-label="Public link">
      <label class="toggle" :class="{ locked: via }">
        <input type="checkbox" :checked="link?.public" :disabled="busy || !link || !!via" @change="set($event.target.checked)" />
        <template v-if="via"><Icon name="lock" /> Public through folder <span class="mono">/{{ via }}</span></template>
        <template v-else>{{ folder ? 'Anyone with the link can open this folder and every file in it, without a key' : 'Anyone with the link can open this file, without a key' }}</template>
      </label>
      <template v-if="link?.public">
        <div class="url">
          <input class="mono" :value="link.url" readonly aria-label="Public link" @focus="$event.target.select()" />
          <button class="primary" @click="copy()">Copy link</button>
        </div>
        <div v-if="(thumbLink && link.thumbUrl) || link.renderedUrl || link.ownUrl" class="more">
          <button v-if="thumbLink && link.thumbUrl" @click="copy('thumb')"><Icon name="file-image" /> Copy thumbnail link</button>
          <button v-if="link.renderedUrl" @click="copy('rendered')"><Icon name="file-text" /> Copy rendered link</button>
          <button v-if="link.ownUrl" @click="copy('own')"><Icon name="globe" /> Copy its own link</button>
        </div>
        <p v-if="via" class="note">Everything in /{{ via }} is public while that folder is, so this {{ folder ? 'folder’s' : 'file’s' }} link can’t be changed here. Make /{{ via }} private to change it.</p>
        <p v-else class="note">{{ folder ? 'Files added to the folder later are public too. ' : '' }}Turning it off ends this link at once. Turning it on again gives a new one.</p>
      </template>
      <p v-else-if="busy" class="note">Turning it on…</p>
    </div>
  </div>
</template>

<style scoped>
.public-link { position: relative; }
.public-link > button { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border: none; background: transparent; color: var(--ink); white-space: nowrap; }
.public-link > button:hover { background: var(--hover); }
.public-link > button.on { color: var(--blue); font-weight: 600; }
[data-theme='dark'] .public-link > button.on { color: var(--link); }
.public-link.compact > button { justify-content: center; width: 28px; height: 28px; padding: 0; color: var(--muted-2); }
.public-link.compact > button.on { color: var(--blue); }
[data-theme='dark'] .public-link.compact > button.on { color: var(--link); }
.panel { position: absolute; top: calc(100% + 4px); left: 0; z-index: 40; display: flex; flex-direction: column; gap: 10px; width: min(460px, calc(100vw - 32px)); padding: 14px; border: 2px solid var(--edge); background: var(--surface); text-align: left; white-space: normal; }
.compact .panel { left: auto; right: 0; }
.toggle { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.toggle input { accent-color: var(--blue); }
.toggle.locked { font-weight: 600; }
.url { display: flex; gap: 6px; }
.url input { flex: 1; min-width: 0; padding: 5px 8px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font-size: 12px; }
button { font: inherit; color: var(--ink); }
.url .primary { padding: 5px 14px; border: 1px solid var(--fill); background: var(--fill); color: var(--fill-ink); font-weight: 600; white-space: nowrap; }
.url .primary:hover { background: var(--red); border-color: var(--red); color: #fff; }
.more { display: flex; flex-wrap: wrap; gap: 6px; }
.more button { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--edge); background: transparent; font-size: 13px; white-space: nowrap; }
.more button:hover { background: var(--hover); }
.note { margin: 0; color: var(--muted-2); font-size: 12px; }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
</style>
