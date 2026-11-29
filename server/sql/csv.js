// Ported from csvmax src/csv.js: parsing, and cells as queries and formulas read them.

import Papa from 'papaparse'

export const DELIMITERS = [
  { value: '', label: 'Auto' },
  { value: ',', label: 'Comma' },
  { value: ';', label: 'Semicolon' },
  { value: '\t', label: 'Tab' },
  { value: '|', label: 'Pipe' },
]

/** Spreadsheet-style column name: 0 → A, 25 → Z, 26 → AA. */
export function letters(i) {
  let s = ''
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}

// Numbers as people write them in a CSV. A leading zero (007, a zip code) stays text.
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/

/** A cell's text as a number when it reads as one, else as it is. */
export const typed = (v = '') => (NUMBER.test(v) ? Number(v) : v)

// A percentage as people write it: 12.5%, -3 %.
const PERCENT = /^\s*(-?(?:0|[1-9]\d*)(?:\.\d+)?)\s*%\s*$/

/** A Text column's cell as formulas and queries read it: typed, and a percentage as its digits (12.5% is 12.5). */
export function cellValue(v = '') {
  const percent = v.match(PERCENT)
  return percent ? Number(percent[1]) : typed(v)
}

/** Column names as queries have them: the headers, with blanks and repeats made unique. */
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
 * Parse CSV text into a title row and data rows. Ragged rows are kept as they are. Without a header row the
 * columns are named A, B, C…
 */
export function parse(text, { header = true, delimiter = '' } = {}) {
  const result = Papa.parse(text, { delimiter, skipEmptyLines: true })
  const rows = result.data
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0)
  const names = header && rows.length ? rows.shift() : []
  const problem = problemOf(result.errors)
  return {
    columns: columnsOf(names, width, header),
    rows,
    error: problem ? `Row ${(problem.row ?? 0) + 1}: ${problem.message}` : '',
  }
}

const columnsOf = (names, width, header) => Array.from({ length: width }, (_, i) => (header ? (names[i] ?? '') : letters(i)))

// A one-column file has no delimiter to find; Papa falls back to a comma, which is right.
const problemOf = (errors) => errors.find((e) => e.code !== 'UndetectableDelimiter')

/**
 * parse(), one data row at a time: each goes to onRow with its index and where its text starts, and none is kept, so
 * a large file takes no more memory than its text. Returns the columns, the number of data rows, the first problem
 * (its row counts rows read, blank lines left out) and the delimiter used, so a row's text can be parsed again alone.
 */
export function eachRow(text, { header = true, delimiter = '' } = {}, onRow) {
  let names = header ? null : []
  let width = 0
  let count = 0
  let seen = 0
  let error = ''
  let start = 0
  let used = delimiter
  Papa.parse(text, {
    delimiter,
    skipEmptyLines: true,
    step: (result) => {
      const problem = problemOf(result.errors)
      if (problem && !error) error = `Row ${seen + 1}: ${problem.message}`
      seen++
      width = Math.max(width, result.data.length)
      used = result.meta.delimiter
      if (names === null) names = result.data
      else onRow(result.data, count++, start)
      start = result.meta.cursor
    },
  })
  return { columns: columnsOf(names ?? [], width, header), count, error, delimiter: used }
}
