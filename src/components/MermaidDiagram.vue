<script>
// Each diagram's ids (markers, gradients) get their own prefix, so two on a page don't share them.
let count = 0
</script>

<script setup>
import { ref, shallowRef, watch, onMounted } from 'vue'
import { render, PeleError, detectType, registered, load } from 'pele/lazy'

// A ```mermaid block in the rich reader (comark.js), drawn by Pele. Each diagram type is its own chunk,
// fetched the first time one is drawn. Colours come from the --pele-* variables (ComarkReader's styles),
// so switching the theme recolours the SVG without drawing it again. It is laid out for the reader's
// width; one still wider scrolls sideways. One Pele can't read shows its source, with where and why.
const props = defineProps({ content: { type: String, default: '' } })

const prefix = `pele-${++count}-`

/**
 * The SVG as a node, made inert: parsed as XML (nothing in it runs), then without scripts, foreign
 * content, images, links, event attributes or style imports (the page's own fonts are used).
 */
function inert(svg) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  if (root.nodeName !== 'svg') throw new Error('No diagram')
  root.querySelectorAll('script, foreignObject, image, use, a, iframe, object, embed').forEach((n) => n.remove())
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const { name } of [...el.attributes]) if (/^on|href$/i.test(name)) el.removeAttribute(name)
  }
  root.querySelectorAll('style').forEach((s) => (s.textContent = s.textContent.replace(/@import[^;]*;?/g, '')))
  return document.importNode(root, true)
}

/** Where and why, as Pele says it: "Line 3, column 5: …", then the lines it quotes. */
function describe(e) {
  const [first = '', ...rest] = (e instanceof Error ? e.message : String(e)).split('\n')
  const head = first.replace(/ on line \d+/, '').replace(/:$/, '')
  const snippet = e instanceof PeleError ? e.snippet : ''
  const detail = (snippet && !rest.join('\n').includes(snippet) ? [snippet, ...rest] : rest).join('\n').trimEnd()
  return { text: e?.line > 0 ? `Line ${e.line}, column ${e.column ?? 0}: ${head}` : head, detail }
}

const box = ref(null)
const node = shallowRef(null)
const error = shallowRef(null)

let latest = 0
async function draw() {
  const n = ++latest
  const text = props.content
  const type = detectType(text)
  if (type && !registered(type)) {
    const ok = await load(type).catch(() => false)
    if (n !== latest) return
    if (!ok) {
      node.value = null
      error.value = { text: `Could not load the ${type} renderer. Check your connection.`, detail: '' }
      return
    }
  }
  const style = getComputedStyle(box.value)
  const width = box.value.parentElement?.clientWidth
  try {
    const { svg } = render(text, {
      fontFamily: style.getPropertyValue('--pele-font').trim() || style.fontFamily,
      fontFamilyMono: style.getPropertyValue('--pele-font-mono').trim() || undefined,
      idPrefix: prefix,
      maxWidth: width || undefined,
      // Nothing in a diagram leads anywhere or loads anything.
      links: false,
      images: false,
    })
    node.value = inert(svg)
    error.value = null
  } catch (e) {
    node.value = null
    error.value = describe(e)
  }
}

onMounted(draw)
watch(() => props.content, draw)

const vNode = {
  mounted: (el, { value }) => el.replaceChildren(value),
  updated: (el, { value, oldValue }) => value !== oldValue && el.replaceChildren(value),
}
</script>

<template>
  <div ref="box" class="mermaid-box">
    <div v-if="node" v-node="node" class="mermaid" role="img" aria-label="Diagram" />
    <div v-else-if="error" class="mermaid-error">
      <p>Diagram not drawn. {{ error.text }}</p>
      <pre v-if="error.detail" class="mermaid-detail"><code>{{ error.detail }}</code></pre>
      <pre><code>{{ content }}</code></pre>
    </div>
  </div>
</template>
