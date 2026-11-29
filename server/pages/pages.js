/**
 * Highland's src/pages.ts as is (types stripped). Public HTML pages: a public file rendered (/p-<kind>/<id>/<name>, kind md for Markdown) and, for a public
 * folder, its listing (/p/<id>/). Imported only by those requests, since it brings Comark with it.
 *
 * Every page is a minimal serif page: one inline <style>, Georgia at 150%,
 * black on white, a 40em column, plain links, gray rules and a small footer, light only. The HTML is written
 * here from Comark's inert tree (parse.js, Highland's, the same parse and HTML allowlist as csvmax's
 * reader). JavaScript comes only for what needs it: KaTeX for math, Pele for Mermaid diagrams and Shiki for
 * code with a language, each loaded by /p-assets/page.js (the repo's pages/) only when the page has some.
 *
 * The pages share an origin with the csvmax app, which keeps keys in localStorage, so each is served
 * sandboxed with scripts but without allow-same-origin (an opaque origin, which can't read storage), and
 * scripts only from /p-assets/ (see PAGE_HEADERS in api.js).
 */

import { parse, needs, refs, resolveRef } from './parse.js'

/** Where the pages' scripts, styles and fonts are, among the Worker's static assets (built from pages/). */
export const PAGE_ASSETS = '/p-assets/'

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
.crumbs, .meta { font-size: 0.9em; }
ul.notes li { margin-bottom: 0.5em; }
blockquote { margin: 1em 0; padding-left: 1em; border-left: 3px solid #888; font-style: italic; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #888; padding: 0.3em 0.5em; text-align: left; vertical-align: top; }
pre { white-space: pre-wrap; }
input { font-size: 1em; }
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
.footnotes { font-size: 0.85em; }
ul.files, ul.results { list-style: none; padding: 0; }
ul.files li, ul.results li { border-bottom: 1px solid #ddd; padding: 0.2em 0; overflow-wrap: anywhere; }
.index { margin-bottom: 2em; padding-bottom: 1em; border-bottom: 1px solid #888; }
[hidden] { display: none !important; }
.tools { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 1em; font-size: 0.7em; margin: 1em 0 0.5em; }
.tools .on { font-weight: bold; }
.search { margin: 1em 0 0.5em; }
.search-bar { display: flex; gap: 0.5em; font-size: 0.8em; }
.search-bar input { flex: 1; min-width: 0; font-family: inherit; }
.search-bar button { font-family: inherit; font-size: 0.8em; }
.where, .none { color: #666; font-size: 0.7em; }
.where { margin-left: 0.5em; }
@media (max-width: 420px) { .tools { font-size: 0.55em; } }`

/**
 * A whole page: the plain shell around `body`, with each of `scripts` (page assets, e.g. "page.js"), as a module, except
 * folder.js, a classic script so browsers without modules (the Kindle's) run the folder search too.
 */
export function page(title, body, foot, scripts) {
  const tag = (name) => `<script ${name === 'folder.js' ? 'defer' : 'type="module"'} src="${PAGE_ASSETS}${name}"></script>`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeText(title)}</title>
<style>
${STYLE}
</style>${scripts.map((name) => `\n${tag(name)}`).join('')}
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
      // The source, for KaTeX in the browser (page.js); without scripts it shows as written.
      const block = !String(a.class ?? '').includes('inline')
      const t = block ? 'div' : 'span'
      return `<${t} class="math ${block ? 'block' : 'inline'}">${escapeText(String(a.content ?? ''))}</${t}>`
    }
    case 'mermaid':
      return `<pre class="mermaid">${escapeText(String(a.content ?? ''))}</pre>`
    case 'pre': {
      // Plain, readable code; page.js colors it with Shiki when it knows the language.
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

/**
 * How a page finds public URLs for the files its Markdown points at: given paths in the space (a folder ends in
 * "/"), the public URL (path only) of each that is public, from this page, without a key. A path left out of
 * the map isn't public, so it renders as text, and nothing about it reaches the page.
 */

/** A public file, as a /p-<kind>/ renderer gets it. */

/** The rendered page for a public file at a /p/ URL: the same path under /p-md/. */
export const renderedUrl = (url) => url.replace(/^\/p\//, '/p-md/')

const isMarkdown = (path) => /\.(md|markdown)$/i.test(path)

/** A Markdown file's body as HTML, its title (its first heading, else its name), and whether it needs page.js. */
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

  const need = needs(tree)
  const h1 = tree.nodes.find((n) => Array.isArray(n) && n[0] === 'h1')
  return {
    body: tree.nodes.map((n) => toHtml(n)).join('\n'),
    title: (h1 && textOf(h1).trim()) || doc.path.split('/').pop(),
    script: need.math || need.mermaid || need.langs.size > 0,
  }
}

/** A Markdown file as a page. */
export async function renderMarkdown(doc) {
  const { body, title, script } = await markdownBody(doc)
  const name = doc.path.split('/').pop()
  const foot = `${escapeText(name)} &middot; ${formatDate(doc.uploaded)} &middot; <a href="${escapeAttr(doc.source)}">Source</a>`
  return page(title, body, foot, script ? ['page.js'] : [])
}

/** How a folder page sorts (`?sort=`): A to Z, or by the latest change (a folder's is its newest file's). */
export const SORTS = ['name-asc', 'name-desc', 'changed-desc', 'changed-asc']

export const DEFAULT_SORT = 'name-asc'
export const parseSort = (value) => SORTS.find((s) => s === value) ?? DEFAULT_SORT

const byName = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })

/** Entries in a sort's order; under the latest change, ties go A to Z. */
export function sortEntries(entries, sort) {
  const [by, dir] = sort.split('-')
  const sign = dir === 'asc' ? 1 : -1
  return entries.sort((a, b) => (by === 'name' ? sign * byName(a, b) : sign * (a.changed.getTime() - b.changed.getTime()) || byName(a, b)))
}

/** "Sort by: Latest changed · A to Z": the current one with its direction's arrow, and a link that flips it. */
function sortLinks(sort) {
  const [by, dir] = sort.split('-')
  const option = (key, label, first) => {
    if (key !== by) return `<a href="?sort=${key}-${first}">${label}</a>`
    return `<a class="on" href="?sort=${key}-${dir === 'asc' ? 'desc' : 'asc'}">${label} ${dir === 'asc' ? '&uarr;' : '&darr;'}</a>`
  }
  return `<span>Sort by: ${option('changed', 'Latest changed', 'desc')} &middot; ${option('name', 'A to Z', 'asc')}</span>`
}

/**
 * A public folder's page, kept plain: breadcrumbs, the search and sort line, then its folders and its files, names
 * only. The Search link and the search box stay hidden until folder.js shows them, so without scripts there's the
 * plain list. The search data is JSON in a script block that doesn't run (CSP allows no inline scripts anyway).
 */
export async function renderFolder(folder) {
  const link = (l) => `<a href="${escapeAttr(l.href)}">${escapeText(l.name)}</a>`
  const here = folder.crumbs.at(-1)
  const crumbs = folder.crumbs.length > 1 ? `<p class="crumbs">${folder.crumbs.slice(0, -1).map(link).join(' &rsaquo; ')} &rsaquo;</p>\n` : ''
  const index = folder.index ? await markdownBody(folder.index) : null
  const items = [...folder.folders.map((f) => `<li>${link({ name: f.name + '/', href: f.href })}</li>`), ...folder.files.map((f) => `<li>${link(f)}</li>`)]
  // "<" escaped, so no "</script>" in a name can end the block.
  const data = JSON.stringify(folder.search.paths).replace(/</g, '\\u003c')
  const body = `${crumbs}<h1>${escapeText(here.name)}</h1>
${index ? `<div class="index">\n${index.body}\n</div>\n` : ''}<p class="tools"><a class="search-open" href="#search" hidden>Search</a>${sortLinks(folder.sort)}</p>
<div class="search" id="search" hidden>
<div class="search-bar"><input type="search" placeholder="Search every file" aria-label="Search every file in this folder" autocomplete="off" spellcheck="false"><button type="button">Close search</button></div>
<ul class="results" aria-live="polite"></ul>
</div>
<ul class="files">
${items.join('\n')}
</ul>
<script type="application/json" id="search-data" data-id="${escapeAttr(folder.search.id)}">${data}</script>`
  const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`
  const foot = [folder.folders.length && count(folder.folders.length, 'folder'), count(folder.files.length, 'file')].filter(Boolean).join(' &middot; ')
  return page(here.name, body, foot, index?.script ? ['folder.js', 'page.js'] : ['folder.js'])
}

/** "9 Nov 2026", the pages' date format. */
export const formatDate = (d) => `${d.getUTCDate()} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getUTCMonth()]} ${d.getUTCFullYear()}`

/** The kinds of /p-<kind>/ page, by kind: the extensions they render. Adding /p-csv/ is one entry and its renderer. */
export const RENDERERS = {
  md: { extensions: ['md', 'markdown'], render: renderMarkdown },
}
