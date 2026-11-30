<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { thumbUrl, imageUrl } from '../server.js'
import { Icon } from '../icons.js'

// A small picture of an image in Server files' list (Highland's Thumb), fetched once its row scrolls near: its stored
// thumbnail (server.js thumbUrl, which makes a missing one where the server keeps them with a read-write key), else the image.
const props = defineProps({ path: String, uploaded: String })

const el = ref(null)
const src = ref('')
let observer
async function load() {
  src.value = (await thumbUrl(props.path)) ?? (await imageUrl(props.path).catch(() => ''))
}
onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      observer.disconnect()
      load()
    },
    { rootMargin: '200px' }
  )
  observer.observe(el.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => [props.path, props.uploaded], load)
</script>

<template>
  <span ref="el" class="thumb">
    <img v-if="src" :src="src" alt="" />
    <Icon v-else name="file-image" />
  </span>
</template>

<style scoped>
.thumb { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 34px; height: 34px; overflow: hidden; color: var(--muted-2); font-size: 16px; }
.thumb img { width: 100%; height: 100%; object-fit: cover; border: 1px solid var(--line); background: repeating-conic-gradient(var(--hover) 0 25%, transparent 0 50%) 0 0 / 10px 10px; }
</style>
