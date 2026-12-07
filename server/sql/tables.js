// The files a query reads, as tables. Ported from csvmax src/sqlfiles.js (other files named in brackets,
// their types, tableOf) and from how csvmax's table works out formula columns for Run SQL (CsvTable.vue
// refreshFormulas, orderFormulas, recompute, formulaInput, showResult and formulaColumns; App.vue sqlSource).
//
// The main file is the table data. A CSVY file uses its saved header, delimiter and types, and its formula
// columns are worked out before the query runs, after the file's own columns, as their cells show them.
// Other files are named by path from the space root, in brackets after FROM or JOIN:
// SELECT * FROM data d JOIN [sales/2026.csv] s ON d.id = s.id. A joined CSVY file has its saved types and
// no formula columns; a plain CSV file (joined or main) has its types detected from 400 sampled cells.

import { DELIMITERS, cellValue, columnNames, eachRow, parse } from './csv.js'
import { fromMeta, migrateColumns, readYaml, splitFrontMatter } from './csvy.js'
import { columnType, columnTypes, formatValue, kindOf, read, resultValue, suggest } from './types.js'
import { compile, display, FormulaError } from './formula.js'
// Types only: table metadata (describeTable) reads files without loading AlaSQL.

const iso = (ms) => new Date(ms).toISOString()
const clock = (sec) => iso(sec * 1000).slice(11, 19)

/**
 * A cell as a query sees it. In a typed column its value, in a form AlaSQL compares and orders right:
 * amounts and percents as numbers ($1,234.50 is 1234.5, 12.5% is 12.5), dates as YYYY-MM-DD, with
 * HH:mm:ss after when they have a time, times as HH:mm:ss, durations as seconds, ratings as their stars, checkboxes
 * as 1 or 0 (a blank one 0). A blank cell, or one the
 * type can't read, is NULL. Untyped columns: the text, number-like as a number and a percentage as its digits.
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

/** Rows as objects keyed by those names, in file order; types[i] is column i's type or null. */
export const records = (names, rows, types = []) => rows.map((row) => Object.fromEntries(names.map((name, i) => [name, value(row[i] ?? '', types[i] ?? null)])))

/** A file that can't be used, with the HTTP status that says why. */
export class FileError extends Error {
  status
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export const isTableFile = (path) => /\.csvy?$/i.test(path.trim())

/** Reads a file of the space as text; null when there's none. */

// String literals and comments are skipped whole, so a bracket inside them is left alone; then a bracketed
// name after FROM or JOIN.
const TOKENS = /'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\/|\b(FROM|JOIN)(\s+)\[([^\]]*)\]/gi
// One leading "/" is dropped, as for every path in a body; "//x" stays invalid.
const keyOf = (name) => name.trim().replace(/^\//, '')

/** The files a query names, as paths from the space root, each once, in the order they appear. */
export function fileKeys(query) {
  const keys = []
  for (const m of query.matchAll(TOKENS)) if (m[1] && isTableFile(m[3]) && !keys.includes(keyOf(m[3]))) keys.push(keyOf(m[3]))
  return keys
}

/** The query with each [file] after FROM or JOIN replaced by its table's name. */
export const rewrite = (query, tables) =>
  query.replace(TOKENS, (m, word, gap, name) => (word && isTableFile(name) ? `${word}${gap}${tables.get(keyOf(name))}` : m))

// Detection reads this many cells per column, spread over the file, as csvmax's Review suggestions does.
const SAMPLE = 400
const DETECTED = new Set(['number', 'currency', 'percent', 'date', 'datetime', 'time'])

/** Which data rows detection reads: SAMPLE of them, spread evenly over n rows (all of them up to SAMPLE). */
function sampleIndexes(n) {
  const step = Math.max(1, n / SAMPLE)
  const out = []
  for (let i = 0; i < n; i += step) out.push(Math.floor(i))
  return out
}

/** A plain CSV file's types from its sampled rows: number-like columns (amounts and percents too) and clear dates and times. */
function detectFrom(columns, sample) {
  return columns.map((_, c) => {
    const found = suggest(sample.map((r) => r[c] ?? '').filter((t) => t.trim()))
    return found && !found.ambiguous && DETECTED.has(found.field.type) ? found.field : null
  })
}

const detectTypes = (columns, rows) =>
  detectFrom(
    columns,
    sampleIndexes(rows.length).map((i) => rows[i]),
  )

/** A file read: its CSV parsed with its settings, and its saved view if it's CSVY. */

/** A file's text opened: its front matter read (frontMatter is there only when it has one), and its CSV with its settings. */

function open(key, raw) {
  const text = raw.replace(/^\uFEFF/, '')
  const front = splitFrontMatter(text)
  if (!front) return { saved: null, csv: text, settings: { header: true, delimiter: '' } }
  let frontMatter
  try {
    frontMatter = readYaml(front.yaml)
  } catch {
    throw new FileError(422, `Couldn’t read ${key}: its YAML front matter can’t be read.`)
  }
  const saved = fromMeta(frontMatter)
  const settings = saved?.settings ?? { header: undefined, delimiter: undefined }
  const delimiter = DELIMITERS.some((d) => d.value && d.value === settings.delimiter) ? settings.delimiter : ''
  return { saved, frontMatter: frontMatter ?? null, csv: front.csv, settings: { header: settings.header !== false, delimiter } }
}

/** Every row padded to width. */
const padded = (rows, width) => rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''))

