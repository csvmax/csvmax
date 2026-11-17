<script setup>
import { ref, onMounted } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { listFiles, isBase } from '../server.js'
import { baseInfo, nameFromKey } from '../base.js'
import { plain } from '../markdown.js'
import { DEFAULT_ICON, DEFAULT_ICON_COLOR } from '../base-icons.js'

// The demo's bases as cards, in the demo's picker (DemoWelcome with picker): each base's icon on its color, its name
// and the first paragraph of its welcome text as plain text. Loaded with the picker, not with the app.
const emit = defineEmits(['pick'])

// [{ key, name, icon, iconColor, blurb }] by name; null while loading.
const cards = ref(null)
const error = ref('')

/** The welcome text's first paragraph (or line, when it has no blank line), without its Markdown. */
const blurb = (md) => plain(String(md ?? '').trim().split(/\n\s*\n/)[0] ?? '').replace(/\s*\n\s*/g, ' ').trim()

async function load() {
  error.value = ''
  cards.value = null
  try {
    const files = (await listFiles()).filter((f) => isBase(f.key))
    const read = await Promise.all(files.map(async (f) => ({ key: f.key, info: await baseInfo(f) })))
    cards.value = read
      .map(({ key, info }) => ({
        key,
        name: info?.name ?? nameFromKey(key),
        icon: info?.icon ?? DEFAULT_ICON,
        iconColor: info?.iconColor ?? DEFAULT_ICON_COLOR,
        blurb: info ? blurb(info.welcome) : 'Can’t be read.',
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
  } catch (e) {
    error.value = `Couldn’t list the demo’s bases: ${e.message}.`
  }
}
onMounted(load)
</script>

<template>
  <section class="demo-bases" aria-labelledby="demo-bases-title">
    <h3 id="demo-bases-title">Pick a demo base to start with</h3>
    <p v-if="error" class="error" role="alert"><span class="dot" />{{ error }} <button type="button" class="link" @click="load">Try again</button></p>
    <p v-else-if="!cards" class="muted">Loading the demo’s bases…</p>
    <p v-else-if="!cards.length" class="muted">The demo has no bases right now. Browse its files instead.</p>
    <div v-else class="cards">
      <button v-for="c in cards" :key="c.key" type="button" class="card" :title="`Open the base ${c.key}`" @click="emit('pick', c.key)">
        <BaseIcon :icon="c.icon" :color="c.iconColor" class="tile" />
        <span class="text">
          <span class="name">{{ c.name }}</span>
          <span v-if="c.blurb" class="blurb">{{ c.blurb }}</span>
        </span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.demo-bases { display: flex; flex-direction: column; gap: 8px; }
h3 { margin: 4px 0 0; color: var(--muted-2); font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
p { margin: 0; font-size: 13px; }
.muted { color: var(--muted-2); }
.error { display: flex; align-items: baseline; gap: 8px; color: var(--red); }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.link { padding: 0; border: none; background: none; color: var(--link); font: inherit; text-decoration: underline; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: left;
}
.card:hover, .card:focus-visible { border-color: var(--edge); background: var(--hover); outline: none; }
.tile { font-size: 40px; }
.text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.name { font-size: 15px; font-weight: 600; }
.blurb {
  display: -webkit-box;
  overflow: hidden;
  color: var(--muted-2);
  font-size: 13px;
  line-height: 1.4;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
}
</style>
