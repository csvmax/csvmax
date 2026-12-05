/**
 * Compact Markdown, for table cells and gallery cards (and Copy as SVG), loaded with the first Markdown
 * column. Only marked's lexer is used: the tokens are turned into DOM nodes here, every piece of text set
 * as text, so nothing in a CSV is ever parsed as HTML. Of raw HTML only <code>, <img>, <sup>, <sub> and
 * <details> count (htmltags.js); the rest shows as the text it is. Links only go to http, https and mailto addresses, in a
 * new tab.
 *
 * Inline formatting, lists and headings render; heavy blocks become small muted chips that say what is
 * there ([ Table: 3 rows ], [ Diagram ], [ Code: python ], [ Math ], [ Note ], [ Image: alt ],
 * [ Details: summary ]), so a row or card keeps its height. Images are never loaded here. Inline math and
 * footnote markers stay as written. The full document (comark.js, ComarkReader) is for the card popup and
 * the hover preview.
 */
import { Marked } from 'marked'
import { MARKS, MAX_SUP_DEPTH, SUB_OPEN, SUP_CLOSE, SUP_OPEN, decode, matchCode, matchDetails, matchImage, matchSupSub } from './htmltags.js'

const SAFE = new Set(['http:', 'https:', 'mailto:'])

// How deep the <sup> or <sub> being lexed is (its Markdown is lexed within its tokenizer).
let supDepth = 0

// $…$ and $$…$$ as Comark reads them: inline math shows as written (no emphasis taken out of a_1 b_2),
// a block of it as a chip.
const marked = new Marked({
  gfm: true,
  breaks: true,
  extensions: [
    {
      name: 'mathBlock',
      level: 'block',
      start: (src) => src.match(/^ {0,3}\$\$/m)?.index,
      tokenizer: (src) => {
        const m = /^ {0,3}\$\$(?:[^\n]*?\$\$|[^\n]*\n[\s\S]*?\$\$)[^\n]*(?:\n|$)/.exec(src)
        if (m) return { type: 'mathBlock', raw: m[0] }
      },
    },
    {
      name: 'mathInline',
      level: 'inline',
      start: (src) => src.indexOf('$'),
      tokenizer: (src) => {
        const m = /^\$\$[^\n]+?\$\$|^\$(?![$\d])[^\n$]+?(?<!\\)\$(?!\$)/.exec(src)
        if (m) return { type: 'mathInline', raw: m[0] }
      },
    },
    // The HTML Markdown may hold (htmltags.js): <details> as a chip, <img> as an image's chip, <code> as code,
    // <sup> and <sub> as themselves, with the Markdown inside them.
    {
      name: 'htmlDetails',
      level: 'block',
      start: (src) => src.match(/^ {0,3}<details[\s>]/im)?.index,
      tokenizer: (src) => {
        const lead = /^ {0,3}/.exec(src)[0].length
        const m = matchDetails(src.slice(lead))
        if (m) return { type: 'htmlDetails', raw: src.slice(0, lead + m.end), summary: m.summary }
      },
    },
    {
      name: 'htmlCode',
      level: 'inline',
      start: (src) => src.search(/<code[\s>]/i),
      tokenizer: (src) => {
        const m = matchCode(src)
        if (m) return { type: 'htmlCode', raw: src.slice(0, m.end), text: m.text }
      },
    },
    {
      name: 'htmlSup',
      level: 'inline',
      start: (src) => src.search(/<su[pb][\s>]/i),
      tokenizer(src) {
        const m = supDepth < MAX_SUP_DEPTH && matchSupSub(src)
        if (!m) return
        supDepth++
        try {
          return { type: 'htmlSup', raw: src.slice(0, m.end), tag: m.tag, tokens: this.lexer.inlineTokens(m.body) }
        } finally {
          supDepth--
        }
      },
    },
    {
      name: 'htmlImage',
      level: 'inline',
      start: (src) => src.search(/<img[\s/>]/i),
      tokenizer: (src) => {
        const m = matchImage(src)
        if (m) return { type: 'htmlImage', raw: src.slice(0, m.end), alt: m.alt }
      },
    },
  ],
})
const lex = (source) => marked.lexer(source)
const lexInline = (source) => marked.Lexer.lexInline(source, marked.defaults)

