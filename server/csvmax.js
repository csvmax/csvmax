// Highland's csvmax module over a store: a table's or a base's metadata and SQL over CSV and CSVY files (server/sql/),
// for the MCP's table_metadata, base_metadata and sql_query (mcp.js) and the HTTP API's GET <file>?meta and POST
// /csvmax/query (api.js), which load it only when asked. keyOf(path) is the caller's check of a path from a request:
// a key (one leading "/" dropped), or a Refused. It only reads files.
import { Refused, isText, encEntry } from './api.js'

const SQL_MAX = 5 * 1024 * 1024
const META_MAX = 25 * 1024 * 1024
const BASE_MAX = 1024 * 1024

export const ENCRYPTED_APPS_NOTE =
  'This base is encrypted: its apps are inside its encrypted content, so no tool here can add, change or list ' +
  'them, and writing this file would break the base. To add an app, give the user its complete HTML to paste in ' +
  "csvmax, in the base's menu → Apps → New app…"

const bytesOf = async (body) => (body instanceof Uint8Array ? body : new Uint8Array(await new Response(body).arrayBuffer()))

async function file(store, key) {
  const f = await store.get(key)
  if (!f) throw new Refused(404, `No such object: ${key}`)
  return { ...f, bytes: await bytesOf(f.body) }
}

/** A CSV or CSVY file's metadata (Highland's table_metadata and ?meta): its columns, rows, reports and, with rows, a sample. */
export async function tableMeta(store, key, rows) {
  const tables = await import('./sql/tables.js')
  if (!tables.isTableFile(key)) {
    if (/\.base\.enc$/i.test(key)) throw new Refused(400, `${key} is an encrypted csvmax base: its tables are encrypted in the csvmax app and this server can’t read them. Use base_metadata for its name and icon.`)
    throw new Refused(400, `${key} isn’t a .csv or .csvy file${/\.base\.ya?ml$/i.test(key) ? '; use base_metadata for a base file' : ''}`)
  }
  const f = await file(store, key)
  if (f.bytes.length > META_MAX) throw new Refused(413, `${key} is ${f.bytes.length} bytes; table metadata reads files up to ${META_MAX}.`)
  if (!isText(f.bytes)) throw new Refused(400, `${key} isn’t a text file, so it can’t be read as CSV.`)
  return { path: key, size: f.bytes.length, version: f.etag, ...tables.describeTable(key, new TextDecoder().decode(f.bytes), rows) }
}

/** A base file's metadata (Highland's base_metadata and ?meta): its keys and each table's metadata; an encrypted one's header. */
export async function baseMeta(store, key, rows, keyOf, { note = false } = {}) {
  if (/\.base\.enc$/i.test(key)) {
    const f = await file(store, key)
    const head = encEntry({}, f.bytes)
    if (head.error) throw new Refused(422, `Couldn’t read ${key}: ${head.error}`)
    return { path: key, size: f.bytes.length, version: f.etag, encrypted: true, ...head, ...(note && { note: ENCRYPTED_APPS_NOTE }) }
  }
  if (!/\.base\.ya?ml$/i.test(key)) throw new Refused(400, `${key} isn’t a base file (*.base.yaml or *.base.enc)${/\.csvy?$/i.test(key) ? '; use table_metadata for a table file' : ''}`)
  const f = await file(store, key)
  if (f.bytes.length > BASE_MAX) throw new Refused(413, `${key} is ${f.bytes.length} bytes; base files are read up to ${BASE_MAX}.`)
  if (!isText(f.bytes)) throw new Refused(400, `${key} isn’t a text file, so it can’t be read as YAML.`)
  const { load } = await import('js-yaml')
  let doc
  try {
    doc = load(new TextDecoder().decode(f.bytes))
  } catch (e) {
    throw new Refused(422, `Couldn’t read ${key}: ${e.reason ?? e.message}`)
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Refused(422, `Couldn’t read ${key}: it isn’t a YAML mapping`)
  const { tables: listed, ...base } = doc
  const tables = []
  // One at a time, so at most one table's text is in memory.
  for (const entry of Array.isArray(listed) ? listed : []) {
    const given = typeof entry === 'string' ? entry : typeof entry?.path === 'string' ? entry.path : ''
    const path = given.trim().replace(/^\/+|\/+$/g, '')
    const named = typeof entry?.name === 'string' ? entry.name.trim() : ''
    const name = named || path.split('/').at(-1).replace(/\.csvy?$/i, '')
    try {
      if (!path) throw new Refused(400, 'The entry has no path')
      tables.push({ name, ...(await tableMeta(store, await keyOf(path), rows)) })
    } catch (e) {
      tables.push({ name, path, error: e.message })
    }
  }
  return { path: key, size: f.bytes.length, version: f.etag, base, tables }
}

/**
 * A query, or a saved report, over a file ({ file, query?, report? }); with neither, the file described. Throws the
 * SQL module's FileError (with a status) or QueryError, or a Refused for a path the server refuses.
 */
export async function query(store, { file: main, query: sql, report }, keyOf) {
  const mod = await import('./sql/index.js')
  // A binary or a file over SQL_MAX is an error; a missing file is null (404).
  const readText = async (path) => {
    const key = await keyOf(path)
    const f = await store.get(key)
    if (!f) return null
    const bytes = await bytesOf(f.body)
    if (bytes.length > SQL_MAX) throw new Refused(413, `${key} is ${bytes.length} bytes; csvmax reads files up to ${SQL_MAX}`)
    if (!isText(bytes)) throw new Refused(400, `${key} isn’t a text file, so it can’t be read as CSV`)
    return new TextDecoder().decode(bytes)
  }
  return { mod, result: await mod.execute(readText, { file: main, query: sql, report }) }
}
