<script setup>
import { ref } from 'vue'
import { version } from '../../package.json'
import { Icon } from '../icons.js'
import logo from '../assets/logo.svg?raw'

// The header's red square, blue circle and yellow triangle: a button that opens About CSVmax (its version, from
// package.json at build time, and where to read more or ask). Every header with the shapes uses this.
const SITE = 'https://csvmax.com'
const SECTIONS = [
  ['Features', '/features/'],
  ['Guides', '/guides/'],
  ['Use cases', '/use-cases/'],
  ['Get started', '/start/'],
  ['About', '/about/'],
]
const REPO = 'https://github.com/csvmax/csvmax'

const dialog = ref(null)
const open = () => dialog.value.showModal()
// A click on the backdrop (outside the form) closes it, as Esc does.
const onClick = (e) => e.target === dialog.value && dialog.value.close()
</script>

<template>
  <button type="button" class="marks" aria-label="About CSVmax" aria-haspopup="dialog" title="About CSVmax" @click="open">
    <span class="sq" /><span class="ci" /><span class="tri" />
  </button>
  <!-- Keys stay in the dialog: the page's shortcuts (and a window's Esc) don't see them. -->
  <dialog ref="dialog" class="cleanup-dialog about-dialog" aria-labelledby="about-title" @click="onClick" @keydown.stop>
    <form method="dialog">
      <!-- The website's logo; its wordmark takes the theme's ink, so one file serves light and dark. -->
      <h2 id="about-title" class="logo" role="img" aria-label="CSVmax" v-html="logo" />
      <p class="version">Version {{ version }}</p>
      <p class="lead">Your tables, as plain CSV files you own. A fast, Airtable-like base for your own data. Open source, with no account and no lock-in.</p>
      <a class="site" :href="`${SITE}/`" target="_blank" rel="noopener">csvmax.com <Icon name="external" /></a>
      <nav class="sections" aria-label="csvmax.com">
        <a v-for="[label, path] in SECTIONS" :key="path" :href="SITE + path" target="_blank" rel="noopener">{{ label }}</a>
      </nav>
      <div class="links">
        <a class="github" :href="REPO" target="_blank" rel="noopener"><Icon name="github" /> GitHub</a>
        <a :href="`${REPO}/issues`" target="_blank" rel="noopener">Report an issue</a>
        <a href="mailto:hello@csvmax.com">hello@csvmax.com</a>
      </div>
      <div class="actions">
        <button type="submit" class="primary" autofocus>Close</button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.marks {
  display: flex;
  gap: 6px;
  align-items: center;
  margin: 0 0 6px;
  padding: 6px 4px;
  border: none;
  background: transparent;
  cursor: pointer;
}
.marks:hover { background: var(--hover); }
.marks:focus-visible { outline: 2px solid var(--blue); outline-offset: 0; }
.sq { width: 12px; height: 12px; background: var(--red); }
.ci { width: 12px; height: 12px; background: var(--blue); border-radius: 50%; }
.tri { width: 12px; height: 12px; background: var(--yellow); clip-path: polygon(50% 0, 100% 100%, 0 100%); }

.about-dialog { width: min(420px, calc(100vw - 32px)); }
.logo { display: block; width: min(260px, 100%); margin: 0; color: var(--ink); line-height: 0; }
.logo :deep(svg) { width: 100%; height: auto; }
.version { margin: -6px 0 0; color: var(--muted-2); font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
.lead { margin: 0 0 4px; color: var(--muted-2); font-size: 13.5px; }
a { color: var(--link); text-decoration: none; }
a:hover { text-decoration: underline; }
.site { display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; font-size: 15px; font-weight: 600; }
.site .icon { font-size: 13px; }
.sections { display: flex; flex-wrap: wrap; gap: 6px; }
.sections a { padding: 4px 10px; border: 1px solid var(--line); color: var(--ink); font-size: 13px; }
.sections a:hover { background: var(--hover); text-decoration: none; }
.links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  font-size: 13px;
}
.github { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border: 1px solid var(--edge); color: var(--ink); font-weight: 600; }
.github:hover { background: var(--hover); text-decoration: none; }
.github .icon { font-size: 15px; }
</style>