async function load(readFile, key) {
  if (!isTableFile(key)) throw new FileError(400, `${key} isn’t a CSV or CSVY file; CSVmax reads .csv and .csvy files.`)
  const raw = await readFile(key)
  if (raw === null) throw new FileError(404, `No such file: ${key}`)
  const { saved, csv, settings } = open(key, raw)
  const parsed = parse(csv, settings)
  if (parsed.error) throw new FileError(422, `Couldn’t read ${key}: ${parsed.error}.`)
  return { key, saved, columns: parsed.columns, rows: padded(parsed.rows, parsed.columns.length) }
}

/** A CSVY file's column entries, checked as csvmax checks a view: [name, entry] with Text columns left out. */
function entriesOf(saved) {
  const types = migrateColumns(saved.view.columns)?.types
  return (Array.isArray(types) ? types : [])
    .filter((c) => Array.isArray(c) && typeof c[0] === 'string')
    .map(([title, c]) => [title, columnType(c)])
    .filter((e) => !!e[1])
}

/** A file that isn't the main one, as a table: its own columns, with saved or detected types. */
async function otherTable(readFile, key, table) {
  const f = await load(readFile, key)
  // A CSVY file's own types; formula columns aren't in the text, so they aren't here.
  const types = f.saved ? columnTypes(f.columns, migrateColumns(f.saved.view.columns).types ?? []) : detectTypes(f.columns, f.rows)
  const names = columnNames(f.columns)
  return { table, key, names, rows: records(names, f.rows, types) }
}

/** One of the main file's columns, in table order. */

/** A column described for a caller: its name in queries, its type, and the formula when it has one. */

/**
 * A cell as a formula sees it: a Number, Currency or Percent cell as its number, a date as a Date (in local
 * time, as Formula.js makes them), a time of day as a fraction of a day, a duration as its seconds. Text, and
 * cells a type can't read, go as text.
 */
function formulaInput(type, text) {
  const kind = kindOf(type)
  if (!kind) return text
  // A checkbox as TRUE or FALSE, a blank one FALSE.
  if (kind === 'checkbox') return String(text ?? '').trim() ? ({ 1: true, 0: false })[read(text, type)] ?? text : false
  const v = read(text, type)
  if (v === null) return text
  if (kind === 'time') return v / 86400
  if (kind !== 'date') return v
  const d = new Date(v)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds())
}

/** A formula's result as its cell shows it: in the column's format when it has one for this kind of result. */
function showResult(value, format) {
  const v = format ? resultValue(value, format) : null
  return v === null ? display(value) : formatValue(v, format)
}

