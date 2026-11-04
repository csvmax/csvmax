/**
 * The rich reader's Markdown, parsed with Comark (GFM tables, task lists and strikethrough, alerts,
 * footnotes, maths, Mermaid diagrams, highlighted code), for ComarkReader: the card popup (main content
 * and the Markdown fields beside it) and the grid's hover preview. Loaded with the first of those;
 * table cells and gallery cards keep markdown.js.
 *
 * Raw HTML is text, and links only go to http, https and mailto addresses, in a new tab. Images load
 * (lazily, sending no referrer) from http, https and data: image addresses, with only their src, alt and
 * title; one that fails to load shows its alt text. Comark's default plugins are left out: its HTML one
 * would make tags of raw HTML, and its components syntax (:name, [text]) would take ordinary text apart.
 * What is used: the parse, then the inert pass here, then Comark's security plugin, drawn by toVNodes
 * (as @comark/vue's renderer would, without the Suspense it needs). Shiki, KaTeX and Pele are fetched
 * only for a document that has code with a language, maths or a diagram, and Shiki only with the
 * grammars it uses.
 */
import { createMarkdownParser, defineComarkPlugin } from 'comark'
import { visit } from 'comark/utils'
import alert from 'comark/plugins/alert'
import taskList from 'comark/plugins/task-list'
import footnotes from 'comark/plugins/footnotes'
import breaks from 'comark/plugins/breaks'
import security from 'comark/plugins/security'
import math from 'comark/plugins/math'
import mermaid from 'comark/plugins/mermaid'
import { defineComponent, h, ref, watch } from 'vue'

