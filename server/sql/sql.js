// Ported from csvmax src/sql.js: AlaSQL over the parsed file. Only SELECTs run, against one database
// whose tables are the request's files, set up and dropped inside one synchronous run, so concurrent
// requests in the same isolate never see each other's rows.

import alasql from 'alasql'

import { NoEvalFunction, clearSloppy } from './noeval.js'

const A = alasql
const yy = A.yy

/** A query that can't run, with what to tell the caller. */
export class QueryError extends Error {}

/** A name as it goes in a query: bare when AlaSQL reads it back as that column, else bracketed. */
export function quote(name) {
  try {
    const [select] = A.parse(`SELECT ${name} FROM data`).statements
    if (select.columns.length === 1 && select.columns[0].columnid === name && !select.columns[0].tableid) return name
  } catch {}
  return name.includes(']') ? `\`${name}\`` : `[${name}]`
}

// One database, one table, data, and the files a query names while it runs.
const db = new A.Database('csvmax')
db.exec('CREATE TABLE data')

const hasInto = (node) => node && typeof node === 'object' && Object.entries(node).some(([k, v]) => (k === 'into' && v) || hasInto(v))
// SELECT (with UNION, WITH, subqueries) only, and never SELECT … INTO, which writes tables or files.
const readOnly = (s) => (s instanceof yy.Select || s instanceof yy.WithSelect) && !hasInto(s)

/** Every node of a parsed query, depth first. */
function* nodes(node, seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) return
  seen.add(node)
  yield node
  for (const v of Object.values(node)) yield* nodes(v, seen)
}

// SQL functions a query may call: AlaSQL's own, by name in any case.
const FUNCTIONS = new Set([...Object.keys(A.stdlib), ...Object.keys(A.stdfn), ...Object.keys(A.fn), ...Object.keys(A.aggr)].map((n) => n.toUpperCase()))
const SOURCES = new Set(Object.keys(A.from).map((n) => n.toUpperCase()))

/**
 * AlaSQL can also run JavaScript (``…``, a->b, a!b, NEW), read and write its variables, take parameters and
 * read URLs and files (FROM CSV(…), JSON(…)…), and name other databases. None of that is a query over the
 * space's files, and in a Worker shared by every space it could reach past them, so it is refused.
 */
function checkSafe(statements) {
  for (const n of nodes(statements)) {
    if (n instanceof yy.JavaScript) throw new QueryError('JavaScript in queries (``…``) isn’t supported.')
    if (n instanceof yy.Op && (n.op === '->' || n.op === '!')) throw new QueryError(`The ${n.op} operator (JavaScript property access) isn’t supported.`)
    if (n instanceof yy.ParamValue) throw new QueryError('Query parameters (?, $1, :name) aren’t supported.')
    if (n instanceof yy.VarValue) throw new QueryError('Variables (@name) aren’t supported.')
    if (n instanceof yy.Table && n.databaseid)
      throw new QueryError(`Tables are data, a [file.csv] or a name the query defines; ${n.databaseid}.${n.tableid} isn’t one.`)
    if (n instanceof yy.FuncValue) {
      const name = String(n.funcid).toUpperCase()
      if (n.newid) throw new QueryError('NEW isn’t supported.')
      if (SOURCES.has(name))
        throw new QueryError(`${n.funcid}(…) reads a URL or file outside the space; name space files in brackets instead: FROM [path/file.csv].`)
      if (!FUNCTIONS.has(name)) throw new QueryError(`Unknown function ${n.funcid}.`)
    }
  }
}

const order = (a, b) => (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === 'number' ? -1 : 1)
// MIN and MAX, for AlaSQL's own skip text, so dates (ISO text here) had none. These order any values:
// numbers by size, text (dates included) in character order, numbers before text; NULLs are skipped.
const extreme = (better) => (v, s, stage) => {
  if (stage === 1) return v ?? null
  if (stage === 2) return v == null ? s : s == null || better(order(v, s)) ? v : s
  return s
}
A.aggr.MIN = extreme((d) => d < 0)
A.aggr.MAX = extreme((d) => d > 0)

/**
 * Point MIN(x) and MAX(x) at the aggregates above: AlaSQL runs a custom aggregate as REDUCE, and its result
 * column keeps the name MIN(x). MIN(a, b) is a function, and OVER (…) a window: both are left.
 */
function useOwnMinMax(statements) {
  for (const n of nodes(statements)) {
    if (n instanceof yy.AggrValue && (n.aggregatorid === 'MIN' || n.aggregatorid === 'MAX') && !n.over) {
      n.funcid = n.aggregatorid
      n.aggregatorid = 'REDUCE'
    }
  }
}

/** A table besides data that the query reads: a file it names in brackets. */

const list = (names) => names.map(quote).join(', ') || 'none'

/**
 * AlaSQL reads a column that isn't there as empty. Say so instead: a name the query uses that is no column
 * of data or of a file it names, and no alias (AS) given anywhere in the query, is a mistake. Names are
 * case-sensitive. The message lists the columns, and the file's columns when it names files.
 */
