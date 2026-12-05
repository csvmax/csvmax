/**
 * The HTML that Markdown may hold, for both renderers: markdown.js (cells, cards, Copy as SVG) and comark.js (the
 * reader). Exactly these: <code>…</code>, <img> with src, alt, width and height, <sup>…</sup> and <sub>…</sub>
 * (the Markdown inside them parsed, nested a few deep at most: MAX_SUP_DEPTH), and
 * <details><summary>…</summary>…</details>. Any other attribute is dropped (the tag still counts), and every
 * other tag, or one of these not closed where it should be, stays the text it is. Each match… function takes
 * text starting at a "<" and returns what it found, with end, its length in that text; or null.
 */

// A tag's attributes as HTML writes them: name, then optionally = and a value, quoted or not.
const ATTRS = `((?:\\s+[a-zA-Z_:][\\w:.-]*(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'=<>\`]+))?)*)\\s*`
const tag = (name, close = '>') => new RegExp(`^<${name}${ATTRS}${close}`, 'i')
const CODE = tag('code')
const CODE_END = /<\/code\s*>/i
const IMG = tag('img', '/?>')
const SUP = tag('(sup|sub)')
const DETAILS = tag('details')
const SUMMARY = new RegExp(`^\\s*<summary${ATTRS}>([\\s\\S]*?)<\\/summary\\s*>`, 'i')
const DETAILS_TAGS = new RegExp(`<details${ATTRS}>|<\\/details\\s*>`, 'gi')
const ATTR = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

// Character references (&amp;, &#106;…) read as text: a textarea's contents are never parsed as markup.
let decoder
export function decode(text) {
  if (!text.includes('&')) return text
  decoder ??= document.createElement('textarea')
  decoder.innerHTML = text
  return decoder.value
}

/** The attributes in keep, by lower-case name, their values decoded; the first of a name counts, as in HTML. */
function attributes(text, keep) {
  const out = {}
  for (const m of text.matchAll(ATTR)) {
    const name = m[1].toLowerCase()
    if (keep.includes(name) && !(name in out)) out[name] = decode(m[2] ?? m[3] ?? m[4] ?? '')
  }
  return out
}

/** A width or height as written: a number of pixels ("200") or a percentage ("50%"); null for anything else. */
export function size(value) {
  const m = /^\s*(\d{1,5}(?:\.\d{1,3})?)\s*(%?)\s*$/.exec(value ?? '')
  return m ? m[1] + m[2] : null
}

/** An image's address if it may load: absolute http(s), or a data: image; null for anything else. */
export function safeImage(src) {
  if (/^data:image\/[\w.+-]+[;,]/i.test(src)) return src
  try {
    const url = new URL(src)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

/** <code>…</code>: { end, text }, its text as written (tags inside it are text). */
export function matchCode(text) {
  const open = CODE.exec(text)
  if (!open) return null
  const rest = text.slice(open[0].length)
  const close = CODE_END.exec(rest)
  if (!close) return null
  return { end: open[0].length + close.index + close[0].length, text: decode(rest.slice(0, close.index)) }
}

/** How deep <sup> and <sub> nest in each other; one deeper is text. */
export const MAX_SUP_DEPTH = 4

/**
 * <sup> or <sub> up to its own closing tag (one of the same name inside it is counted): { end, tag, start,
 * body }, tag "sup" or "sub", body the Markdown inside it, starting at start. Without its closing tag it is text.
 */
export function matchSupSub(text) {
  const open = SUP.exec(text)
  if (!open) return null
  const name = open[1].toLowerCase()
  const tags = new RegExp(`<${name}${ATTRS}>|<\\/${name}\\s*>`, 'gi')
  tags.lastIndex = open[0].length
  let depth = 1
  let close
  while (depth && (close = tags.exec(text))) depth += close[0][1] === '/' ? -1 : 1
  if (depth) return null
  return { end: close.index + close[0].length, tag: name, start: open[0].length, body: text.slice(open[0].length, close.index) }
}

// In markdown.js plain's text with marks, <sup> and <sub> text is between these, for svg.js to draw smaller,
// raised or lowered. They are characters for private use: any in a cell's own text are dropped first.
export const SUP_OPEN = '\uE000'
export const SUB_OPEN = '\uE001'
export const SUP_CLOSE = '\uE002'
export const MARKS = /[\uE000-\uE002]/g

/** <img>: { end, src, alt, width, height }, src as written (see safeImage), width and height checked (size) or null. */
export function matchImage(text) {
  const m = IMG.exec(text)
  if (!m) return null
  const a = attributes(m[1], ['src', 'alt', 'width', 'height'])
  return { end: m[0].length, src: a.src ?? '', alt: a.alt ?? '', width: size(a.width), height: size(a.height) }
}

/**
 * <details>, at the start of a block, up to its own </details> (one inside it is counted), which ends its line:
 * { end, summary, body }, the Markdown of its summary (null without one) and of what follows. Without its
 * </details>, or with a <summary> not closed, it is text.
 */
export function matchDetails(text) {
  const open = DETAILS.exec(text)
  if (!open) return null
  DETAILS_TAGS.lastIndex = open[0].length
  let depth = 1
  let close
  while (depth && (close = DETAILS_TAGS.exec(text))) depth += close[0][1] === '/' ? -1 : 1
  if (depth) return null
  const end = close.index + close[0].length
  if (!/^[ \t]*(?:\r?\n|$)/.test(text.slice(end))) return null
  const inner = text.slice(open[0].length, close.index)
  if (/^\s*<summary[\s>]/i.test(inner) && !SUMMARY.test(inner)) return null
  const summary = SUMMARY.exec(inner)
  return { end, summary: summary ? summary[2].trim() : null, body: summary ? inner.slice(summary[0].length) : inner }
}
