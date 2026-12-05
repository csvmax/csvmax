/**
 * The rich reader's Markdown, parsed with Comark (GFM tables, task lists and strikethrough, alerts,
 * footnotes, math, Mermaid diagrams, highlighted code), for ComarkReader: the card popup (main content
 * and the Markdown fields beside it) and the grid's hover preview. Loaded with the first of those;
 * table cells and gallery cards keep markdown.js.
 *
 * Of raw HTML only <code>…</code>, <img> (src, alt, width, height), <sup>…</sup>, <sub>…</sub> and
 * <details><summary>…</summary>…</details> count (htmltags.js, read by the allowedHtml rules here); everything
 * else is text. Links only go
 * to http, https and mailto addresses, in a new tab. Images load (lazily, sending no referrer) from http,
 * https and data: image addresses, with only their src, alt and title (Markdown) or width and height (HTML);
 * one that fails to load shows its alt text. Comark's default plugins are left out: its HTML one would make
 * tags of any raw HTML, and its components syntax (:name, [text]) would take ordinary text apart.
 * What is used: the parse, then the inert pass here, then Comark's security plugin, drawn by toVNodes
 * (as @comark/vue's renderer would, without the Suspense it needs). Shiki, KaTeX and Pele are fetched
 * only for a document that has code with a language, math or a diagram, and Shiki only with the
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
import { MAX_SUP_DEPTH, matchCode, matchDetails, matchImage, matchSupSub, safeImage, size } from './htmltags.js'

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

// The HTML a document may hold (htmltags.js), as the tokens Comark makes of Markdown: <code> as inline code,
// <img> as an image, <sup> and <sub> as markdown-it's sup and sub tokens, <details> and its <summary> as slots
// named after them (Comark draws a slot as its tag), with the Markdown inside them parsed. Anything not matched stays text, as markdown-it's own HTML is off.
const MAX_DETAILS_DEPTH = 16
const allowedHtml = defineComarkPlugin(() => ({
  name: 'allowedHtml',
  markdownItPlugins: [
    (md) => {
      md.inline.ruler.before('autolink', 'allowed_html', (state, silent) => {
        if (state.src.charCodeAt(state.pos) !== 0x3c) return false
        const rest = state.src.slice(state.pos, state.posMax)
        const code = matchCode(rest)
        const img = !code && matchImage(rest)
        const sup = !code && !img && (state.env.supDepth ?? 0) < MAX_SUP_DEPTH && matchSupSub(rest)
        if (sup) {
          // Its Markdown parsed in place, as markdown-it parses a link's text.
          const start = state.pos
          if (!silent) {
            const max = state.posMax
            const depth = state.env.supDepth ?? 0
            state.push(`${sup.tag}_open`, sup.tag, 1)
            state.pos = start + sup.start
            state.posMax = state.pos + sup.body.length
            state.env.supDepth = depth + 1
            state.md.inline.tokenize(state)
            state.env.supDepth = depth
            state.push(`${sup.tag}_close`, sup.tag, -1)
            state.posMax = max
          }
          state.pos = start + sup.end
          return true
        }
        if (!code && !img) return false
        if (!silent && code) state.push('code_inline', 'code', 0).content = code.text
        if (!silent && img) {
          const token = state.push('image', 'img', 0)
          token.attrs = [['src', img.src], ...['width', 'height'].filter((k) => img[k]).map((k) => [k, img[k]])]
          token.content = img.alt
          token.children = []
        }
        state.pos += (code || img).end
        return true
      })
      md.block.ruler.before(
        'html_block',
        'allowed_details',
        (state, startLine, endLine, silent) => {
          if (state.sCount[startLine] - state.blkIndent >= 4) return false
          const pos = state.bMarks[startLine] + state.tShift[startLine]
          if (!/^<details[\s>]/i.test(state.src.slice(pos, pos + 9))) return false
          const depth = state.env.detailsDepth ?? 0
          if (depth >= MAX_DETAILS_DEPTH) return false
          const text = state.getLines(startLine, endLine, state.blkIndent, false)
          const lead = /^\s*/.exec(text)[0].length
          const m = matchDetails(text.slice(lead))
          if (!m) return false
          if (silent) return true
          const lines = text.slice(0, lead + m.end).split('\n').length
          const open = state.push('mdc_block_slot_open', 'details', 1)
          open.map = [startLine, startLine + lines]
          if (m.summary !== null) {
            state.push('mdc_block_slot_open', 'summary', 1)
            const inline = state.push('inline', '', 0)
            inline.content = m.summary
            inline.map = [startLine, startLine + 1]
            inline.children = []
            state.push('mdc_block_slot_close', 'summary', -1)
          }
          state.env.detailsDepth = depth + 1
          state.md.block.parse(m.body, state.md, state.env, state.tokens)
          state.env.detailsDepth = depth
          state.push('mdc_block_slot_close', 'details', -1)
          state.line = startLine + lines
          return true
        },
        { alt: ['paragraph', 'reference', 'blockquote'] }
      )
    },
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
  ...'p br h1 h2 h3 h4 h5 h6 strong em del s code blockquote ul li table thead tbody tr hr span sup sub section details summary'.split(' '),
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
    const out = { src, alt }
    if (typeof attrs.title === 'string' && attrs.title) out.title = attrs.title
    for (const key of ['width', 'height']) if (size(String(attrs[key] ?? ''))) out[key] = size(String(attrs[key]))
    return ['img', out]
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
  // A task's box: checked or not, never changed here (the source is edited).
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
    allowedHtml(),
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

// Code: Shiki with GitHub's light and dark colors (CSS switches with the theme), with only the grammars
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

// CSS gives every image height: auto (so one scaled down to the reader's width keeps its proportions): a
// width and height in pixels keep their box's proportions instead, and a height alone in pixels is kept.
// object-fit (ComarkReader) fits the picture inside undistorted.
const px = (v) => v && !v.endsWith('%')
function boxStyle(width, height) {
  if (px(width) && px(height)) return { aspectRatio: `${width} / ${height}` }
  if (px(height) && !width) return { height: `${height}px` }
  return undefined
}

/**
 * An image, as wide as the reader at most; one that fails to load shows its alt text instead. width and
 * height (pixels, or a percentage: see htmltags.js size) size it, never wider than the reader.
 */
const ImageBox = defineComponent({
  props: {
    src: { type: String, required: true },
    alt: { type: String, default: '' },
    title: { type: String, default: '' },
    width: { type: String, default: null },
    height: { type: String, default: null },
  },
  setup(props) {
    const broken = ref(false)
    watch(() => props.src, () => (broken.value = false))
    return () =>
      broken.value
        ? h('span', { class: 'img-alt', title: props.title || 'Image not loaded' }, props.alt || 'Image')
        : h('img', {
            src: props.src,
            alt: props.alt,
            width: props.width ?? undefined,
            height: props.height ?? undefined,
            style: boxStyle(props.width, props.height),
            title: props.title || undefined,
            loading: 'lazy',
            referrerpolicy: 'no-referrer',
            onError: () => (broken.value = true),
          })
  },
})

// Math and diagrams draw in components of their own, with their library fetched once one is needed.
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
