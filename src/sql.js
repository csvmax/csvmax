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
 * have a time, times as HH:mm:ss, durations as seconds, ratings as their number of stars, checkboxes as 1 or 0
 * (a blank checkbox is 0). A blank cell, or one
 * the type can't read, is NULL, so SUM, AVG, MIN and MAX skip it and no
 * comparison matches it. Untyped columns: the text, number-like as a number
 * and a percentage as its digits (12.5% is 12.5), as formulas read them.
 */
function value(text, type) {
  if (!type) return cellValue(text)
  // A blank checkbox is unchecked: 0, not NULL.
  if (type.type === 'checkbox' && !String(text ?? '').trim()) return 0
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
  // Filter on a numeric column, preferably not a running id; not one of only 1 and 0 (a Checkbox column).
  const flags = (vs) => vs.every((v) => v === 0 || v === 1)
  const numbers = names.filter((name) => numeric(values(name)) && !flags(values(name)))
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
const db = new alasql.Database('csvmax')
db.exec('CREATE TABLE data')

const hasInto = (node) =>
  node && typeof node === 'object' && Object.entries(node).some(([k, v]) => (k === 'into' && v) || hasInto(v))
// SELECT (with UNION, WITH, subqueries) only, and never SELECT … INTO, which writes tables or files.
const readOnly = (s) => (s instanceof alasql.yy.Select || s instanceof alasql.yy.WithSelect) && !hasInto(s)

/*
 * A saved report comes with a file, so it may be someone else's: what it may do is checked before it runs.
 * AlaSQL compiles a query to JavaScript, and much of its SQL reaches outside the query: ``…`` is JavaScript,
 * @{…} / @[…] JSON literals and names with a backslash or line break end up as code, a -> b reads any property
 * (a->constructor…), FROM CSV('https://…'), JSON(…), FILE(…), HTML(…) and the like fetch addresses or read the
 * page, @x and ? read variables and parameters. So only these node types, functions and tables may appear;
 * anything else is refused with a message, nothing of it run.
 */
const yy = alasql.yy
const NODES = [
  yy.Select, yy.WithSelect, yy.Column, yy.Table, yy.Join, yy.Apply, yy.Op, yy.UniOp, yy.NumValue, yy.StringValue,
  yy.LogicValue, yy.NullValue, yy.ExistsValue, yy.CaseValue, yy.FuncValue, yy.AggrValue, yy.OrderExpression,
  yy.GroupExpression, yy.Expression, yy.Convert, yy.Over, yy.ArrayValue, yy.DomainValueValue,
]
const AGGREGATES = new Set(['SUM', 'COUNT', 'MIN', 'MAX', 'AVG', 'FIRST', 'LAST', 'AGGR', 'ARRAY', 'TOTAL', 'REDUCE'])
// AlaSQL's functions, as their own names (never constructor, valueOf… that every object has), less those that
// read its databases or merge objects.
const own = (o) => Object.keys(o).map((k) => k.toUpperCase())
const FUNCTIONS = new Set([...own(alasql.stdlib), ...own(alasql.stdfn), ...own(alasql.fn)].filter((f) => !['OBJECT_ID', 'EXTEND', 'CLONEDEEP'].includes(f)))
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
// What a name may not hold: AlaSQL writes names into the code it compiles without escaping these.
const BAD_NAME = /[\\\r\n\u2028\u2029]/
const BAD_TABLE = /[\\\r\n\u2028\u2029"'`]/
const what = (n) => n?.constructor?.name ?? typeof n

/**
 * Throws, saying what, when the statements use something a report may not (see above). tables: the names FROM may
 * use; without data among them they are a base's tables (see run). base: a base table's own report's base tables,
 * [{ name, path }], which it can't read by name (see run).
 */
function checkSafe(statements, tables, known = tables, base = []) {
  const all = [...nodes(statements)]
  const allowed = new Set(tables)
  for (const n of all) if (n instanceof yy.WithSelect) for (const w of n.withs ?? []) allowed.add(w.name)
  const tableName = (name, kind = 'table') => {
    if (typeof name !== 'string') return
    if (BAD_TABLE.test(name) || name in Object.prototype)
      throw new Error(`A ${kind} name can't be ${JSON.stringify(name)}: use letters, digits and spaces.`)
  }
  const source = (s, where) => {
    if (s instanceof yy.Select) return tableName(s.as, 'subquery')
    if (!(s instanceof yy.Table) || s.databaseid || !allowed.has(s.tableid)) {
      const shown = s instanceof yy.Table ? (s.databaseid ? `${s.databaseid}.` : '') + s.tableid : s instanceof yy.FuncValue ? `${s.funcid}(…)` : 'that'
      const other = s instanceof yy.Table && !s.databaseid && base.find((t) => t.name === s.tableid)
      if (other)
        throw new Error(
          `${other.name} is a table of this base: base table names work in the base's own SQL reports (base menu → SQL reports). Here, name its file instead: [${other.path}] reads the saved file.`
        )
      throw new Error(
        tables.includes('data')
          ? `${where} can only read data, a server file in brackets ([sales/2026.csv]) or a WITH table, not ${shown}.`
          : `${where} can only read the base's tables (${known.map((t) => `[${t}]`).join(', ') || 'none yet'}), a server file in brackets or a WITH table, not ${shown}. Table names are case-sensitive.`
      )
    }
    tableName(s.as)
  }
  for (const n of all) {
    const proto = Object.getPrototypeOf(n)
    if (proto !== Object.prototype && proto !== Array.prototype && proto !== null && !NODES.some((C) => n instanceof C)) {
      if (n instanceof yy.JavaScript) throw new Error('JavaScript in a query (``…``) can’t run here.')
      if (n instanceof yy.Json) throw new Error('JSON values (@{…}, @[…]) can’t be used here.')
      if (n instanceof yy.VarValue || n instanceof yy.ParamValue) throw new Error('Variables and parameters (@x, $x, ?) can’t be used here.')
      throw new Error(`This query uses something reports can’t run (${what(n)}).`)
    }
    for (const [k, v] of Object.entries(n)) {
      if (typeof v !== 'string' || (n instanceof yy.StringValue && k === 'value')) continue
      if (BAD_NAME.test(v)) throw new Error('A name in a query can’t hold a backslash or a line break.')
    }
    if (n instanceof yy.Select) {
      for (const s of n.from ?? []) source(s, 'FROM')
      for (const j of n.joins ?? []) {
        if (j.select) tableName(j.as, 'subquery')
        else if (j.table) source(j.table, 'JOIN')
        else source(j.func ?? j.param ?? j.variable ?? j.json, 'JOIN')
        tableName(j.as)
      }
    }
    if (n instanceof yy.Apply) tableName(n.as)
    if (n instanceof yy.Column) tableName(n.tableid)
    if (n instanceof yy.Table) tableName(n.tableid)
    if (n instanceof yy.Op && (n.op === '->' || n.op === '!')) throw new Error(`The ${n.op} operator can’t be used here.`)
    if (n instanceof yy.UniOp && n.op === '#') throw new Error('The # operator can’t be used here.')
    if (n instanceof yy.FuncValue) {
      if (n.newid) throw new Error('NEW can’t be used here.')
      if (typeof n.funcid !== 'string' || !FUNCTIONS.has(n.funcid.toUpperCase()))
        throw new Error(`There is no function ${String(n.funcid).toUpperCase()}() here.`)
    }
    if (n instanceof yy.AggrValue) {
      const id = n.aggregatorid
      if (!AGGREGATES.has(id) || (id === 'REDUCE' && !(typeof n.funcid === 'string' && hasOwn(alasql.aggr, n.funcid))))
        throw new Error(`There is no function ${String(n.funcid ?? id).toUpperCase()}() here.`)
    }
  }
}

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

/** The tables a query reads (FROM and JOIN), as it names them; none when it can't be parsed. */
export function tableNames(query) {
  try {
    return [...new Set([...nodes(alasql.parse(query).statements)].filter((n) => n instanceof yy.Table && typeof n.tableid === 'string').map((n) => n.tableid))]
  } catch {
    return []
  }
}

/**
 * Run a query over the rows, whose columns are names. tables are more tables it may use, [{ table, names, rows }]
 * (server files, see sqlfiles.js; a base's tables, by their names), there for this run only. With data false there is
 * no data table: a base's report reads only its tables, known being all of their names (for messages). base: for a
 * base table's own report, the base's tables, [{ name, path }]: it reads only data, and a query naming one of them
 * is told where that works. Throws with AlaSQL's message on a bad query.
 */
export function run(query, rows, names = [], tables = [], { data = true, known = [], base = [] } = {}) {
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
  if (last < 0) throw new Error(`Type a query, e.g. SELECT * FROM ${data ? 'data' : known[0] ? `[${known[0]}]` : '[Table]'}`)
  if (!statements.filter(Boolean).every(readOnly)) throw new Error('Only SELECT queries can run here; the file is read-only.')
  checkSafe(statements, [...(data ? ['data'] : []), ...tables.map((t) => t.table)], known, base)
  checkColumns(statements, names, tables.flatMap((t) => t.names))
  useOwnMinMax(statements)
  db.tables.data.data = rows
  // AlaSQL keeps the indexes it builds for a JOIN or WHERE x = … on the table and reuses them while the
  // table isn't marked changed, which setting its rows doesn't do: a later run would join the rows of an
  // earlier one (before an edit, or another file's).
  db.tables.data.indices = {}
  for (const t of tables) {
    db.exec(`CREATE TABLE [${t.table}]`)
    db.tables[t.table].data = t.rows
  }
  try {
    const start = performance.now()
    // Each statement's result; the last one shows.
    const result = alasql.drun(db.databaseid, ast)
    const ms = performance.now() - start
    return { ...grid(result.at(-1)), ms }
  } finally {
    for (const t of tables) db.exec(`DROP TABLE IF EXISTS [${t.table}]`)
  }
}
