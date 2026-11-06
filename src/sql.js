// Run SQL: AlaSQL over the parsed file, and the SQL editor. Loaded the first
// time the dialog opens, so the main bundle doesn't carry a SQL engine.

import alasql from 'alasql'
import { sql, StandardSQL } from '@codemirror/lang-sql'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { Prec } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { createEditor } from './editor.js'
import { cellValue, columnNames } from './csv.js'
import { kindOf, read } from './types.js'

const highlight = HighlightStyle.define([
  { tag: tags.keyword, color: 'color-mix(in srgb, var(--blue) 70%, var(--ink))', fontWeight: '600' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--red)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--muted-2)', fontWeight: '600' },
  { tag: [tags.lineComment, tags.blockComment], color: 'var(--muted)', fontStyle: 'italic' },
])

/** The SQL editor: the Text tab's editor with SQL highlighting, and ⌘Enter to run. */
export function createSqlEditor(parent, { doc, onChange, onRun }) {
  return createEditor(parent, {
    doc,
    label: 'SQL query',
    placeholder: 'SELECT * FROM data',
    onChange,
    extensions: [
      sql({ dialect: StandardSQL }),
      syntaxHighlighting(highlight),
      Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => (onRun(), true), preventDefault: true }])),
    ],
  })
}

export { columnNames }

const iso = (ms) => new Date(ms).toISOString()
const clock = (sec) => iso(sec * 1000).slice(11, 19)

/**
 * A cell as a query sees it. In a typed column (types.js) its value, in a form
 * AlaSQL compares and orders right: amounts and percents as numbers ($1,234.50
 * is 1234.5, 12.5% is 12.5, as in formulas), dates as YYYY-MM-DD, with HH:mm:ss after when they
 * have a time, times as HH:mm:ss, durations as seconds. A blank cell, or one
 * the type can't read, is NULL, so SUM, AVG, MIN and MAX skip it and no
 * comparison matches it. Untyped columns: the text, number-like as a number
 * and a percentage as its digits (12.5% is 12.5), as formulas read them.
 */
function value(text, type) {
  if (!type) return cellValue(text)
  const v = read(text, type)
  if (v === null) return null
  switch (kindOf(type)) {
    case 'date':
      return type.type === 'date' ? iso(v).slice(0, 10) : iso(v).slice(0, 19).replace('T', ' ')
    case 'time':
      return clock(v)
    default:
      return v
  }
}

/** Rows as objects keyed by those names, in file order; types[i] is column i's type (types.js) or null. */
export const records = (names, rows, types = []) =>
  rows.map((row) => Object.fromEntries(names.map((name, i) => [name, value(row[i] ?? '', types[i] ?? null)])))

/** A name as it goes in a query: bare when AlaSQL reads it back as that column, else bracketed. */
export function quote(name) {
  try {
    const [select] = alasql.parse(`SELECT ${name} FROM data`).statements
    if (select.columns.length === 1 && select.columns[0].columnid === name && !select.columns[0].tableid)
      return name
  } catch {}
  return name.includes(']') ? `\`${name}\`` : `[${name}]`
}

/** A few queries that make sense for this file: a peek, a count by group, a numeric filter. */
export function examples(names, rows) {
  const queries = ['SELECT * FROM data LIMIT 10']
  if (!names.length) return queries
  const values = (name) => rows.map((r) => r[name]).filter((v) => v !== '' && v !== null)
  const numeric = (vs) => vs.length > 0 && vs.filter((v) => typeof v === 'number').length >= vs.length * 0.8
  // Group by the first column that repeats: a few distinct values, not one per row.
  const group = names.find((name) => {
    const vs = values(name)
    const distinct = new Set(vs).size
    return !numeric(vs) && distinct >= 2 && distinct <= Math.min(30, vs.length / 2)
  })
  // Filter on a numeric column, preferably not a running id.
  const numbers = names.filter((name) => numeric(values(name)))
  const rising = (vs) => vs.every((v, i) => i === 0 || v > vs[i - 1])
  const measure = numbers.find((name) => !rising(values(name).filter((v) => typeof v === 'number'))) ?? numbers[0]

  if (group) {
    const g = quote(group)
    queries.push(`SELECT ${g}, COUNT(*) AS n FROM data GROUP BY ${g} ORDER BY n DESC`)
  }
  if (measure) {
    const m = quote(measure)
    const vs = values(measure).filter((v) => typeof v === 'number').sort((a, b) => a - b)
    const median = Number(vs[Math.floor(vs.length / 2)].toPrecision(2))
    queries.push(`SELECT * FROM data WHERE ${m} > ${median} ORDER BY ${m} DESC`)
    if (group) {
      const g = quote(group)
      queries.push(`SELECT ${g}, SUM(${m}) AS amount FROM data GROUP BY ${g} ORDER BY amount DESC`)
    }
  }
  return queries
}

// One database, one table, data, and the server files a query names while it runs. Only SELECTs reach it, so nothing
// but run() ever changes the tables.
const db = new alasql.Database('csvhaus')
db.exec('CREATE TABLE data')

const hasInto = (node) =>
  node && typeof node === 'object' && Object.entries(node).some(([k, v]) => (k === 'into' && v) || hasInto(v))