const SAFE = new Set(['http:', 'https:', 'mailto:'])
/** An absolute http(s) or mailto address, normalized; null for anything else (as markdown.js). */
function safeUrl(href) {
  try {
    const url = new URL(href)
    return SAFE.has(url.protocol) ? url.href : null
  } catch {
    return null
  }
}
/** An image's address if it may load: absolute http(s), or a data: image; null for anything else. */
function safeImage(src) {
  if (/^data:image\/[\w.+-]+[;,]/i.test(src)) return src
  try {
    const url = new URL(src)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

// `[!NOTE]` at the start of a quote and `[^1]` footnote references as the spans Comark's alert and footnotes
// plugins look for (its components syntax makes them, but takes much else with it).
const MARKER = /^\[(![A-Za-z]+|\^[^\s\]]+)\]/
const markers = defineComarkPlugin(() => ({
  name: 'markers',
  markdownItPlugins: [
    (md) =>
      md.inline.ruler.before('link', 'comark_marker', (state, silent) => {
        if (state.src.charCodeAt(state.pos) !== 0x5b) return false
        const m = MARKER.exec(state.src.slice(state.pos, state.posMax))
        // [^1]: is a definition, which the footnotes plugin takes out first.
        if (!m || state.src.charCodeAt(state.pos + m[0].length) === 0x3a) return false
        if (!silent) {
          state.push('mdc_inline_span_open', 'span', 1)
          state.push('text', '', 0).content = m[1]
          state.push('mdc_inline_span_close', 'span', -1)
        }
        state.pos += m[0].length
        return true
      }),
  ],
}))

// Tags the reader draws, and the attributes each keeps (any tag: class, checked below). Anything else
// becomes a plain span.
const ATTRS = {
  a: ['href'],
  ol: ['start'],
  th: ['style'],
  td: ['style'],
  input: ['type'],
  pre: ['language'],
  math: ['content'],
  mermaid: ['content'],
}
const TAGS = new Set([
  ...Object.keys(ATTRS),
  ...'p br h1 h2 h3 h4 h5 h6 strong em del s code blockquote ul li table thead tbody tr hr span sup sub section'.split(' '),
])
const CLASS = /^(footnote-ref|footnotes|footnotes-list|footnote-backref|contains-task-list|task-list-item|task-list-item-checkbox|math (inline|block)|language-[\w+#-]+)$/
const ALIGN = /^text-align:\s*(left|right|center);?$/
const ALERTS = { note: 'Note', tip: 'Tip', important: 'Important', warning: 'Warning', caution: 'Caution' }

/** The parsed tree made inert: known tags with known attributes only, links checked, images as text. */
function inertNode(node) {
  if (!Array.isArray(node)) return node
  let [tag, attrs = {}, ...children] = node
  if (tag === 'img') {
    // Drawn by ImageBox. One that may not load is its alt text.
    const alt = typeof attrs.alt === 'string' ? attrs.alt : ''
    const src = safeImage(String(attrs.src ?? ''))
    if (!src) return alt ? ['span', { class: 'img-alt' }, alt] : ''
    return ['img', { src, alt, ...(typeof attrs.title === 'string' && attrs.title ? { title: attrs.title } : {}) }]
  }
  children = children.map(inertNode)
  if (!TAGS.has(tag)) return ['span', {}, ...children]
  const out = {}
  for (const key of ATTRS[tag] ?? []) if (key in attrs) out[key] = attrs[key]
  if (typeof attrs.class === 'string' && CLASS.test(attrs.class)) out.class = attrs.class
  if ('style' in out && !ALIGN.test(out.style)) delete out.style
  // Footnotes link within the document: their ids get a prefix so they can't clash with the page's.
  if (/^fn(ref)?-[\w-]+$/.test(attrs.id ?? '')) out.id = `cm-${attrs.id}`
  if (tag === 'a') {
    const href = String(attrs.href ?? '')
    if (/^#fn(ref)?-[\w-]+$/.test(href)) out.href = `#cm-${href.slice(1)}`
    else {
      const url = safeUrl(href)
      // Not a link the reader opens (relative, javascript:…): its text.
      if (!url) return ['span', {}, ...children]
      Object.assign(out, { href: url, target: '_blank', rel: 'noopener noreferrer' })
    }
  }
  // A task's box: ticked or not, never changed here (the source is edited).
  if (tag === 'input') Object.assign(out, { type: 'checkbox', disabled: true, checked: attrs[':checked'] === 'true' })
  if (tag === 'blockquote' && ALERTS[attrs.as]) {
    out.class = `alert alert-${attrs.as}`
    children.unshift(['p', { class: 'alert-title' }, ALERTS[attrs.as]])
  }
  return [tag, out, ...children]
}
const inert = defineComarkPlugin(() => ({
  name: 'inert',
  post(state) {
    state.tree.nodes = state.tree.nodes.map(inertNode)
  },
}))

const parser = createMarkdownParser({
  registerDefaultPlugins: false,
  // Comark's auto-close is for streamed text: a document's unclosed ** stays as written.
  autoClose: false,
  headingIds: false,
  plugins: [
    markers(),
    math(),
    mermaid(),
    alert(),
    taskList(),
    footnotes(),
    // Line breaks as written, as in every other Markdown cell.
    breaks(),
    inert(),
    // data: only ever passes for an image (inertNode lets no link through with it).
    security({ allowedProtocols: ['http', 'https', 'mailto', 'data'], allowDataImages: true, frontmatter: false }),
  ],
})

/** What a tree needs: { math, mermaid, langs } (the languages of its code blocks). */
function needs(tree) {
  const found = { math: false, mermaid: false, langs: new Set() }
  visit(tree, (n) => Array.isArray(n), (n) => {
    if (n[0] === 'math') found.math = true
    else if (n[0] === 'mermaid') found.mermaid = true
    else if (n[0] === 'pre' && n[1]?.language) found.langs.add(String(n[1].language).toLowerCase())
  })
  return found
}

// Code: Shiki with GitHub's light and dark colours (CSS switches with the theme), with only the grammars
// used. Not Comark's Shiki plugin: that one always loads its own Markdown grammar, which brings HTML, CSS,
// JavaScript and YAML with it.
let highlighter
async function highlight(tree, langs) {
  const [{ createHighlighterCore }, { createJavaScriptRegexEngine }, { bundledLanguages }, light, dark] = await Promise.all([
    import('shiki/core'),
    import('shiki/engine/javascript'),
    import('shiki/langs'),
    import('shiki/dist/themes/github-light.mjs'),
    import('shiki/dist/themes/github-dark.mjs'),
  ])
  highlighter ??= await createHighlighterCore({ themes: [light.default, dark.default], langs: [], engine: createJavaScriptRegexEngine({ forgiving: true }) })
  const known = [...langs].filter((l) => l in bundledLanguages)
  await Promise.all(known.map((l) => bundledLanguages[l]().then((m) => highlighter.loadLanguage(...m.default))))
  visit(tree, (n) => Array.isArray(n) && n[0] === 'pre', (pre) => {
    const lang = String(pre[1]?.language ?? '').toLowerCase()
    const code = pre[2]
    if (!known.includes(lang) || !Array.isArray(code) || typeof code[2] !== 'string') return
    const { tokens } = highlighter.codeToTokens(code[2], { lang, themes: { light: 'github-light', dark: 'github-dark' } })
    const lines = tokens.flatMap((line, i) => [
      ...(i ? ['\n'] : []),
      ['span', { class: 'line' }, ...line.map((t) => ['span', { style: Object.entries(t.htmlStyle ?? {}).map(([k, v]) => `${k}:${v}`).join(';') }, t.content])],
    ])
    pre[1] = { ...pre[1], class: 'shiki' }
    pre[2] = ['code', code[1], ...lines]
  })
  return tree
}

/** An image, as wide as the reader at most; one that fails to load shows its alt text instead. */
const ImageBox = defineComponent({
  props: { src: { type: String, required: true }, alt: { type: String, default: '' }, title: { type: String, default: '' } },
  setup(props) {
    const broken = ref(false)
    watch(() => props.src, () => (broken.value = false))
    return () =>
      broken.value
        ? h('span', { class: 'img-alt', title: props.title || 'Image not loaded' }, props.alt || 'Image')
        : h('img', {
            src: props.src,
            alt: props.alt,
            title: props.title || undefined,
            loading: 'lazy',
            referrerpolicy: 'no-referrer',
            onError: () => (broken.value = true),
          })
  },
})

// Maths and diagrams draw in components of their own, with their library fetched once one is needed.
let MathBox
let MermaidBox
async function mathBox() {
  if (MathBox) return MathBox
  const { renderMath } = await import('./comark-math.js')
  MathBox = defineComponent({
    props: { content: { type: String, default: '' }, class: { type: String, default: '' } },
    setup(props) {
      // KaTeX writes the markup from the formula, escaping its text; \href and the like stay off (trust: false).
      return () => {
        const display = !props.class.includes('inline')
        return h(display ? 'div' : 'span', { class: ['math', display ? 'block' : 'inline'], innerHTML: renderMath(props.content, display) })
      }
    },
  })
  return MathBox
}
async function mermaidBox() {
  if (MermaidBox) return MermaidBox
  const { default: Diagram } = await import('./components/MermaidDiagram.vue')
  MermaidBox = Diagram
  return MermaidBox
}

/** A main-content document's nodes as Vue's: every tag and attribute is one the inert pass let through. */
export function toVNodes(nodes, components) {
  const node = (n) => {
    if (typeof n === 'string') return n
    const [tag, attrs = {}, ...children] = n
    if (components[tag]) return h(components[tag], attrs)
    return h(tag, attrs, children.map(node))
  }
  return nodes.map(node)
}

/** A main-content document: { tree, components }, for toVNodes. */
export async function parse(source) {
  let tree = await parser(source)
  const need = needs(tree)
  const components = { img: ImageBox }
  const [highlighted] = await Promise.all([
    need.langs.size ? highlight(tree, need.langs) : tree,
    need.math && mathBox().then((c) => (components.math = c)),
    need.mermaid && mermaidBox().then((c) => (components.mermaid = c)),
  ])
  return { tree: highlighted, components }
}
