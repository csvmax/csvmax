<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { imageUrl, thumbUrl, firstValue, baseName } from '../server.js'
import { safeImage } from '../htmltags.js'
import { linkOf } from '../links.js'

// A card's main image (Customize cards): a URL column's address, loaded as Markdown images are (http, https or
// data:, lazily, sending no referrer), or a Server path column's image, downloaded with the token once and kept
// while the file is open (server.js imageUrl). Empty or broken, a gray box; broken, it shows the file's name. In
// the card popup (mode 'side') it scales to its sidebar, a click opening it full size ('open' with its address);
// on cards (mode 'cover', with lazy) it fills a band on top and only loads once on screen; as an image-only card
// (mode 'fit', with lazy) it fills the card, which GalleryView shapes to the image's proportions ('ratio' says them
// once it loads). A Server path cell with several files shows the first; a public URL loads without the token.
// With small (S and M cards), a Server path image loads its thumbnail when it has one (server.js thumbUrl), and the
// image itself when it has none or the thumbnail can't be read.
const props = defineProps({
  // The column's kind: 'url' or 'serverpath'.
  kind: { type: String, required: true },
  value: { type: String, default: '' },
  mode: { type: String, default: 'side' },
  lazy: Boolean,
  // S and M cards: a thumbnail, where the server has one.
  small: Boolean,
})
const emit = defineEmits(['open', 'ratio'])

const root = ref(null)
const src = ref('')
const broken = ref(false)
// Why a Server path image can't show, for the popup.
const reason = ref('')
const seen = ref(!props.lazy)

const urlOf = (text) => {
  const t = text.trim()
  const link = linkOf(t)
  return safeImage(t) ?? (link && !link.startsWith('mailto:') ? safeImage(link) : null)
}
const name = () => (props.kind === 'url' ? props.value.trim().split(/[?#]/)[0].split('/').filter(Boolean).at(-1) ?? props.value : baseName(firstValue(props.value)))

let run = 0
// src is a thumbnail: one that can't be read gives way to the image.
let thumb = false
async function load(full = false) {
  const n = ++run
  src.value = ''
  thumb = false
  broken.value = false
  reason.value = ''
  if (!props.value.trim() || !seen.value) return
  if (props.kind === 'url') {
    src.value = urlOf(props.value) ?? ''
    broken.value = !src.value
    if (broken.value) reason.value = 'Not an http, https or data: image address'
    return
  }
  try {
    const first = firstValue(props.value)
    const small = props.small && !full ? await thumbUrl(first) : null
    const url = small ?? (await imageUrl(first))
    if (n !== run) return
    src.value = url
    thumb = !!small
  } catch (e) {
    if (n !== run) return
    broken.value = true
    reason.value = e.status === 404 ? 'Missing: this file isn’t on the server' : `Can’t show it: ${e.message}`
  }
}
watch(() => [props.value, props.kind, props.small, seen.value], () => load(), { immediate: true })

let observer = null
onMounted(() => {
  if (!props.lazy) return
  observer = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      seen.value = true
      observer.disconnect()
    }
  })
  observer.observe(root.value)
})
onUnmounted(() => observer?.disconnect())

function onLoad(e) {
  const { naturalWidth: w, naturalHeight: h } = e.target
  if (w > 0 && h > 0) emit('ratio', w / h)
}
function onError() {
  if (thumb) return load(true)
  broken.value = true
  reason.value ||= 'The image can’t be read'
}
</script>

<template>
  <div ref="root" class="main-image" :class="[mode, { empty: !src || broken }]">
    <!-- A new element for a new image: the last one doesn't stay on show while it loads. -->
    <img
      v-if="src && !broken"
      :key="src"
      :src="src"
      :draggable="mode === 'side' ? undefined : 'false'"
      :alt="name()"
      loading="lazy"
      referrerpolicy="no-referrer"
      :title="mode === 'side' ? 'Open full size' : undefined"
      @load="onLoad"
      @error="onError"
      @click="mode === 'side' && emit('open', src)"
    />
    <div v-else class="placeholder" :title="reason || undefined">
      <template v-if="broken">
        <span class="name">{{ name() }}</span>
        <span v-if="mode === 'side'" class="why">{{ reason }}</span>
      </template>
    </div>
  </div>
</template>

<style scoped>
.main-image { min-width: 0; }
.main-image.side img {
  display: block;
  width: 100%;
  height: auto;
  max-height: min(400px, 45vh);
  object-fit: contain;
  cursor: zoom-in;
}
.placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 8px;
  background: color-mix(in srgb, var(--muted) 22%, var(--bg));
  color: var(--muted-2);
  text-align: center;
  overflow: hidden;
}
.side .placeholder { height: 160px; }
.name { max-width: 100%; overflow: hidden; font-size: 13px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.why { font-size: 12px; }
/* On a card: a band the card's width, as tall as GalleryView's COVER (its .card-cover sets the height), the
   image cropped to fill it. */
.cover img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cover .placeholder { height: 100%; }
.cover .name { font-size: calc(12px * var(--s, 1)); }
/* An image-only card: the card has the image's proportions, so it shows whole (cover only hides rounding). */
.fit { width: 100%; height: 100%; }
.fit img { display: block; width: 100%; height: 100%; object-fit: cover; }
.fit .placeholder { height: 100%; }
.fit .name { font-size: calc(12px * var(--s, 1)); white-space: normal; overflow-wrap: anywhere; }
</style>
