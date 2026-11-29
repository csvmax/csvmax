/**
 * Markdown, parsed with Comark as csvmax's reader parses it (GFM tables, task lists and strikethrough, alerts,
 * footnotes, math, Mermaid diagrams, code), made inert. Shared by the file manager's preview (ui/src/comark.js,
 * which draws the tree with Vue) and the Worker's public pages (src/pages.ts, which writes it as HTML), so both
 * allow exactly the same things.
 *
 * Of raw HTML only <code>…</code>, <img> (src, alt, width, height) and <details><summary>…</summary>…</details>
 * count (htmltags.ts); everything else is text. Links go to http, https and mailto addresses; images load from
 * http, https and data: image addresses. A relative link or image (img/chart.png, ../notes.md, /top.md) keeps
 * its address as `ref`, for the renderer to resolve against the document's folder (resolveRef) or drop: the file
 * manager loads relative images from the space, and public pages link only what is public. Comark's default
 * plugins are left out: its HTML one would make tags of any raw HTML, and its components syntax (:name, [text])
 * would take ordinary text apart.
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
import { matchCode, matchDetails, matchImage, safeImage, size } from './htmltags.js'

const SAFE = new Set(['http:', 'https:', 'mailto:'])
/** An absolute http(s) or mailto address, normalized; null for anything else. */
export function safeUrl(href) {
  try {
    const url = new URL(href)
    return SAFE.has(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

/**
 * A relative address (no scheme, not protocol-relative): `img/a.png`, `../b.md#top`, `/c.md`. Returns it, else
 * null. Its query is dropped; its fragment is kept for links.
 */
export function relativeRef(href) {
  href = href.trim()
  if (!href || href.startsWith('#') || href.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(href) || /[\\\0]/.test(href)) return null
  return href.replace(/\?[^#]*/, '')
}

/**
 * A relative address resolved against `base` (the document's folder: '' or ending in '/'): { path, hash }, the
 * file's path from the space root (or a folder, ending in '/') and the fragment; null when it climbs out of the
 * space or isn't a usable path. A leading '/' means the space root.
 */
export function resolveRef(base, ref) {
  const hashAt = ref.indexOf('#')
  const hash = hashAt < 0 ? '' : ref.slice(hashAt)
  let raw = hashAt < 0 ? ref : ref.slice(0, hashAt)
  try {
    raw = decodeURIComponent(raw)
  } catch {
    return null
  }
  if (!raw || raw.includes('\0')) return null
  const parts = (raw.startsWith('/') ? raw.slice(1) : base + raw).split('/')
  const out = []
  parts.forEach((part, i) => {
    if (part === '..') {
      if (!out.length)
        out.push('\0') // climbed out: refused below
      else out.pop()
    } else if (part !== '.' && (part || i === parts.length - 1)) out.push(part)
  })
  const path = out.join('/')
  if (!path || path.includes('\0') || path === '/') return null
  return { path, hash }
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

// The HTML a document may hold (htmltags.ts), as the tokens Comark makes of Markdown: <code> as inline code,
// <img> as an image, <details> and its <summary> as slots named after them (Comark draws a slot as its tag),
// with the Markdown inside them parsed. Anything not matched stays text, as markdown-it's own HTML is off.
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
        if (!code && !img) return false
        if (!silent && code) state.push('code_inline', 'code', 0).content = code.text
        if (!silent && img) {
          const token = state.push('image', 'img', 0)
          token.attrs = [['src', img.src], ...['width', 'height'].filter((k) => img[k]).map((k) => [k, img[k]])]
          token.content = img.alt
          token.children = []
        }
        state.pos += (code || img || { end: 0 }).end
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
        { alt: ['paragraph', 'reference', 'blockquote'] },
      )
    },
  ],
}))

// Tags a renderer draws, and the attributes each keeps (any tag: class, checked below). Anything else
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
const CLASS =
  /^(footnote-ref|footnotes|footnotes-list|footnote-backref|contains-task-list|task-list-item|task-list-item-checkbox|math (inline|block)|language-[\w+#-]+)$/
const ALIGN = /^text-align:\s*(left|right|center);?$/
const ALERTS = { note: 'Note', tip: 'Tip', important: 'Important', warning: 'Warning', caution: 'Caution' }

/**
 * The parsed tree made inert: known tags with known attributes only, links checked, images checked. An image
 * is ['img', { src | ref, alt, title?, width?, height? }]; a link ['a', { href, target, rel } | { ref }, …].
 */
function inertNode(node) {
  if (!Array.isArray(node)) return node
  let [tag, attrs = {}, ...children] = node
  if (tag === 'img') {
    const alt = typeof attrs.alt === 'string' ? attrs.alt : ''
    const raw = String(attrs.src ?? '')
    const src = safeImage(raw)
    const ref = src ? null : relativeRef(raw)
    if (!src && !ref) return alt ? ['span', { class: 'img-alt' }, alt] : ''
    const out = src ? { src, alt } : { ref: ref, alt }
    if (typeof attrs.title === 'string' && attrs.title) out.title = attrs.title
    for (const key of ['width', 'height']) {
      const value = size(String(attrs[key] ?? ''))
      if (value) out[key] = value
    }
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
    delete out.href
    if (/^#fn(ref)?-[\w-]+$/.test(href)) out.href = `#cm-${href.slice(1)}`
    else {
      const url = safeUrl(href)
      const ref = url ? null : relativeRef(href)
      // Not a link that may open (javascript:…): its text.
      if (!url && !ref) return ['span', {}, ...children]
      Object.assign(out, url ? { href: url, target: '_blank', rel: 'noopener noreferrer' } : { ref })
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

/** Markdown as an inert tree (see inertNode): { nodes, … }. */
export const parse = createMarkdownParser({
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
    // Line breaks as written, as in csvmax's Markdown cells.
    breaks(),
    inert(),
    // data: only ever passes for an image (inertNode lets no link through with it).
    security({ allowedProtocols: ['http', 'https', 'mailto', 'data'], allowDataImages: true, frontmatter: false }),
  ],
})

/** What a tree needs drawn by a library: { math, mermaid, langs } (the languages of its code blocks). */
export function needs(tree) {
  const found = { math: false, mermaid: false, langs: new Set() }
  visit(
    tree,
    (n) => Array.isArray(n),
    (n) => {
      const [tag, attrs] = n
      if (tag === 'math') found.math = true
      else if (tag === 'mermaid') found.mermaid = true
      else if (tag === 'pre' && attrs?.language) found.langs.add(String(attrs.language).toLowerCase())
    },
  )
  return found
}

/** Every element of a tree, with its relative `ref`, for a renderer to resolve. */
export function refs(tree) {
  const found = []
  visit(
    tree,
    (n) => Array.isArray(n),
    (n) => {
      const el = n
      if (typeof el[1]?.ref === 'string') found.push(el)
    },
  )
  return found
}