/** The main file as the table data, formula columns worked out. */
export async function mainTable(readFile, key) {
  const f = await load(readFile, key)
  // A plain CSV's types are detected, as when it's joined; a CSVY file's are its own.
  const t = build(f, f.saved ? null : detectTypes(f.columns, f.rows))
  return { key, names: t.names, rows: records(t.names, t.cells, t.types), info: t.info, reports: t.reports, formulaErrors: t.formulaErrors }
}

/**
 * The main file's table: its columns described, and its rows' cells as text with the formula columns' results after
 * them, worked out for f.rows. detected: a plain CSV's detected types (null for a CSVY file, which has its own).
 */
function build(f, detected) {
  const entries = f.saved ? entriesOf(f.saved) : []
  const kinds = new Map(entries.filter(([, e]) => e.type !== 'formula'))
  const typeOf = (c) => {
    if (c.formula) return null
    if (detected) return detected[c.index]
    const e = kinds.get(c.title)
    return e && kindOf(e) ? e : null
  }

  // Formula columns go right of the column they follow, in the order the file lists them.
  const columns = f.columns.map((title, index) => ({ title, index }))
  for (const [name, e] of entries) {
    if (e.type !== 'formula') continue
    const def = { formula: e.formula, format: e.format ?? null, after: e.after ?? null }
    const at = def.after === null ? 0 : columns.findIndex((c) => c.title === def.after) + 1 || columns.length
    columns.splice(at, 0, { title: name, index: -1, formula: { def } })
  }
  const formulas = columns.filter((c) => c.formula)

  const formulaErrors = []
  let results = []
  if (formulas.length) {
    // The columns a formula can name: the file's own, then the formula columns in table order.
    const refs = [...columns.filter((c) => !c.formula), ...formulas]
    const refNames = refs.map((c) => c.title)
    for (const c of formulas) {
      c.formula.compiled = compile(c.formula.def.formula, refNames)
      c.formula.inputs = (c.formula.compiled.refs ?? []).map((i) => refs[i])
    }
    // Each formula after the formula columns it uses; formulas in a circle get an error naming it.
    const order = []
    const state = new Map()
    const visit = (c, path) => {
      if (state.get(c) === 'done') return
      if (state.get(c) === 'visiting') {
        const loop = [...path.slice(path.indexOf(c)), c]
        const error = new FormulaError('#CYCLE!', `Circular reference: ${loop.map((x) => x.title).join(' → ')}`)
        for (const x of loop) {
          x.formula.compiled = { error }
          x.formula.inputs = []
        }
        return
      }
      state.set(c, 'visiting')
      for (const dep of c.formula.inputs) if (dep.formula) visit(dep, [...path, c])
      state.set(c, 'done')
      order.push(c)
    }
    for (const c of formulas) visit(c, [])
    for (const c of formulas) if (c.formula.compiled.error) formulaErrors.push({ name: c.title, error: c.formula.compiled.error.message })

    const slot = new Map(formulas.map((c, i) => [c, i]))
    const types = new Map(refs.map((c) => [c, typeOf(c)]))
    results = f.rows.map((row) => {
      const values = new Array(formulas.length)
      const texts = new Array(formulas.length)
      for (const c of order) {
        const { compiled, inputs, def } = c.formula
        const value =
          compiled.error ?? compiled.evaluate(inputs.map((x) => (x.formula ? (values[slot.get(x)] ?? null) : formulaInput(types.get(x), row[x.index]))))
        values[slot.get(c)] = value
        // Error cells are blank to a query.
        texts[slot.get(c)] = value instanceof Error ? '' : showResult(value, def.format)
      }
      return texts
    })
  }

  // The file's own columns, then the formula columns in table order, as csvmax's Run SQL has them.
  const titles = [...f.columns, ...formulas.map((c) => c.title)]
  const types = detected ? [...detected, ...formulas.map(() => null)] : columnTypes(titles, entries)
  const width = f.columns.length
  const rows = formulas.length ? f.rows.map((r, i) => [...r, ...results[i]]) : f.rows
  const names = columnNames(titles)
  const info = names.map((name, i) => {
    const formula = i >= width ? formulas[i - width].formula.def : null
    const entry = i < width ? (detected ? detected[i] : (kinds.get(titles[i]) ?? null)) : null
    const type = types[i]
    return {
      name,
      type: formula ? 'formula' : (entry?.type ?? 'text'),
      ...(type ? { format: type } : {}),
      ...(formula ? { formula: formula.formula } : {}),
    }
  })
  const reports = (f.saved?.view.reports ?? [])
    .filter((r) => r && typeof r.title === 'string' && typeof r.query === 'string')
    .map(({ title, query }) => ({ title, query }))
  return { names, cells: rows, types, info, reports, formulaErrors }
}