// SELECT (with UNION, WITH, subqueries) only, and never SELECT … INTO, which writes tables or files.
const readOnly = (s) => (s instanceof alasql.yy.Select || s instanceof alasql.yy.WithSelect) && !hasInto(s)

const cell = (v) =>
  v == null ? '' : typeof v === 'number' || typeof v === 'string' ? v : v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v)

/** A query result as a grid: { columns: string[], rows: any[][] }. */
function grid(result) {
  const list = Array.isArray(result) ? result : [{ value: result }]
  const plain = (r) => r && typeof r === 'object' && !Array.isArray(r) && !(r instanceof Date)
  if (list.every(Array.isArray)) {
    const width = list.reduce((n, r) => Math.max(n, r.length), 0)
    return { columns: Array.from({ length: width }, (_, i) => String(i)), rows: list.map((r) => r.map(cell)) }
  }
  if (!list.every(plain)) return { columns: ['value'], rows: list.map((v) => [cell(v)]) }
  const columns = [...new Set(list.flatMap(Object.keys))]
  return { columns, rows: list.map((r) => columns.map((c) => cell(r[c]))) }
}

// MIN and MAX, for AlaSQL's own skip text, so dates (ISO text here) had none. These order any
// values: numbers by size, text (dates included) in character order, numbers before text; NULLs are skipped.
const order = (a, b) => (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === 'number' ? -1 : 1)
const extreme = (better) => (v, s, stage) => {
  if (stage === 1) return v ?? null
  if (stage === 2) return v == null ? s : s == null || better(order(v, s)) ? v : s
  return s
}
alasql.aggr.MIN = extreme((d) => d < 0)
alasql.aggr.MAX = extreme((d) => d > 0)

/** Every node of a parsed query, depth first. */
function* nodes(node, seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) return
  seen.add(node)
  yield node
  for (const v of Object.values(node)) yield* nodes(v, seen)
}

/**
 * Point MIN(x) and MAX(x) at the aggregates above: AlaSQL runs a custom aggregate as REDUCE, and its
 * result column keeps the name MIN(x). MIN(a, b) is a function, and OVER (…) a window: both are left.
 */
function useOwnMinMax(statements) {
  for (const n of nodes(statements)) {
    if (n instanceof alasql.yy.AggrValue && (n.aggregatorid === 'MIN' || n.aggregatorid === 'MAX') && !n.over) {
      n.funcid = n.aggregatorid
      n.aggregatorid = 'REDUCE'
    }
  }
}

/**
 * AlaSQL reads a column that isn't there as empty. Say so instead: a name the query uses that is
 * no column of data and no alias (AS) given anywhere in the query is a mistake. Names are case-sensitive.
 */
function checkColumns(statements, names, others = []) {
  const known = new Set([...names, ...others])
  const all = [...nodes(statements)]
  for (const n of all) if (typeof n.as === 'string') known.add(n.as)
  for (const n of all) {
    if (!(n instanceof alasql.yy.Column) || n.columnid === '*' || typeof n.columnid !== 'string' || known.has(n.columnid)) continue
    const lower = n.columnid.toLowerCase()
    const near = names.find((name) => name.toLowerCase() === lower)
    throw new Error(
      `No column named ${quote(n.columnid)}.${near ? ` Did you mean ${quote(near)}?` : ''} Columns are ${names.map(quote).join(', ') || 'none'}.`
    )
  }
}

/**
 * Run a query over the rows, whose columns are names. tables are more tables it may use, [{ table, names, rows }]
 * (server files, see sqlfiles.js), there for this run only. Throws with AlaSQL's message on a bad query.
 */
export function run(query, rows, names = [], tables = []) {
  let ast
  try {
    ast = alasql.parse(query)
  } catch (e) {
    // The parser lists every token it would have taken; the caret line says enough.
    throw new Error(
      String(e.message).replace(/Expecting .*, got '(.+)'$/s, (_, got) =>
        got === 'EOF' ? 'The query ends too soon.' : `Unexpected ${got}.`
      )
    )
  }
  const { statements } = ast
  // A blank query, a lone comment or a stray ; parse to empty statements.
  const last = statements.findLastIndex(Boolean)
  if (last < 0) throw new Error('Type a query, e.g. SELECT * FROM data')
  if (!statements.filter(Boolean).every(readOnly)) throw new Error('Only SELECT queries can run here; the file is read-only.')
  checkColumns(statements, names, tables.flatMap((t) => t.names))
  useOwnMinMax(statements)
  db.tables.data.data = rows
  // AlaSQL keeps the indexes it builds for a JOIN or WHERE x = … on the table and reuses them while the
  // table isn't marked changed, which setting its rows doesn't do: a later run would join the rows of an
  // earlier one (before an edit, or another file's).
  db.tables.data.indices = {}
  for (const t of tables) {
    db.exec(`CREATE TABLE ${t.table}`)
    db.tables[t.table].data = t.rows
  }
  try {
    const start = performance.now()
    // Each statement's result; the last one shows.
    const result = alasql.drun(db.databaseid, ast)
    const ms = performance.now() - start
    return { ...grid(result.at(-1)), ms }
  } finally {
    for (const t of tables) db.exec(`DROP TABLE IF EXISTS ${t.table}`)
  }
}