function checkColumns(statements, names, tables) {
  const allNames = [...names, ...tables.flatMap((t) => t.names)]
  const known = new Set([...names, ...tables.flatMap((t) => t.names)])
  const all = [...nodes(statements)]
  for (const n of all) if (typeof n.as === 'string') known.add(n.as)
  for (const n of all) {
    if (!(n instanceof yy.Column) || n.columnid === '*' || typeof n.columnid !== 'string' || known.has(n.columnid)) continue
    const lower = n.columnid.toLowerCase()
    // A case difference, as csvmax suggests; else a name with spaces that starts with this word (SELECT Unit price
    // reads as Unit, aliased price).
    const near =
      allNames.find((name) => name.toLowerCase() === lower) ??
      allNames.find((name) => quote(name) !== name && name.toLowerCase().startsWith(lower) && /^[^\p{L}\p{N}_$]/u.test(name.slice(lower.length)))
    const others = tables.map((t) => ` [${t.key}] has ${list(t.names)}.`).join('')
    throw new QueryError(`No column named ${quote(n.columnid)}.${near ? ` Did you mean ${quote(near)}?` : ''} Columns are ${list(names)}.${others}`)
  }
}

/** Names that a query must bracket ([Total], [Unit price]) and that this one seems to use bare. */
function bareNames(query, names) {
  const words = new Set(query.toLowerCase().match(/[\p{L}\p{N}_$]+/gu) ?? [])
  return names.filter(
    (name) =>
      quote(name) !== name &&
      name
        .toLowerCase()
        .split(/[^\p{L}\p{N}_$]+/u)
        .filter(Boolean)
        .every((w) => words.has(w)),
  )
}

/**
 * Run a query over the rows of data, whose columns are names, and the files it names (tables). Throws a
 * QueryError with AlaSQL's message, or the csvmax app's, on a bad query.
 */
export function run(query, rows, names, tables = []) {
  let ast
  try {
    ast = A.parse(query)
  } catch (e) {
    // The parser lists every token it would have taken; the caret line says enough.
    let message = String(e.message).replace(/Expecting .*, got '(.+)'$/s, (_, got) => (got === 'EOF' ? 'The query ends too soon.' : `Unexpected ${got}.`))
    const bare = bareNames(query, [...names, ...tables.flatMap((t) => t.names)])
    if (bare.length)
      message += `\nColumn names that are SQL words or have spaces or other characters need brackets: ${[...new Set(bare)].map(quote).join(', ')}.`
    throw new QueryError(message)
  }
  const { statements } = ast
  // A blank query, a lone comment or a stray ; parse to empty statements.
  if (!statements.some(Boolean)) throw new QueryError('Type a query, e.g. SELECT * FROM data')
  if (!statements.filter(Boolean).every(readOnly)) throw new QueryError('Only SELECT queries can run here; the file is read-only.')
  checkSafe(statements)
  checkColumns(statements, names, tables)
  useOwnMinMax(statements)

  // Workers refuse new Function while a request runs; AlaSQL's generated code runs through NoEvalFunction.
  // Everything below is synchronous, so no other request runs while it stands in for Function.
  const RealFunction = globalThis.Function
  globalThis.Function = NoEvalFunction
  db.tables.data.data = rows
  // AlaSQL keeps the indexes it builds for a JOIN or WHERE x = … and reuses them while the table isn't
  // marked changed, which setting its rows doesn't do: a later run would join an earlier one's rows.
  db.tables.data.indices = {}
  try {
    for (const t of tables) {
      db.exec(`CREATE TABLE ${t.table}`)
      db.tables[t.table].data = t.rows
    }
    let result
    try {
      // Each statement's result; the last one shows.
      result = A.drun(db.databaseid, ast)
    } catch (e) {
      throw new QueryError(String(e?.message ?? e))
    }
    return grid(result.at(-1))
  } finally {
    for (const t of tables) db.exec(`DROP TABLE IF EXISTS ${t.table}`)
    db.tables.data.data = []
    db.tables.data.indices = {}
    clearSloppy()
    globalThis.Function = RealFunction
  }
}

/** A query result as a grid: { columns, rows }, values as AlaSQL gave them. */
function grid(result) {
  const list = Array.isArray(result) ? result : [{ value: result }]
  const plain = (r) => r && typeof r === 'object' && !Array.isArray(r) && !(r instanceof Date)
  if (list.every(Array.isArray)) {
    const width = list.reduce((n, r) => Math.max(n, r.length), 0)
    return { columns: Array.from({ length: width }, (_, i) => String(i)), rows: list }
  }
  if (!list.every(plain)) return { columns: ['value'], rows: list.map((v) => [v]) }
  const columns = [...new Set(list.flatMap(Object.keys))]
  return { columns, rows: list.map((r) => columns.map((c) => r[c])) }
}
