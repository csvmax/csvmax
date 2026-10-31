/**
 * Markdown cells, loaded with the first Markdown column. Only marked's lexer is
 * used: the tokens are turned into DOM nodes here, every piece of text set as
 * text, so nothing in a CSV is ever parsed as HTML. Raw HTML shows as the text
 * it is, images as their alt text (or their address as a link), and links only
 * go to http, https and mailto addresses, in a new tab.
 */
import { Lexer } from 'marked'

const OPTIONS = { gfm: true, breaks: true }
const SAFE = new Set(['http:', 'https:', 'mailto:'])

const lex = (source) => Lexer.lex(source, OPTIONS)

// Text tokens carry character references (&amp;, &lt;, &#65;…) as written. A
// textarea reads them as text only: its contents are never parsed as markup.
const decoder = document.createElement('textarea')
function decode(text) {
  if (!text.includes('&')) return text
  decoder.innerHTML = text
  return decoder.value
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
      case 'codespan':
        out.push(el('code', [t.text]))
        break
      case 'br':
        out.push(oneLine ? ' ' : el('br'))
        break
      case 'link':
        out.push(...link(t.href, inline(t.tokens, oneLine), t.title))
        break
      case 'image': {
        // Never loaded: the alt text, or failing that the address.
        const alt = decode(t.text ?? '')
        if (alt) out.push(el('span', [alt]))
        else out.push(...link(t.href, [t.href]))
        break
      }
      case 'checkbox':
        out.push(t.checked ? '☑ ' : '☐ ')
        break
      case 'html':
      case 'escape':
        out.push(t.text)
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
  for (const t of tokens) {
    let node
    switch (t.type) {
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
      case 'code':
        node = el('pre', [el('code', [t.text])])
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
      default:
        // Raw HTML and anything else (tables) as the text they are.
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

/** The text a cell shows with the Markdown syntax gone, for Copy as SVG: blocks and list items on lines of their own. */
export function plain(source) {
  const lines = []
  const walk = (tokens, prefix = '') => {
    for (const t of tokens) {
      if (t.type === 'list') {
        t.items.forEach((item, i) => {
          const mark = t.ordered ? `${(Number(t.start) || 1) + i}. ` : '• '
          walk(item.tokens, prefix + mark)
          prefix = ''
        })
      } else if (t.type === 'blockquote') walk(t.tokens, prefix)
      else if (t.type === 'checkbox') prefix += t.checked ? '☑ ' : '☐ '
      else if (t.type === 'space' || t.type === 'def' || t.type === 'hr') continue
      else {
        const text = t.type === 'code' ? t.text : t.tokens ? inlineText(t.tokens) : t.raw.trimEnd()
        lines.push(prefix + text)
        prefix = ''
      }
    }
  }
  walk(lex(source))
  return lines.join('\n')
}

function inlineText(tokens) {
  return inline(tokens)
    .map((n) => (typeof n === 'string' ? n : n.nodeName === 'BR' ? '\n' : n.textContent))
    .join('')
}
