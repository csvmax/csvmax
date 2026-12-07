/**
 * The grid drawn as an SVG picture: the columns and rows it is showing, at their
 * widths, in the fonts and colors it is using. Built as text with every value
 * escaped — CSV is untrusted.
 */
import { SUB_OPEN, SUP_CLOSE, SUP_OPEN } from './htmltags.js'

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const escape = (s) => s.replace(/[&<>"]/g, (c) => ENTITIES[c])

/**
 * A value as a cell shows it: on one line, runs of white space collapsed.
 * Other control characters and lone surrogates are not allowed in XML.
 */
const shown = (value) =>
  String(value ?? '')
    .replace(/[ \t\n\r\f]+/g, ' ')
    .trim()
    .replace(/[\x00-\x08\x0b\x0e-\x1f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')

/** A value's paragraphs as a wrapping cell shows them (white-space: pre-line). */
function paragraphs(value) {
  const parts = String(value ?? '').split(/\r\n?|\n/)
  // A line break at the very end starts no new line.
  if (parts.length > 1 && parts.at(-1) === '') parts.pop()
  return parts.map(shown)
}

const px = (n) => +n.toFixed(2)
const css = (f) => `${f.weight} ${f.size}px ${f.family}`
const attrs = (f) => `font-family="${escape(f.family)}" font-size="${px(f.size)}" font-weight="${f.weight}"`

const ctx = document.createElement('canvas').getContext('2d')

// A Markdown cell's <sup> and <sub> text comes between marks (htmltags.js): it is drawn this much smaller for
// each level, its baseline raised or lowered by these parts of the size around it.
const SMALLER = 0.75
const RAISE = 0.35
const LOWER = 0.2
const HAS_MARK = /[\uE000-\uE002]/
const MARK = /([\uE000-\uE002])/

/** text's runs, [{ text, open }], open the marks it is inside; open: those open where text starts, updated. */
function runs(text, open) {
  const out = []
  for (const part of text.split(MARK)) {
    if (part === SUP_OPEN || part === SUB_OPEN) open.push(part)
    else if (part === SUP_CLOSE) open.pop()
    else if (part) out.push({ text: part, open: [...open] })
  }
  return out
}

/** A run's font size, and how far its baseline is above the line's. */
function runSize(font, open) {
  let size = font.size
  let shift = 0
  for (const mark of open) {
    shift += (mark === SUP_OPEN ? RAISE : -LOWER) * size
    size *= SMALLER
  }
  return { size, shift }
}

/** text's width in font, its marked runs at their size. Leaves ctx.font as font. */
function measure(font, text) {
  ctx.font = css(font)
  if (!HAS_MARK.test(text)) return ctx.measureText(text).width
  let width = 0
  for (const run of runs(text, [])) {
    ctx.font = css({ ...font, size: runSize(font, run.open).size })
    width += ctx.measureText(run.text).width
  }
  ctx.font = css(font)
  return width
}

/**
 * A line of a cell as a <text> at x, baseline y; its marked runs as <tspan>s, each with its own baseline.
 * open: the marks open where it starts, updated (a run can go on onto the next line). more: attributes.
 */
function textLine(font, x, y, text, open = [], more = '') {
  if (!text) return ''
  if (!HAS_MARK.test(text) && !open.length) return `<text x="${x}" y="${y}"${more}>${escape(text)}</text>`
  const parts = runs(text, open).map(({ text, open }) => {
    const { size, shift } = runSize(font, open)
    const sized = open.length ? ` font-size="${px(size)}"` : ''
    return `<tspan y="${px(y - shift)}"${sized}>${escape(text)}</tspan>`
  })
  return parts.length ? `<text x="${x}" y="${y}"${more}>${parts.join('')}</text>` : ''
}

/** Cuts text to fit a width, ending in an ellipsis as the grid does; always, when more follows. */
function fitter(font) {
  return (text, width, more = false) => {
    if (more && measure(font, text + '…') <= width) return text + '…'
    if (!more && measure(font, text) <= width) return text
    // No character is narrower than a pixel, so nothing past this can fit.
    const chars = Array.from(text.slice(0, Math.max(0, Math.ceil(width)) + 1))
    let lo = 0
    let hi = chars.length
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (measure(font, chars.slice(0, mid).join('') + '…') <= width) lo = mid
      else hi = mid - 1
    }
    return chars.slice(0, lo).join('').trimEnd() + '…'
  }
}

/** The longest start of text that fits a width; at least one character, so wrapping always moves on. */
function prefix(font, text, width) {
  const chars = Array.from(text.slice(0, Math.max(0, Math.ceil(width)) + 1))
  let lo = 1
  let hi = chars.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (measure(font, chars.slice(0, mid).join('')) <= width) lo = mid
    else hi = mid - 1
  }
  return chars.slice(0, lo).join('')
}

/**
 * Text wrapped to a width as the grid wraps it: at spaces, or anywhere in a word
 * too long for a line of its own. Stops once there are more than max lines.
 */
function wrapper(font) {
  return (value, width, max) => {
    const lines = []
    for (const para of paragraphs(value)) {
      let line = ''
      for (let word of para.split(' ')) {
        const next = line ? `${line} ${word}` : word
        if (measure(font, next) <= width) {
          line = next
          continue
        }
        if (line) lines.push(line)
        while (word && measure(font, word) > width && lines.length <= max) {
          const head = prefix(font, word, width)
          lines.push(head)
          word = word.slice(head.length)
        }
        line = word
        if (lines.length > max) return lines
      }
      lines.push(line)
      if (lines.length > max) return lines
    }
    return lines
  }
}

/** Where the baseline sits to center a line of this font in a box this tall. */
function baseline(font, height) {
  ctx.font = css(font)
  const m = ctx.measureText('Hg')
  const ascent = m.fontBoundingBoxAscent ?? font.size * 0.8
  const descent = m.fontBoundingBoxDescent ?? font.size * 0.2
  return (height - ascent - descent) / 2 + ascent
}

// Lucide's star, in a 24-unit box; a Checkbox's tick in a 16-unit one (CsvTable's STAR_SVG and CHECK_SVG).
const STAR = 'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z'
const TICK = 'M3.5 8.5l3 3 6-6.5'

/**
 * A Checkbox cell's box or a Rating cell's stars, as the grid draws them (table.css .cell-check, .cell-stars), from
 * left at the top of the line (top, lineHeight tall), size the cell's font size scaled as the grid's 15 px are at 13.
 */
function markShapes(mark, { left, center, top, lineHeight, size, colors: c }) {
  const box = size * (15 / 13)
  const y = top + (lineHeight - box) / 2
  if ('check' in mark) {
    const x = center - box / 2
    const s = box / 16
    const frame = `<rect x="${px(x + 0.75)}" y="${px(y + 0.75)}" width="${px(box - 1.5)}" height="${px(box - 1.5)}" rx="${px((3 * box) / 15)}" stroke-width="1.5"`
    if (!mark.check) return `${frame} fill="${c.surface}" stroke="${c.muted}"/>`
    return `${frame} fill="${c.check}" stroke="${c.check}"/><path transform="translate(${px(x)} ${px(y)}) scale(${px(s)})" d="${TICK}" fill="none" stroke="${c.checkInk}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`
  }
  const out = []
  const s = box / 24
  for (let i = 0; i < mark.max; i++) {
    const x = left + i * (box + size / 13)
    out.push(`<path transform="translate(${px(x)} ${px(y)}) scale(${px(s)})" d="${STAR}" fill="${i < mark.stars ? c.star : c.line}"/>`)
  }
  return out.join('')
}

/**
 * columns: [{ title, width, sort: 'asc' | 'desc' | null, chip, invalid, link, mark, summary }],
 *   chip being null, or for a chips column value → [{ text, fill, ink }], one per
 *   chip (null for a value drawn as text: an empty cell, a formula's error); invalid being (value, row index) → whether the cell is shaded as invalid; mark null, or for a
 *   Checkbox or Rating column value → { check } or { stars, max }, drawn as the grid draws them (null for text it
 *   can't read, drawn as text); link null,
 *   or for a URL column value → whether its text is a link, drawn in the link color; summary
 *   null, or { label, text } for the summary row under the rows.
 * rows: string[][], in the order shown; they are numbered from 1.
 * numberWidth: width of the row-number column.
 * look: colors, fonts and box sizes read off the rendered grid. Its cell and
 * number parts are only needed when there are rows, and its chip part
 * ({ padX, radius, gap }) only when a column has chips. cell.height is a one-line
 * row's; with cell.lines above 1, text wraps and a row grows to its tallest cell.
 * Its footer part ({ label, value, height, rule, padLeft, padRight, gap }) is
 * only needed when a column has a summary.
 */
export function tableToSvg({ columns, rows, numberWidth, look }) {
  const { colors: c, header: h, cell, number, chip, footer } = look
  const xs = []
  let width = numberWidth
  for (const col of columns) {
    xs.push(width)
    width += col.width
  }
  const top = h.height

  // Each cell's lines, and where each row starts; rowTops has one more, the bottom.
  const room = (col) => col.width - 1 - cell.padLeft - cell.padRight
  const fitCell = cell && fitter(cell.font)
  const wrapCell = cell && wrapper(cell.font)
  const texts = rows.map((row) =>
    columns.map((col, j) => {
      if (col.chip?.(row[j]) || col.mark?.(row[j])) return null
      if (cell.lines === 1) return [fitCell(shown(row[j]), room(col))]
      const lines = wrapCell(row[j], room(col), cell.lines)
      const more = lines.length > cell.lines
      if (more) lines.length = cell.lines
      lines[lines.length - 1] = fitCell(lines.at(-1), room(col), more)
      return lines
    })
  )
  const rowTops = [top]
  for (const cells of texts) {
    const n = Math.max(1, ...cells.map((lines) => lines?.length ?? 1))
    rowTops.push(rowTops.at(-1) + cell.height + (n - 1) * cell.lineHeight)
  }
  // The summary row, as the grid's footer: under the last row, as tall as it is there.
  const foot = rows.length && footer && columns.some((col) => col.summary) ? rowTops.at(-1) : null
  const height = rowTops.at(-1) + (foot === null ? 0 : footer.height)
  const W = px(width)
  const H = px(height)

  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    '<defs>',
  ]
  // Cells clip their text, so a substitute font that runs wider stays in its column.
  columns.forEach((col, i) => {
    out.push(`<clipPath id="csv-col-${i}"><rect x="${px(xs[i])}" width="${px(col.width - 1)}" height="${H}"/></clipPath>`)
  })
  out.push('</defs>')

  out.push(`<rect width="${W}" height="${H}" fill="${c.surface}"/>`)
  out.push(`<rect width="${W}" height="${px(top)}" fill="${c.bg}"/>`)
  if (rows.length) out.push(`<rect y="${px(top)}" width="${px(numberWidth)}" height="${px(height - top)}" fill="${c.bg}"/>`)

  // Header titles, and the arrow on the sorted column.
  const fitTitle = fitter(h.font)
  const titleY = px(baseline(h.font, top - h.rule))
  out.push(`<g ${attrs(h.font)} fill="${c.ink}">`)
  columns.forEach((col, i) => {
    const text = fitTitle(shown(col.title), col.width - 1 - h.padLeft - h.padRight)
    if (text) out.push(`<text x="${px(xs[i] + h.padLeft)}" y="${titleY}" clip-path="url(#csv-col-${i})">${escape(text)}</text>`)
  })
  out.push('</g>')
  columns.forEach((col, i) => {
    if (!col.sort) return
    const r = xs[i] + col.width - 1 - h.sorterRight
    const m = (top - h.rule) / 2
    const d =
      col.sort === 'asc'
        ? `M${px(r - 12)} ${px(m + 3)}L${px(r - 6)} ${px(m - 3)}L${px(r)} ${px(m + 3)}Z`
        : `M${px(r - 12)} ${px(m - 3)}L${px(r)} ${px(m - 3)}L${px(r - 6)} ${px(m + 3)}Z`
    out.push(`<path d="${d}" fill="${col.sort === 'asc' ? c.blue : c.red}"/>`)
  })

  if (rows.length) {
    // Cells are top-aligned: the first line sits where a one-line row's does.
    const rowY = baseline(cell.font, cell.height - cell.rule)
    const numberY = baseline(number.font, cell.height - cell.rule)

    // Invalid cells' shading, under their text.
    columns.forEach((col, j) => {
      rows.forEach((row, i) => {
        if (!col.invalid?.(row[j] ?? '', i)) return
        const y = px(rowTops[i])
        const h = px(rowTops[i + 1] - rowTops[i] - cell.rule)
        out.push(`<rect x="${px(xs[j])}" y="${y}" width="${px(col.width - 1)}" height="${h}" fill="${c.invalid}"/>`)
      })
    })

    out.push(`<g ${attrs(number.font)} fill="${c.muted}" text-anchor="end">`)
    const numberX = px(numberWidth - 1 - number.padRight)
    rows.forEach((_, i) => out.push(`<text x="${numberX}" y="${px(rowTops[i] + numberY)}">${i + 1}</text>`))
    out.push('</g>')

    out.push(`<g ${attrs(cell.font)} fill="${c.ink}">`)
    columns.forEach((col, j) => {
      const x = px(xs[j] + cell.padLeft)
      out.push(`<g clip-path="url(#csv-col-${j})">`)
      rows.forEach((row, i) => {
        const textY = px(rowTops[i] + rowY)
        const mark = col.mark?.(row[j])
        if (mark) {
          const left = xs[j] + cell.padLeft
          const shape = { left, center: left + room(col) / 2, top: rowTops[i] + cell.padTop, lineHeight: cell.lineHeight, size: cell.font.size, colors: c }
          out.push(markShapes(mark, shape))
          return
        }
        // Chips are one-line boxes in a row from the cell's padding; the one that
        // reaches the cell's edge has its text cut to fit.
        const parts = col.chip?.(row[j])
        if (parts) {
          const end = xs[j] + cell.padLeft + room(col)
          const boxY = px(rowTops[i] + cell.padTop)
          let left = xs[j] + cell.padLeft
          for (const { text: value, fill, ink } of parts) {
            if (left >= end) break
            const text = fitCell(shown(value), end - left - 2 * chip.padX)
            const w = Math.min(measure(cell.font, text) + 2 * chip.padX, end - left)
            out.push(`<rect x="${px(left)}" y="${boxY}" width="${px(w)}" height="${px(cell.lineHeight)}" rx="${px(chip.radius)}" fill="${fill}"/>`)
            if (text) out.push(`<text x="${px(left + chip.padX)}" y="${textY}" fill="${ink}">${escape(text)}</text>`)
            left += w + chip.gap
          }
          return
        }
        const linkFill = col.link?.(row[j] ?? '') ? ` fill="${c.link}"` : ''
        const open = []
        texts[i][j].forEach((text, k) => {
          const line = textLine(cell.font, x, px(rowTops[i] + rowY + k * cell.lineHeight), text, open, linkFill)
          if (line) out.push(line)
        })
      })
      out.push('</g>')
    })
    out.push('</g>')

    // Row rules and column rules in the body.
    const across = rowTops.slice(1).map((y) => `M0 ${px(y - cell.rule / 2)}H${W}`).join('')
    const down = columns.map((col, j) => `M${px(xs[j] + col.width - 0.5)} ${px(top)}V${H}`).join('')
    out.push(`<path d="${across}${down}" fill="none" stroke="${c.lineSoft}" stroke-width="${cell.rule}"/>`)
  }

  // Each summary right-aligned: its function's name, muted, then the result; the name
  // gives way first when the column is narrow, as in the grid.
  if (foot !== null) {
    out.push(`<rect y="${px(foot)}" width="${W}" height="${px(footer.height)}" fill="${c.bg}"/>`)
    const y = px(foot + footer.rule + baseline(footer.value, footer.height - footer.rule))
    const fitValue = fitter(footer.value)
    const fitLabel = fitter(footer.label)
    columns.forEach((col, j) => {
      if (!col.summary) return
      const right = xs[j] + col.width - 1 - footer.padRight
      const room = col.width - 1 - footer.padLeft - footer.padRight
      const value = fitValue(shown(col.summary.text), room)
      const end = right - measure(footer.value, value) - footer.gap
      const label = fitLabel(shown(col.summary.label), end - xs[j] - footer.padLeft)
      out.push(`<g clip-path="url(#csv-col-${j})" text-anchor="end">`)
      if (label && label !== '…')
        out.push(`<text x="${px(end)}" y="${y}" ${attrs(footer.label)} fill="${c.muted}">${escape(label)}</text>`)
      out.push(`<text x="${px(right)}" y="${y}" ${attrs(footer.value)} fill="${c.ink}">${escape(value)}</text>`)
      out.push('</g>')
    })
    const down = columns.map((col, j) => `M${px(xs[j] + col.width - 0.5)} ${px(foot)}V${H}`).join('')
    out.push(`<path d="${down}" fill="none" stroke="${c.line}" stroke-width="1"/>`)
    out.push(`<path d="M0 ${px(foot + footer.rule / 2)}H${W}" fill="none" stroke="${c.edge}" stroke-width="${footer.rule}"/>`)
  }

  // Header column rules, the row-number column's rule, and the line under the header.
  const heads = columns.map((col, j) => `M${px(xs[j] + col.width - 0.5)} 0V${px(top)}`).join('')
  out.push(`<path d="${heads}M${px(numberWidth - 0.5)} 0V${H}" fill="none" stroke="${c.line}" stroke-width="1"/>`)
  out.push(`<path d="M0 ${px(top - h.rule / 2)}H${W}" fill="none" stroke="${c.edge}" stroke-width="${h.rule}"/>`)

  out.push('</svg>')
  return out.join('\n')
}
