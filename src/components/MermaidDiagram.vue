<script setup>
import { computed } from 'vue'
import { renderMermaidSVG } from 'beautiful-mermaid'
import { theme } from '../theme.js'

// A ```mermaid block in the card reader (comark.js), drawn by beautiful-mermaid in the app's colours and
// drawn again when the theme changes. Wider than the reader, it scrolls sideways. One it can't read shows
// its source and why.
const props = defineProps({ content: { type: String, default: '' } })

const COLORS = {
  light: { bg: '#ffffff', fg: '#141414', line: '#8a877f', accent: '#1f49a6', muted: '#5b5852' },
  dark: { bg: '#1e1e1e', fg: '#d8d4cb', line: '#6b6b6b', accent: '#8fb0ef', muted: '#a3a099' },
}

/**
 * The SVG as a node, made inert: parsed as XML (nothing in it runs), then without scripts, foreign
 * content, images, links, event attributes or style imports (it asks for web fonts; the page's own are used).
 */
function inert(svg) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  if (root.nodeName !== 'svg') throw new Error('No diagram')
  root.querySelectorAll('script, foreignObject, image, use, a, iframe, object, embed').forEach((n) => n.remove())
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const { name } of [...el.attributes]) if (/^on|href$/i.test(name)) el.removeAttribute(name)
  }
  root.querySelectorAll('style').forEach((s) => (s.textContent = s.textContent.replace(/@import[^;]*;/g, '')))
  return document.importNode(root, true)
}

const drawn = computed(() => {
  try {
    return { node: inert(renderMermaidSVG(props.content, { ...COLORS[theme.value], font: 'Jost', transparent: true })) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'The diagram could not be drawn' }
  }
})

const vNode = {
  mounted: (el, { value }) => el.replaceChildren(value),
  updated: (el, { value, oldValue }) => value !== oldValue && el.replaceChildren(value),
}
</script>

<template>
  <div v-if="drawn.node" v-node="drawn.node" class="mermaid" role="img" aria-label="Diagram" />
  <div v-else class="mermaid-error">
    <p>Diagram not drawn: {{ drawn.error }}</p>
    <pre><code>{{ content }}</code></pre>
  </div>
</template>
