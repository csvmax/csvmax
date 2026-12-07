// csvmax on the server: SQL over a space's CSV and CSVY files, the csvmax app's SQL reports and formula
// columns as an API.
// The Worker loads this module only for csvmax requests (a dynamic import), so others don't pay for
// AlaSQL, Jexl and Formula.js. It never writes: files are only read, through readFile.

import Papa from 'papaparse'
import { quote, run, QueryError } from './sql.js'
import { FileError, mainTable, withFiles } from './tables.js'

export { FileError, QueryError }

/** What a request asks for: a file, and a query or the title of one of its saved reports, or neither to describe it. */

// What a column's values are in a query, by its type.
const SQL_KIND = {
  number: 'number',
  currency: 'number',
  percent: 'number (12.5% is 12.5)',
  duration: 'number of seconds',
  date: "text 'YYYY-MM-DD'",
  datetime: "text 'YYYY-MM-DD HH:mm:ss'",
  time: "text 'HH:mm:ss'",
  rating: 'number of stars',
  checkbox: 'number: 1 checked, 0 unchecked (a blank cell too)',
}
const sqlKind = (c) => (c.format ? SQL_KIND[c.format.type] : 'text (number-like cells are numbers)')

function check(input) {
  const { file, query, report } = input
  if (typeof file !== 'string' || !file.trim()) throw new FileError(400, '"file" must be the path of a .csv or .csvy file, e.g. "books.csvy"')
  if (query !== undefined && report !== undefined) throw new FileError(400, 'Pass either "query" or "report", not both')
  if (query !== undefined && typeof query !== 'string') throw new FileError(400, '"query" must be a string, e.g. "SELECT * FROM data"')
  if (report !== undefined && typeof report !== 'string') throw new FileError(400, '"report" must be the title of one of the file’s saved reports')
  return { file: file.trim().replace(/^\//, ''), query: query ?? null, report: report ?? null }
}

/** Runs a query, or a saved report, over a file; with neither, describes the file. Throws FileError or QueryError. */
export async function execute(readFile, input) {
  const { file, query, report } = check(input)
  const main = await mainTable(readFile, file)
  if (query === null && report === null) {
    return {
      file,
      rows: main.rows.length,
      columns: main.info.map((c) => ({ ...c, sql: sqlKind(c), ...(quote(c.name) !== c.name ? { ref: quote(c.name) } : {}) })),
      reports: main.reports,
      ...(main.formulaErrors.length ? { formulaErrors: main.formulaErrors } : {}),
    }
  }
  let sql = query
  if (report !== null) {
    const found = main.reports.find((r) => r.title === report) ?? main.reports.find((r) => r.title.toLowerCase() === report.toLowerCase())
    if (!found) {
      const titles = main.reports.map((r) => JSON.stringify(r.title)).join(', ')
      throw new FileError(404, `${file} has no report titled ${JSON.stringify(report)}. ${titles ? `Its reports are ${titles}.` : 'It has no saved reports.'}`)
    }
    sql = found.query
  }
  const prepared = await withFiles(readFile, main, sql)
  return run(prepared.query, main.rows, main.names, prepared.tables)
}

/** A value as one cell of CSV: dates as ISO 8601, lists and objects as JSON, NULL and non-finite numbers empty. */
function csvCell(v) {
  if (v == null) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString()
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/** A result as CSV text: a header row, then one row per result row. */
export const toCsv = (result) => Papa.unparse([result.columns, ...result.rows.map((r) => r.map(csvCell))]) + '\n'

/** How many rows and characters an MCP result shows at most. */
const MCP_ROWS = 200
const MCP_CHARS = 40_000

/** A result for an agent: compact JSON, cut to MCP_ROWS rows or MCP_CHARS characters with a note saying so. */
export function forAgent(result) {
  if (!('rows' in result && Array.isArray(result.rows))) return JSON.stringify(result)
  const { columns, rows } = result
  const shown = []
  let size = 0
  for (const row of rows) {
    const text = JSON.stringify(row)
    if (shown.length >= MCP_ROWS || size + text.length > MCP_CHARS) break
    shown.push(text)
    size += text.length + 1
  }
  const head = `{"columns":${JSON.stringify(columns)},"rowCount":${rows.length},"rows":[`
  const note =
    shown.length < rows.length
      ? `,"truncated":true,"note":"Showing the first ${shown.length} of ${rows.length} rows. Narrow the query (WHERE, GROUP BY, LIMIT ${shown.length} OFFSET ${shown.length}) to see the rest."`
      : ''
  return `${head}${shown.join(',')}]${note}}`
}
