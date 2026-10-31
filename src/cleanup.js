// Column cleanup: what each one-shot action in a column's Clean up menu makes
// of a cell's text. CsvTable applies them to every row and keeps the step undoable.

/** Leading and trailing whitespace off; with collapse, runs of spaces between words become one (indents and line breaks stay). */
export function trim(text, collapse = false) {
  const s = text.trim()
  return collapse ? s.replace(/(\S)[ \t\u00a0]{2,}(?=\S)/g, '$1 ') : s
}

/** Each word's first letter upper case, the rest lower: "mary o'neil-SMITH" → "Mary O'neil-Smith". */
const title = (text) => text.toLowerCase().replace(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (m, before, letter) => before + letter.toUpperCase())

export const CASES = {
  upper: (text) => text.toUpperCase(),
  lower: (text) => text.toLowerCase(),
  title,
}

/**
 * Find and replace: { error } when a regular expression can't be read, else
 * { count(text) → matches in it, replace(text) → the text with them replaced }.
 * In a regular expression the replacement can use $1, $& and so on.
 */
export function replacer(find, replacement, { matchCase = false, regex = false } = {}) {
  let re
  try {
    re = new RegExp(regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'g' : 'gi')
  } catch (e) {
    return { error: e.message.replace(/^Invalid regular expression: \/.*\/\w*: /s, '') }
  }
  // Plain text replaces as it is: $ means nothing there.
  const to = regex ? replacement : () => replacement
  return {
    count: (text) => [...text.matchAll(re)].length,
    replace: (text) => text.replace(re, to),
  }
}

/** A cell's parts at the separator, each trimmed if asked. An empty cell has none. */
export function splitParts(text, separator, trimParts = true) {
  if (!text || !separator) return text ? [text] : []
  const parts = text.split(separator)
  return trimParts ? parts.map((p) => p.trim()) : parts
}

/**
 * Names for count new columns made from one called base: "Name 1", "Name 2"…
 * skipping any already taken. An unnamed column's parts are "Part 1"…
 */
export function partNames(base, count, taken) {
  const used = new Set(taken)
  const stem = base.trim() || 'Part'
  const names = []
  for (let i = 1; names.length < count; i++) {
    const name = `${stem} ${i}`
    if (used.has(name)) continue
    used.add(name)
    names.push(name)
  }
  return names
}

/** The indexes of rows (arrays of cell text) that repeat an earlier row exactly. */
export function duplicates(rows) {
  const seen = new Set()
  const out = []
  rows.forEach((cells, i) => {
    // Unambiguous: no cell text can fake a boundary.
    const key = JSON.stringify(cells)
    if (seen.has(key)) out.push(i)
    else seen.add(key)
  })
  return out
}