const ALERT = /^\[!(note|tip|important|warning|caution)\]/i
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`

/** The label a heavy block shows as ("[ Table: 3 rows ]"…); null for a token that renders. */
function chipLabel(t) {
  switch (t.type) {
    case 'table':
      return `[ Table: ${plural(t.rows.length, 'row')} ]`
    case 'code': {
      const lang = (t.lang ?? '').trim().split(/\s/)[0]
      if (lang.toLowerCase() === 'mermaid') return '[ Diagram ]'
      return lang ? `[ Code: ${decode(lang)} ]` : '[ Code ]'
    }
    case 'mathBlock':
      return '[ Math ]'
    case 'blockquote': {
      const alert = ALERT.exec(t.text)?.[1]
      return alert ? `[ ${alert[0].toUpperCase()}${alert.slice(1).toLowerCase()} ]` : null
    }
    case 'image':
    case 'htmlImage': {
      const alt = (t.type === 'image' ? decode(t.text ?? '') : t.alt).trim()
      return alt ? `[ Image: ${alt} ]` : '[ Image ]'
    }
    case 'htmlDetails': {
      // The summary's text, its Markdown gone, on one line.
      const summary = t.summary ? plain(t.summary).replace(/\s+/g, ' ').trim() : ''
      return summary ? `[ Details: ${summary} ]` : '[ Details ]'
    }
    default:
      return null
  }
}

/** A heavy block (or an image) as its chip. */
function chip(label) {
  const span = el('span', [label])
  span.className = 'md-chip'
  return span
}

/** An absolute http(s) or mailto address, normalized; null for anything else (javascript:, data:, relative…). */
function safeUrl(href) {
  try {
    const url = new URL(href)
    return SAFE.has(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

function el(tag, children = []) {
  const node = document.createElement(tag)
  node.append(...children)
  return node
}

function link(href, children, title = '') {
  const url = safeUrl(href)
  if (!url) return children
  const a = el('a', children)
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  if (title) a.title = title
  return [a]
}

/** Inline tokens as nodes. oneLine: line breaks become spaces. */
function inline(tokens = [], oneLine) {
  const out = []
  for (const t of tokens) {
    switch (t.type) {
      case 'strong':
        out.push(el('strong', inline(t.tokens, oneLine)))
        break
      case 'em':
        out.push(el('em', inline(t.tokens, oneLine)))
        break
      case 'del':
        out.push(el('del', inline(t.tokens, oneLine)))
        break
      case 'htmlSup':
        out.push(el(t.tag, inline(t.tokens, oneLine)))
        break
      case 'codespan':
        out.push(el('code', [t.text]))
        break
      case 'htmlCode':
        out.push(el('code', [t.text]))
        break
      case 'br':
        out.push(oneLine ? ' ' : el('br'))
        break
      case 'link':
        out.push(...link(t.href, inline(t.tokens, oneLine), t.title))
        break
      case 'image':
      case 'htmlImage':
        // Never loaded here.
        out.push(chip(chipLabel(t)))
        break
      case 'checkbox':
        out.push(t.checked ? '☑ ' : '☐ ')
        break
      case 'html':
      case 'escape':
        out.push(t.text)
        break
      case 'mathInline':
        out.push(t.raw)
        break
      default:
        // text, possibly with inline tokens of its own.
        if (t.tokens) out.push(...inline(t.tokens, oneLine))
        else out.push(t.escaped || t.type !== 'text' ? t.text : decode(t.text))
    }
  }
  return out
}

/** Block tokens as nodes. */
function blocks(tokens, oneLine) {
  const out = []
  // Chips one after another share a line.
  let chips = null
  for (let t of tokens) {
    let node
    const label = chipLabel(t)
    if (label) t = { type: 'chip', label }
    else if (t.type !== 'space' && t.type !== 'def') chips = null
    switch (t.type) {
      case 'chip':
        if (chips) {
          chips.append(' ', chip(t.label))
          continue
        }
        node = chips = el('p', [chip(t.label)])
        break
      case 'space':
      case 'def':
        continue
      case 'paragraph':
        node = el('p', inline(t.tokens, oneLine))
        break
      case 'heading':
        node = el(`h${t.depth}`, inline(t.tokens, oneLine))
        break
      case 'list':
        node = el(
          t.ordered ? 'ol' : 'ul',
          t.items.map((item) => el('li', blocks(item.tokens, oneLine)))
        )
        if (t.ordered && t.start !== '' && t.start !== 1) node.start = Number(t.start)
        break
      case 'blockquote':
        node = el('blockquote', blocks(t.tokens, oneLine))
        break
      case 'hr':
        node = el('hr')
        break
      case 'text':
        // A tight list item's text.
        out.push(...(t.tokens ? inline(t.tokens, oneLine) : [decode(t.text)]))
        continue
      case 'checkbox':
        out.push(t.checked ? '☑ ' : '☐ ')
        continue
      case 'html':
        // A block of raw HTML: its <code>, <img>, <sup> and <sub> count (an <img> on a line of its own is such a block), the
        // rest is text.
        node = el('p', inline(lexInline(t.raw.trimEnd()), oneLine))
        break
      default:
        // Anything else as the text it is.
        node = el('p', [t.raw.trimEnd()])
    }
    // On one line, blocks run on with a space between.
    if (oneLine && out.length) out.push(' ')
    out.push(node)
  }
  return out
}

/** A cell's Markdown as a fragment of nodes; oneLine for a cell that shows one line. */
export function render(source, oneLine = false) {
  const frag = document.createDocumentFragment()
  frag.append(...blocks(lex(source), oneLine))
  return frag
}

/**
 * The text a cell shows with the Markdown syntax gone, for Copy as SVG: blocks and list items on lines of
 * their own, heavy blocks as their chips' labels (chips one after another on one line). marks: <sup> and
 * <sub> text between SUP_OPEN or SUB_OPEN and SUP_CLOSE (htmltags.js), for svg.js; else it is just text.
 */
export function plain(source, marks = false) {
  const lines = []
  let chips = false
  const walk = (tokens, prefix = '') => {
    for (const t of tokens) {
      const label = chipLabel(t)
      if (t.type === 'space' || t.type === 'def') continue
      if (label && chips && !prefix) lines[lines.length - 1] += ` ${label}`
      else if (label) {
        lines.push(prefix + label)
        prefix = ''
      }
      chips = !!label
      if (label) continue
      if (t.type === 'list') {
        t.items.forEach((item, i) => {
          const mark = t.ordered ? `${(Number(t.start) || 1) + i}. ` : '• '
          walk(item.tokens, prefix + mark)
          prefix = ''
        })
      } else if (t.type === 'blockquote') walk(t.tokens, prefix)
      else if (t.type === 'checkbox') prefix += t.checked ? '☑ ' : '☐ '
      else if (t.type === 'hr') continue
      else {
        const text = t.tokens ? inlineText(t.tokens, marks) : t.type === 'html' ? inlineText(lexInline(t.raw.trimEnd()), marks) : t.raw.trimEnd()
        lines.push(prefix + text)
        prefix = ''
      }
    }
  }
  walk(lex(marks ? source.replace(MARKS, '') : source))
  return lines.join('\n')
}

function inlineText(tokens, marks) {
  const text = (n) => {
    if (typeof n === 'string' || n.nodeType === Node.TEXT_NODE) return typeof n === 'string' ? n : n.data
    if (n.nodeName === 'BR') return '\n'
    const inner = [...n.childNodes].map(text).join('')
    if (!marks || (n.nodeName !== 'SUP' && n.nodeName !== 'SUB')) return inner
    return (n.nodeName === 'SUP' ? SUP_OPEN : SUB_OPEN) + inner + SUP_CLOSE
  }
  return inline(tokens).map(text).join('')
}
