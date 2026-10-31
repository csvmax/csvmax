// Run SQL: AlaSQL over the parsed file, and the SQL editor. Loaded the first
// time the dialog opens, so the main bundle doesn't carry a SQL engine.

import alasql from 'alasql'
import { sql, StandardSQL } from '@codemirror/lang-sql'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { Prec } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { createEditor } from './editor.js'
import { typed } from './csv.js'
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

/** Column names for the query: the headers, with blanks and repeats made unique. */
export function columnNames(columns) {
  const seen = new Set()
  return columns.map((c, i) => {
    let name = c.trim() || `Column ${i + 1}`
    for (let k = 2; seen.has(name); k++) name = `${c.trim() || `Column ${i + 1}`} ${k}`
    seen.add(name)
    return name
  })
}

const iso = (ms) => new Date(ms).toISOString()
const clock = (sec) => iso(sec * 1000).slice(11, 19)

/**
 * A cell as a query sees it. In a typed column (types.js) its value, in a form
 * AlaSQL compares and orders right: amounts and percents as numbers ($1,234.50
 * is 1234.5, 12.5% is 12.5, as in formulas), dates as YYYY-MM-DD, with HH:mm:ss after when they
 * have a time, times as HH:mm:ss, durations as seconds. A blank cell, or one
 * the type can't read, is NULL, so SUM, AVG, MIN and MAX skip it and no
 * comparison matches it. Untyped columns: the text, number-like as a number.
 */
function value(text, type) {
  if (!type) return typed(text)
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

// One database, one table. Only SELECTs reach it, so nothing but run() ever changes the table.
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

/** Run a query over the rows. Throws with AlaSQL's message on a bad query. */
export function run(query, rows) {
  let statements
  try {
    ;({ statements } = alasql.parse(query))
  } catch (e) {
    // The parser lists every token it would have taken; the caret line says enough.
    throw new Error(
      String(e.message).replace(/Expecting .*, got '(.+)'$/s, (_, got) =>
        got === 'EOF' ? 'The query ends too soon.' : `Unexpected ${got}.`
      )
    )
  }
  // A blank query, a lone comment or a stray ; parse to empty statements.
  const last = statements.findLastIndex(Boolean)
  if (last < 0) throw new Error('Type a query, e.g. SELECT * FROM data')
  if (!statements.filter(Boolean).every(readOnly)) throw new Error('Only SELECT queries can run here; the file is read-only.')
  db.tables.data.data = rows
  const start = performance.now()
  const result = db.exec(query)
  const ms = performance.now() - start
  // With several statements AlaSQL returns each one's result; show the last.
  return { ...grid(statements.length > 1 ? result[last] : result), ms }
}