/** The files a query names, as tables, and the query rewritten to use them. */
export async function withFiles(readFile, main, query) {
  const keys = fileKeys(query)
  const tables = await Promise.all(
    keys.map(async (k, i) => {
      const table = `file${i + 1}`
      // Naming the main file uses it as data has it, formula columns too, as csvmax does for the open file.
      if (k === main.key) return { table, key: k, names: main.names, rows: main.rows }
      return otherTable(readFile, k, table)
    }),
  )
  return { query: rewrite(query, new Map(keys.map((k, i) => [k, tables[i].table]))), tables }
}

/** What table metadata says of a file: its front matter, its columns as csvmax types them, its row count and, if asked, its first rows. */

/**
 * A file described without keeping its rows, so a large file costs only its text in memory: the rows are counted one
 * at a time (eachRow), and only the first sampleRows are kept. The columns are the ones a query has, as mainTable
 * makes them: a CSVY file's saved types and its formula columns (worked out for the sample rows only), or a plain
 * CSV's detected types, from the same sampled rows. Types the csvmax app has but queries read as text (link, serverpath…)
 * keep the app's name. Sample cells are text: as the file has them, and a formula's result as its cell shows it.
 */
export function describeTable(key, raw, sampleRows) {
  const { saved, frontMatter, csv, settings } = open(key, raw)
  const first = []
  const keep = saved ? sampleRows : Math.max(sampleRows, SAMPLE)
  // Where each row starts, for a plain CSV with more rows than detection reads: those rows are parsed again alone.
  const starts = []
  const scan = eachRow(csv, settings, (row, i, start) => {
    if (i < keep) first.push(row)
    else if (!saved) starts[i] = start
  })
  if (scan.error) throw new FileError(422, `Couldn’t read ${key}: ${scan.error}.`)
  let detected = null
  if (!saved) {
    const rowAt = (i) =>
      i < first.length ? first[i] : (parse(csv.slice(starts[i], starts[i + 1] ?? csv.length), { header: false, delimiter: scan.delimiter }).rows[0] ?? [])
    detected = detectFrom(scan.columns, sampleIndexes(scan.count).map(rowAt))
  }
  const t = build({ key, saved, columns: scan.columns, rows: padded(first.slice(0, sampleRows), scan.columns.length) }, detected)
  // Types the app has that queries read as text (link, serverpath…) keep their name, from the saved view.
  const savedType = new Map(saved ? (migrateColumns(saved.view.columns).types ?? []).filter(Array.isArray).map(([n, e]) => [n, e?.type]) : [])
  const typeOf = (c, i) => {
    const named = i < scan.columns.length ? savedType.get(scan.columns[i]) : undefined
    return c.type === 'text' && typeof named === 'string' && named ? named : c.type
  }
  return {
    ...(frontMatter !== undefined ? { frontMatter } : {}),
    columns: t.info.map((c, i) => ({ name: c.name, type: typeOf(c, i), ...(c.formula !== undefined ? { formula: c.formula } : {}) })),
    rows: scan.count,
    ...(sampleRows ? { sample: t.cells.map((cells) => Object.fromEntries(t.names.map((name, i) => [name, cells[i]]))) } : {}),
    ...(t.formulaErrors.length ? { formulaErrors: t.formulaErrors } : {}),
  }
}
