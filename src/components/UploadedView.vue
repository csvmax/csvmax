<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { baseName, parentOf } from '../files.js'
import { Icon } from '../icons.js'

// Add image's "Uploaded" view (Highland's UploadedView): the public links of images just uploaded public (with Make
// public, or into a public folder). One image gets its link, thumbnail link and path, each with Copy, plus Copy
// Markdown and Open; several get one list with each image's copy buttons, plus Copy all links.
// items: [{ path, url, thumbUrl?, blob? }].
const props = defineProps({ items: { type: Array, required: true } })
const emit = defineEmits(['done', 'another'])

const previews = props.items.map((i) => (i.blob ? URL.createObjectURL(i.blob) : i.url))
onBeforeUnmount(() => previews.forEach((u, k) => props.items[k].blob && URL.revokeObjectURL(u)))

const single = computed(() => props.items.length === 1)
const fields = (item) =>
  [
    ['link', 'Public link', item.url],
    item.thumbUrl && !/\.svg$/i.test(item.path) && ['thumb', 'Thumbnail', item.thumbUrl],
    ['path', 'Path', '/' + item.path],
  ].filter(Boolean)
const markdown = (item) => `![${baseName(item.path).replace(/\.[^.]+$/, '')}](${item.url})`

// "Copied" shows on the button pressed for a moment, since the status line is behind the dialog.
const copied = ref('')
let timer
async function copy(id, value) {
  try {
    await navigator.clipboard.writeText(value)
    copied.value = id
  } catch {
    copied.value = ''
    return
  }
  clearTimeout(timer)
  timer = setTimeout(() => (copied.value = ''), 1500)
}
const all = () => props.items.map((i) => i.url).join('\n')
</script>

<template>
  <div class="uploaded">
    <template v-if="single">
      <div class="one">
        <div class="frame"><img :src="previews[0]" :alt="baseName(items[0].path)" /></div>
        <div class="fields">
          <div v-for="[id, label, value] in fields(items[0])" :key="id" class="field">
            <span>{{ label }}</span>
            <span class="row">
              <input class="mono" :value="value" readonly :aria-label="label" @focus="$event.target.select()" />
              <button type="button" :class="{ done: copied === id }" @click="copy(id, value)">
                <Icon :name="copied === id ? 'check' : 'copy'" /> {{ copied === id ? 'Copied' : 'Copy' }}
              </button>
            </span>
          </div>
          <div class="more">
            <button type="button" :class="{ done: copied === 'md' }" @click="copy('md', markdown(items[0]))">
              <Icon :name="copied === 'md' ? 'check' : 'copy'" /> {{ copied === 'md' ? 'Copied' : 'Copy Markdown' }}
            </button>
            <a :href="items[0].url" target="_blank" rel="noopener noreferrer"><Icon name="external" /> Open</a>
          </div>
        </div>
      </div>
    </template>
    <template v-else>
      <ul class="list">
        <li v-for="(item, k) in items" :key="item.path">
          <img :src="previews[k]" alt="" />
          <span class="who">
            <span class="file">{{ baseName(item.path) }}</span>
            <span class="where mono">/{{ parentOf(item.path) }}</span>
          </span>
          <span class="buttons">
            <button v-for="[id, label, value] in fields(item)" :key="id" type="button" :title="value" :aria-label="`Copy ${label.toLowerCase()}: ${value}`" :class="{ done: copied === k + id }" @click="copy(k + id, value)">
              <Icon :name="copied === k + id ? 'check' : 'copy'" /> {{ copied === k + id ? 'Copied' : label === 'Public link' ? 'Link' : label }}
            </button>
            <button type="button" :aria-label="`Copy Markdown for ${baseName(item.path)}`" :class="{ done: copied === k + 'md' }" @click="copy(k + 'md', markdown(item))">
              <Icon :name="copied === k + 'md' ? 'check' : 'copy'" /> {{ copied === k + 'md' ? 'Copied' : 'Markdown' }}
            </button>
            <a :href="item.url" target="_blank" rel="noopener noreferrer" title="Open"><Icon name="external" /><span class="sr">Open {{ baseName(item.path) }}</span></a>
          </span>
        </li>
      </ul>
    </template>
    <div class="actions">
      <button v-if="!single" type="button" class="left" @click="copy('all', all())">
        <Icon :name="copied === 'all' ? 'check' : 'copy'" /> {{ copied === 'all' ? 'Copied' : 'Copy all links' }}
      </button>
      <button type="button" @click="emit('another')">Upload another</button>
      <button type="button" class="primary" @click="emit('done')">Done</button>
    </div>
  </div>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.uploaded { display: flex; flex-direction: column; gap: 12px; }
.one { display: grid; grid-template-columns: 220px 1fr; gap: 16px; align-items: start; }
.frame { display: flex; align-items: center; justify-content: center; height: 180px; border: 1px solid var(--line); background: repeating-conic-gradient(var(--hover) 0 25%, transparent 0 50%) 0 0 / 16px 16px; }
.frame img { max-width: 100%; max-height: 100%; object-fit: contain; }
.fields { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.row input { font-size: 12px; font-weight: 400; background: var(--bg); }
button, .more a, .buttons a { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--edge); color: var(--ink); font-size: 13px; text-decoration: none; white-space: nowrap; }
button:hover, .more a:hover, .buttons a:hover { background: var(--hover); }
button.done { border-color: var(--blue); color: var(--blue); }
[data-theme='dark'] button.done { border-color: var(--link); color: var(--link); }
.more { display: flex; flex-wrap: wrap; gap: 6px; }
.list { display: flex; flex-direction: column; margin: 0; padding: 0; max-height: min(420px, 60vh); overflow: auto; list-style: none; border-top: 1px solid var(--line); }
.list li { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.list img { flex: none; width: 40px; height: 40px; object-fit: cover; border: 1px solid var(--line); }
.who { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.file, .where { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file { font-weight: 600; }
.where { color: var(--muted-2); font-size: 12px; }
.buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
.buttons button, .buttons a { padding: 3px 8px; font-size: 12px; }
.actions { margin-top: 0; }
.actions .left { margin-right: auto; }
.actions button { display: inline-flex; gap: 6px; padding: 6px 16px; font-size: 14px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (max-width: 640px) {
  .one { grid-template-columns: 1fr; }
  .list li { flex-wrap: wrap; }
}
</style>
