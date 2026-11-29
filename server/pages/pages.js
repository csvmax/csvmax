// Highland's public pages (src/pages.ts), as /p-md/<link id>/<name> renders a public Markdown file: its renderer as
// is, without Highland's folder pages and page.js (KaTeX, Mermaid, Shiki), so math, diagrams and code show as
// written. The page is plain serif HTML from Comark's inert tree (parse.js, htmltags.js: Highland's, the same parse
// and HTML allowlist as csvmax's reader), with no scripts; api.js serves it sandboxed. Imported only by those requests.

import { parse, refs, resolveRef } from './parse.js'

/** Most relative links and images a page resolves; past this many different targets, the rest are text. */
const MAX_REFS = 100

const escapeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (s) => escapeText(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** A path's segments percent-encoded, for a URL. */
export const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/')

/** The base stylesheet, then what these pages add: code, math, diagrams, details, images, lists. */
const STYLE = `body { font-family: Georgia, serif; font-size: 150%; line-height: 1.5; max-width: 40em; margin: 0 auto; padding: 1em; color: #000; background: #fff; }
a { color: #000; }
h1 { font-size: 1.6em; margin: 0.3em 0; }
h2 { font-size: 1.25em; margin-top: 1.4em; }
blockquote { margin: 1em 0; padding-left: 1em; border-left: 3px solid #888; font-style: italic; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #888; padding: 0.3em 0.5em; text-align: left; vertical-align: top; }
pre { white-space: pre-wrap; }
hr { border: 0; border-top: 1px solid #888; }
.foot { margin-top: 2em; font-size: 0.85em; border-top: 1px solid #888; padding-top: 0.5em; }
img { max-width: 100%; height: auto; object-fit: contain; }
.img-alt { font-style: italic; }
code { font-size: 0.85em; }
pre { overflow-x: auto; }
summary { cursor: pointer; }
details { margin: 1em 0; }
.math.block, pre.mermaid { overflow-x: auto; }
pre.mermaid { white-space: pre; text-align: center; }
pre.mermaid svg { max-width: 100%; height: auto; }
.contains-task-list { list-style: none; padding-left: 1em; }
.alert-title { font-weight: bold; margin-bottom: 0; }
.footnotes { font-size: 0.85em; }`

/** A whole page: the plain shell around `body`. */
export function page(title, body, foot) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeText(title)}</title>
<style>
${STYLE}
</style>
</head>
<body>
${body}
<p class="foot">${foot}</p>
</body>
</html>`
}

// --- The inert tree as HTML ---

const VOID = new Set(['br', 'hr', 'img', 'input'])
/** Attributes written out; anything else (there should be nothing else) is dropped. */
const OUT_ATTRS = new Set(['class', 'id', 'start', 'style', 'href', 'rel', 'src', 'alt', 'title', 'width', 'height', 'loading', 'referrerpolicy', 'type'])

const textOf = (node) =>
  typeof node === 'string'
    ? node
    : Array.isArray(node) && node[0] !== null
      ? node
          .slice(2)
          .map((n) => textOf(n))
          .join('')
      : ''

function attrs(map) {
  let out = ''
  for (const [key, value] of Object.entries(map)) {
    if (!OUT_ATTRS.has(key) || value === undefined || value === null || value === false) continue
    out += value === true ? ` ${key}` : ` ${key}="${escapeAttr(String(value))}"`
  }
  return out
}

/** An image's style: a width and height in pixels keep their proportions; a height alone in pixels is kept. */
function boxStyle(width, height) {
  const px = (v) => v && !v.endsWith('%')
  if (px(width) && px(height)) return `aspect-ratio: ${width} / ${height}`
  if (px(height) && !width) return `height: ${height}px`
  return undefined
}

function toHtml(node) {
  if (typeof node === 'string') return escapeText(node)
  if (!Array.isArray(node) || node[0] === null) return ''
  const [tag, a = {}, ...children] = node
  const inner = () => children.map((n) => toHtml(n)).join('')
  switch (tag) {
    case 'math': {
      // The source, as written (Highland's page.js draws it with KaTeX).
      const block = !String(a.class ?? '').includes('inline')
      const t = block ? 'div' : 'span'
      return `<${t} class="math ${block ? 'block' : 'inline'}">${escapeText(String(a.content ?? ''))}</${t}>`
    }
    case 'mermaid':
      return `<pre class="mermaid">${escapeText(String(a.content ?? ''))}</pre>`
    case 'pre': {
      // Plain, readable code (Highland's page.js colors it with Shiki).
      const lang = /^[\w+#-]{1,40}$/.test(String(a.language ?? '')) ? String(a.language).toLowerCase() : ''
      return `<pre><code${lang ? ` class="language-${lang}"` : ''}>${escapeText(textOf(node))}</code></pre>`
    }
    case 'img':
      return `<img${attrs({
        src: a.src,
        alt: a.alt ?? '',
        title: a.title,
        width: a.width,
        height: a.height,
        style: boxStyle(a.width, a.height),
        loading: 'lazy',
        referrerpolicy: 'no-referrer',
      })}>`
    case 'a':
      // Pages open links in the same tab (a sandboxed page may not open new ones).
      return `<a${attrs({ href: a.href, id: a.id, class: a.class, rel: String(a.href ?? '').startsWith('#') ? undefined : 'noopener noreferrer' })}>${inner()}</a>`
    case 'input':
      return `<input type="checkbox" disabled${a.checked ? ' checked' : ''}>`
  }
  const open = `<${tag}${attrs({ class: a.class, id: a.id, start: a.start, style: a.style })}>`
  return VOID.has(tag) ? open : `${open}${inner()}</${tag}>`
}

// --- Markdown ---

/** The rendered page for a public file at a /p/ URL: the same path under /p-md/. */
export const renderedUrl = (url) => url.replace(/^\/p\//, '/p-md/')

const isMarkdown = (path) => /\.(md|markdown)$/i.test(path)

/** A Markdown file's body as HTML, and its title (its first heading, else its name). */
async function markdownBody(doc) {
  const tree = await parse(doc.text)
  const base = doc.path.replace(/[^/]*$/, '')

  // Relative links and images: each resolved against the file's folder, then kept only if public.
  const found = refs(tree)
  const targets = new Map()
  for (const el of found) targets.set(el, resolveRef(base, el[1].ref))
  const paths = [...new Set([...targets.values()].flatMap((t) => (t ? [t.path] : [])))].slice(0, MAX_REFS)
  const urls = paths.length ? await doc.urls(paths) : new Map()
  for (const el of found) {
    const { ref: _ref, ...rest } = el[1]
    const target = targets.get(el)
    const url = target && urls.get(target.path)
    if (el[0] === 'img') {
      if (url && !target.path.endsWith('/')) el[1] = { ...rest, src: url }
      else el.splice(0, el.length, 'span', { class: 'img-alt' }, String(rest.alt || 'Image'))
    } else if (url) {
      el[1] = { ...rest, href: (isMarkdown(target.path) ? renderedUrl(url) : url) + target.hash }
    } else el.splice(0, 2, 'span', {})
  }

  const h1 = tree.nodes.find((n) => Array.isArray(n) && n[0] === 'h1')
  return {
    body: tree.nodes.map((n) => toHtml(n)).join('\n'),
    title: (h1 && textOf(h1).trim()) || doc.path.split('/').pop(),
  }
}

/**
 * A Markdown file as a page. doc: { path, text, uploaded (a Date), source (the file's own /p/ URL, for the footer),
 * urls(paths) }: urls gives, for paths in the store (a folder ends in "/"), the public URL (path only) of each that is
 * public; a path left out isn't public, so it renders as text and nothing about it reaches the page.
 */
export async function renderMarkdown(doc) {
  const { body, title } = await markdownBody(doc)
  const name = doc.path.split('/').pop()
  const foot = `${escapeText(name)} &middot; ${formatDate(doc.uploaded)} &middot; <a href="${escapeAttr(doc.source)}">Source</a>`
  return page(title, body, foot)
}

/** "9 Nov 2026", the pages' date format. */
export const formatDate = (d) => `${d.getUTCDate()} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getUTCMonth()]} ${d.getUTCFullYear()}`

