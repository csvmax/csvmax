<script setup>
import { shallowRef, watch } from 'vue'
import { parse, toVNodes } from '../comark.js'

// The card popup's reader for its main-content column (CardPopup loads it with the first one): the
// Markdown parsed and drawn by comark.js. A new text shows once parsed; until then the last one stays.
const props = defineProps({ source: { type: String, required: true } })

const doc = shallowRef(null)
let latest = 0
watch(
  () => props.source,
  async (source) => {
    const n = ++latest
    const parsed = await parse(source)
    if (n === latest) doc.value = parsed
  },
  { immediate: true }
)

const root = shallowRef(null)
// Footnote links go to their note (and back) inside the reader, not through the page's address.
function onClick(e) {
  const a = e.target.closest?.('a[href^="#"]')
  if (!a) return
  e.preventDefault()
  root.value?.querySelector(`[id="${CSS.escape(a.getAttribute('href').slice(1))}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
</script>

<template>
  <div ref="root" class="comark-reader" @click="onClick">
    <div v-if="doc" class="comark-content"><component :is="() => toVNodes(doc.tree.nodes, doc.components)" /></div>
  </div>
</template>

<style>
/* Not scoped: the document's elements come from comark.js. Sizes in em follow the popup's text size. */
.comark-reader { overflow-wrap: break-word; }
.comark-reader :is(h1, h2, h3, h4, h5, h6) { margin: 1.2em 0 0.5em; font-weight: 700; line-height: 1.3; }
.comark-reader > .comark-content > :first-child { margin-top: 0; }
.comark-reader h1 { font-size: 1.6em; }
.comark-reader h2 { font-size: 1.3em; }
.comark-reader h3 { font-size: 1.1em; }
.comark-reader :is(h4, h5, h6) { font-size: 1em; }
.comark-reader :where(p, ul, ol, blockquote, pre, table, .mermaid, .mermaid-error, .math.block) { margin: 0 0 0.8em; }
.comark-reader :is(ul, ol) { padding-left: 1.5em; }
.comark-reader li + li { margin-top: 0.2em; }
.comark-reader li > :is(ul, ol) { margin: 0.2em 0 0; }
.comark-reader .contains-task-list { padding-left: 0.2em; list-style: none; }
.comark-reader .task-list-item-checkbox { margin: 0 0.4em 0 0; vertical-align: -0.1em; }
.comark-reader a { color: var(--link); text-decoration: underline; }
.comark-reader hr { margin: 1.2em 0; border: none; border-top: 1px solid var(--line); }
.comark-reader blockquote { padding: 0.1em 0 0.1em 0.9em; border-left: 3px solid var(--line); color: var(--muted-2); }
.comark-reader blockquote > :last-child { margin-bottom: 0; }
.comark-reader .img-alt { padding: 0 0.3em; border: 1px dashed var(--line); color: var(--muted-2); font-style: italic; }
.comark-reader code {
  padding: 0.1em 0.3em;
  background: var(--hover);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.86em;
}
.comark-reader pre {
  overflow-x: auto;
  padding: 0.8em 1em;
  border: 1px solid var(--line-soft);
  background: var(--bg) !important;
  line-height: 1.5;
}
.comark-reader pre code { padding: 0; background: none; font-size: 0.84em; }
/* Shiki writes both themes' colours on each token: the dark ones show in the dark theme. */
[data-theme='dark'] .comark-reader .shiki span { color: var(--shiki-dark) !important; }
/* Wide tables, diagrams and formulas scroll sideways inside the reader. */
.comark-reader table { display: block; width: max-content; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
.comark-reader :is(th, td) { padding: 0.35em 0.75em; border: 1px solid var(--line); vertical-align: top; }
.comark-reader th { background: var(--bg); font-weight: 600; text-align: left; }
.comark-reader .mermaid { overflow-x: auto; padding: 0.5em 0; text-align: center; }
.comark-reader .mermaid svg { max-width: none; height: auto; }
.comark-reader .mermaid-error p { color: var(--red); font-size: 0.9em; }
.comark-reader div.math { overflow-x: auto; overflow-y: hidden; padding: 0.2em 0; }
.comark-reader .alert { padding: 0.6em 0.9em; border-left: 4px solid var(--alert); background: color-mix(in srgb, var(--alert) 8%, transparent); color: var(--ink); }
.comark-reader .alert-title { margin-bottom: 0.3em; color: var(--alert); font-weight: 700; }
.comark-reader .alert-note { --alert: #1f6feb; }
.comark-reader .alert-tip { --alert: #1a7f37; }
.comark-reader .alert-important { --alert: #8250df; }
.comark-reader .alert-warning { --alert: #9a6700; }
.comark-reader .alert-caution { --alert: #cf222e; }
[data-theme='dark'] .comark-reader .alert-note { --alert: #4493f8; }
[data-theme='dark'] .comark-reader .alert-tip { --alert: #3fb950; }
[data-theme='dark'] .comark-reader .alert-important { --alert: #ab7df8; }
[data-theme='dark'] .comark-reader .alert-warning { --alert: #d29922; }
[data-theme='dark'] .comark-reader .alert-caution { --alert: #f85149; }
.comark-reader .footnote-ref { font-size: 0.75em; line-height: 0; }
.comark-reader .footnote-ref a { text-decoration: none; }
.comark-reader .footnotes { margin-top: 1.5em; color: var(--muted-2); font-size: 0.9em; }
.comark-reader .footnotes h2 { font-size: 1em; }
.comark-reader .footnote-backref { text-decoration: none; }
</style>
