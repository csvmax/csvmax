import Papa from 'papaparse'

export const DELIMITERS = [
  { value: '', label: 'Auto' },
  { value: ',', label: 'Comma' },
  { value: ';', label: 'Semicolon' },
  { value: '\t', label: 'Tab' },
  { value: '|', label: 'Pipe' },
]

export const delimiterName = (d) => DELIMITERS.find((x) => x.value && x.value === d)?.label ?? `“${d}”`

/** Spreadsheet-style column name: 0 → A, 25 → Z, 26 → AA. */
export function letters(i) {
  let s = ''
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}

// Numbers as people write them in a CSV. A leading zero (007, a zip code) stays text.
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/

/** A cell's text as a number when it reads as one, else as it is. Run SQL and formulas see cells this way. */
export const typed = (v = '') => (NUMBER.test(v) ? Number(v) : v)

// A percentage as people write it: 12.5%, -3 %.
const PERCENT = /^\s*(-?(?:0|[1-9]\d*)(?:\.\d+)?)\s*%\s*$/

/** A Text column's cell as formulas and Run SQL read it: typed, and a percentage as its digits (12.5% is 12.5, not 0.125). */
export function cellValue(v = '') {
  const percent = v.match(PERCENT)
  return percent ? Number(percent[1]) : typed(v)
}

/** Column names as Run SQL has them: the headers, with blanks and repeats made unique. */
export function columnNames(columns) {
  const seen = new Set()
  return columns.map((c, i) => {
    let name = c.trim() || `Column ${i + 1}`
    for (let k = 2; seen.has(name); k++) name = `${c.trim() || `Column ${i + 1}`} ${k}`
    seen.add(name)
    return name
  })
}

/**
 * Parse CSV text into a title row and data rows. Ragged rows are kept as they
 * are; the table pads them to the widest row. Without a header row the
 * columns are named A, B, C…
 */
export function parse(text, { header = true, delimiter = '' } = {}) {
  const result = Papa.parse(text, { delimiter, skipEmptyLines: true })
  const rows = result.data
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0)
  const names = header && rows.length ? rows.shift() : []
  const columns = Array.from({ length: width }, (_, i) => (header ? (names[i] ?? '') : letters(i)))
  // A one-column file has no delimiter to find; Papa falls back to a comma, which is right.
  const problem = result.errors.find((e) => e.code !== 'UndetectableDelimiter')
  return {
    columns,
    rows,
    delimiter: result.meta.delimiter || ',',
    newline: result.meta.linebreak || '\n',
    trailingNewline: /\r?\n$/.test(text),
    error: problem ? `Row ${(problem.row ?? 0) + 1}: ${problem.message}` : '',
  }
}

/** The first row's cells, or null for no rows. */
export function firstRow(text, delimiter = '') {
  return Papa.parse(text, { delimiter, skipEmptyLines: true, preview: 1 }).data[0] ?? null
}

/** Whether the first row looks like column names: every cell filled, none repeated, none a number. */
export function guessHeader(text, delimiter = '') {
  const first = firstRow(text, delimiter)
  if (!first) return true
  const cells = first.map((c) => c.trim())
  if (cells.some((c) => !c || NUMBER.test(c) || PERCENT.test(c)) || new Set(cells).size < cells.length) return false
  return true
}

/** Back to text, in the same dialect the document was read in. */
export function serialize(rows, { delimiter = ',', newline = '\n', trailingNewline = true } = {}) {
  if (!rows.length) return ''
  return Papa.unparse(rows, { delimiter, newline }) + (trailingNewline ? newline : '')
}

/** A cell for a tab-separated clipboard, as Excel and Sheets write one: quoted when it has a tab, a line break or a quote. */
export const tsvField = (v) => {
  const s = String(v ?? '')
  return /[\t\n\r"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * Clipboard text as rows of cells: tab-separated, as Excel, Sheets and the grid copy it, with a cell in
 * quotes keeping its tabs and line breaks. Text whose quotes don't read that way is split as it is. One
 * line break at the end is no row. Null for no text.
 */
export function parseTsv(text) {
  if (!text) return null
  let s = text.replace(/\r\n?/g, '\n')
  if (s.endsWith('\n')) s = s.slice(0, -1)
  if (s.includes('"')) {
    const result = Papa.parse(s, { delimiter: '\t', newline: '\n', quoteChar: '"' })
    if (!result.errors.length) return result.data
  }
  return s.split('\n').map((line) => line.split('\t'))
}
