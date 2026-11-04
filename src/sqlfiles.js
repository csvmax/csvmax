// Other CSV and CSVY files on the connected server, in SQL reports: a query names one by its path from the
// server root, in brackets after FROM or JOIN (SELECT * FROM data d JOIN [sales/2026.csv] s ON d.id = s.id).
// Before each run every such file is downloaded again (nothing is cached), parsed, typed and handed to the
// query as a table of its own, under a plain name the query is rewritten to use. Files are only read.
// Loaded with sql.js.

import { DELIMITERS, parse } from './csv.js'
import { splitFrontMatter, fromMeta, readYaml, migrateColumns } from './csvy.js'
import { columnTypes, suggest } from './types.js'
import { columnNames, records, quote } from './sql.js'
import * as server from './server.js'

// String literals and comments are skipped whole, so a bracket inside them is left alone; then a bracketed
// name after FROM or JOIN.
const TOKENS = /'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\/|\b(FROM|JOIN)(\s+)\[([^\]]*)\]/gi
const keyOf = (name) => name.trim().replace(/^\/+/, '')
const isFile = (name) => /\.csvy?$/i.test(name.trim())

/** The server files a query names, as keys from the server root, each once, in the order they appear. */
export function fileKeys(query) {
  const keys = []
  for (const m of query.matchAll(TOKENS)) if (m[1] && isFile(m[3]) && !keys.includes(keyOf(m[3]))) keys.push(keyOf(m[3]))
  return keys
}

/** The query with each [file] after FROM or JOIN replaced by its table's name; tables maps keys to names. */
const rewrite = (query, tables) =>
  query.replace(TOKENS, (m, word, gap, name) => (word && isFile(name) ? `${word}${gap}${tables.get(keyOf(name))}` : m))

// Detection reads this many cells per column, spread over the file, as Review suggestions does.
const SAMPLE = 400
const DETECTED = new Set(['number', 'currency', 'percent', 'date', 'datetime', 'time'])

/**
 * A plain CSV file's types, found the way Review suggestions finds them: number-like columns (amounts and
 * percents too) and columns that clearly hold dates, dates with times or times. A column whose cells another
 * format reads differently (03/04/2026) stays text.
 */
function detectTypes(columns, rows) {
  const step = Math.max(1, rows.length / SAMPLE)
  const sample = []
  for (let i = 0; i < rows.length; i += step) sample.push(rows[Math.floor(i)])
  return columns.map((_, c) => {
    const found = suggest(sample.map((r) => r[c] ?? '').filter((t) => t.trim()))
    return found && !found.ambiguous && DETECTED.has(found.field.type) ? found.field : null
  })
}

/** A downloaded file as a table: { names, rows } as a query sees it. Throws with what is wrong. */
async function tableOf(key, text) {
  text = text.replace(/^\uFEFF/, '')
  const front = splitFrontMatter(text)
  let saved = null
  if (front) {
    try {
      saved = fromMeta(await readYaml(front.yaml))
    } catch {
      throw new Error(`Couldn’t read ${key}: its YAML front matter can’t be read.`)
    }
  }
  const settings = saved?.settings ?? {}
  const delimiter = DELIMITERS.some((d) => d.value && d.value === settings.delimiter) ? settings.delimiter : ''
  const parsed = parse(front ? front.csv : text, { header: settings.header !== false, delimiter })
  if (parsed.error) throw new Error(`Couldn’t read ${key}: ${parsed.error}.`)
  const width = parsed.columns.length
  const rows = parsed.rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''))
  // A CSVY file's own types, as the open file's are applied; formula columns aren't in the text, so they aren't here.
  const types = saved ? columnTypes(parsed.columns, migrateColumns(saved.view.columns).types ?? []) : detectTypes(parsed.columns, rows)
  const names = columnNames(parsed.columns)
  return { names, rows: records(names, rows, types) }
}

/** Download a file and read it as a table. */
async function download(key) {
  if (!server.connection.value) throw new Error(`Connect to your server to use ${key}`)
  let text
  try {
    text = await server.readFile(key)
  } catch (e) {
    throw new Error(e.status === 404 ? `File not found on server: ${key}` : `Couldn’t download ${key}: ${e.message}.`)
  }
  return tableOf(key, text)
}

/**
 * The query ready to run: { query, tables } with the files it names read as tables ([{ table, names, rows }],
 * for sql.js run) and the query rewritten to use them. open is the open file, { key, names, rows }: naming it
 * uses it as it is here, unsaved edits and formula columns too. onRead(key) is called before each download.
 */
export async function withFiles(query, open, onRead = () => {}) {
  const keys = fileKeys(query)
  if (!keys.length) return { query, tables: [] }
  const tables = await Promise.all(
    keys.map(async (key, i) => {
      const table = `file${i + 1}`
      if (open.key && key === open.key) return { table, names: open.names, rows: open.rows }
      onRead(key)
      return { table, ...(await download(key)) }
    })
  )
  return { query: rewrite(query, new Map(keys.map((key, i) => [key, tables[i].table]))), tables }
}

/**
 * An example joining the open file with another server file: on a column both have (same name, any case),
 * else on their first columns. Reads at most a few small files to find one; null when there is none.
 */
export async function joinExample(names, keys) {
  const files = keys.slice(0, 3)
  let first = null
  for (const key of files) {
    let other
    try {
      other = await download(key)
    } catch {
      continue
    }
    if (!other.names.length || !names.length) continue
    first ??= { key, on: [names[0], other.names[0]] }
    const shared = names.find((n) => other.names.some((o) => o.toLowerCase() === n.toLowerCase()))
    if (shared) return joinQuery(key, [shared, other.names.find((o) => o.toLowerCase() === shared.toLowerCase())])
  }
  return first && joinQuery(first.key, first.on)
}

const joinQuery = (key, [a, b]) => `SELECT * FROM data d JOIN [${key}] f ON d.${quote(a)} = f.${quote(b)} LIMIT 10`
