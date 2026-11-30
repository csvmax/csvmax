// csvmax's file server (SERVER-API.md) as one fetch-style handler: a Request in, a Response out, Web APIs only, so the
// same code runs in the Cloudflare Worker (worker.js, files in R2), npx csvmax (bin/csvmax.mjs, a folder) and the mock
// server (scripts/mock-server.mjs, memory). What it serves comes from a store (r2.js, folder.js, memory.js):
//
//   list()               every file: [{ key, size, uploaded, thumb? }]
//   get(key)             { body (bytes or a stream), size, uploaded, type? }, or null when there is none
//   put(key, bytes, { expect?, by? })  writes it (over one there): { key, size, uploaded, etag? }; null when expect (an
//                        ETag) isn't the file's now. by: { source, key }, who writes it, for its history
//   taken(to, from)      whether to holds a file other than from (a case-only rename on a case-insensitive disk isn't)
//   move(from, to)       renames or moves it, over one there: { key, size, uploaded }
//   remove(key)          deletes it
//   check(key)           throws a Refused when the store can't hold key (reserved, hidden, ignored…)
//   thumb?(key)          the thumbnail of key's current version: { body, type }, or null
//   putThumb?(key, bytes, type, of)  keeps a thumbnail of key's version uploaded at of: false when key isn't at of now
//   history?(key)        a file's kept versions, newest first: [{ version, size, uploaded }] (a deleted file's too)
//   version?(key, v)     a kept version, as get gives a file, or null
//   restore?(key, v, by) puts a kept version back as the file: { key, size, uploaded }, or null without it
//   meta?                { get(name), put(name, value) }: JSON the server keeps for itself (keys, public links), never
//                        listed as a file; without it there are no named keys and no public links
import { load } from 'js-yaml'

export class Refused extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    this.status = status
    this.extra = extra
  }
}

export const MAX = 10 * 1024 * 1024
// An encrypted base (*.base.enc) is one file holding a base and all its tables: up to 25 MB, as on Highland.
export const MAX_ENC = 25 * 1024 * 1024
// Public pages (servePage, folderPage): the Markdown files they render, and the largest.
const MARKDOWN = /\.(md|markdown)$/i
const MAX_PAGE = 1024 * 1024
// Thumbnails csvmax makes in the browser (320 px WebP; JPEG only where neither the canvas nor csvmax's WebP encoder works) for these images.
export const THUMBABLE = /\.(png|jpe?g|webp|avif|gif|bmp)$/i
const MAX_THUMB = 128 * 1024
const maxFor = (key) => (/\.base\.enc$/i.test(key) ? MAX_ENC : MAX)

const TYPES = {
  md: 'text/markdown', csv: 'text/csv', csvy: 'text/csv', yaml: 'text/yaml', yml: 'text/yaml', json: 'application/json', txt: 'text/plain',
  html: 'text/html', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp', pdf: 'application/pdf',
}
export const isText = (bytes) => {
  try {
    return !new TextDecoder('utf-8', { fatal: true }).decode(bytes).includes('\0')
  } catch {
    return false
  }
}
/** The content type to send a file with, from its extension; one without a known one is text/plain if it is text. */
export function typeOf(key, bytes) {
  const t = TYPES[key.split('.').pop().toLowerCase()]
  if (t) return t.startsWith('text/') || t === 'application/json' ? `${t}; charset=utf-8` : t
  return bytes && isText(bytes) ? 'text/plain; charset=utf-8' : 'application/octet-stream'
}

/** The request's body as bytes, refused over max without reading further. */
async function readBody(request, max) {
  if (Number(request.headers.get('content-length')) > max) throw new Refused(413, `File over ${max / 1024 / 1024} MB`)
  if (!request.body) return new Uint8Array(0)
  const chunks = []
  let size = 0
  for await (const chunk of request.body) {
    size += chunk.length
    if (size > max) throw new Refused(413, `File over ${max / 1024 / 1024} MB`)
    chunks.push(chunk)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}
const bytesOf = async (file) => (file.body instanceof Uint8Array ? file.body : new Uint8Array(await new Response(file.body).arrayBuffer()))

/**
 * What GET /?bases says of an encrypted base (*.base.enc), as Highland does: its readable header (line 1, within the
 * first 4,096 bytes, line break included; a BOM and \r\n are read too) with encrypted: true, or why it can't be read.
 */
export function encEntry(head, body) {
  const cut = body.subarray(0, 4096)
  const nl = cut.indexOf(10)
  if (nl < 0) return { ...head, error: 'No line break in the first 4096 bytes' }
  const line = new TextDecoder().decode(cut.subarray(0, nl)).replace(/^\uFEFF/, '').replace(/\r$/, '')
  let h
  try {
    h = JSON.parse(line)
  } catch {
    return { ...head, error: 'Line 1 is not valid JSON' }
  }
  if (!h || typeof h !== 'object' || Array.isArray(h)) return { ...head, error: 'Line 1 is not a JSON object' }
  if (h.csvmax !== 'encrypted-base') return { ...head, error: 'Missing "csvmax": "encrypted-base"' }
  if (h.v !== 1) return { ...head, error: h.v === undefined ? 'Missing "v"' : `Unknown version: ${JSON.stringify(h.v)}` }
  const entry = { ...head }
  for (const f of ['name', 'icon', 'iconColor', 'background']) if (typeof h[f] === 'string') entry[f] = h[f]
  return entry
}

/** What GET /?bases says of a base file, as Highland does: its size and time, and its fields that the file has or why it can't be read. */
function baseEntry(head, body) {
  if (!body.length) return { ...head, error: 'Empty file' }
  if (body.length > 1024 * 1024) return { ...head, error: 'Over 1 MB' }
  if (!isText(body)) return { ...head, error: 'Not a text file' }
  let raw
  try {
    raw = load(new TextDecoder().decode(body))
  } catch (e) {
    return { ...head, error: `Invalid YAML: ${e.reason ?? e.message} (line ${(e.mark?.line ?? 0) + 1})` }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return { ...head, error: `Not a YAML mapping (it's ${Array.isArray(raw) ? 'a list' : raw === null || raw === undefined ? 'empty' : `a ${typeof raw}`})` }
  // A number or boolean comes back as a string; a list, map or null is left out. tables: how many the list has.
  const entry = { ...head }
  for (const f of ['name', 'icon', 'iconColor', 'background', 'welcome'])
    if (['string', 'number', 'boolean'].includes(typeof raw[f])) entry[f] = String(raw[f])
  if (Array.isArray(raw.tables)) entry.tables = raw.tables.length
  return entry
}

// A short hash for ETags (FNV-1a): no WebCrypto needed, so Node 18 runs it as it is.
const etagOf = (text) => {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return `"${(h >>> 0).toString(16)}-${text.length.toString(16)}"`
}

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)))
// A new key's token: cmx_ and 24 random bytes in base64url (32 characters).
const newToken = () => `cmx_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_')}`
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } })
// Bulk deletes and renames (POST / with {"operations": [...]}, and the single PATCH and DELETE), as Highland's.
export const MAX_OPERATIONS = 1000

/** HTTP status and body for a bulk request (Highland's batchResponse). */
export function batchResponse(outcome) {
  if (!outcome.ran) {
    const statuses = new Set(outcome.failures.map((f) => f.status))
    return {
      status: statuses.size === 1 ? [...statuses][0] : 400,
      body: { error: `${outcome.failures.length} operation(s) failed their checks; nothing was run`, failures: outcome.failures },
    }
  }
  const ok = outcome.results.every((r) => r.status === 200)
  return { status: ok ? 200 : 500, body: ok ? { results: outcome.results } : { error: 'An operation failed partway; see results', results: outcome.results } }
}
/** HTTP status and body for a single delete or rename: that operation's own result (Highland's singleResponse). */
export function singleResponse(outcome) {
  const result = outcome.ran ? outcome.results[0] : (({ index, ...rest }) => rest)(outcome.failures[0])
  return { status: result.status, body: result }
}
/** The fields that name an operation in its result. */
const describe = (op) => {
  const o = op && typeof op === 'object' && !Array.isArray(op) ? op : {}
  return o.op === 'rename' ? { op: o.op, from: o.from, to: o.to } : { op: o.op, path: o.path }
}
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
}

/**
 * The API over store. tokens: Map of bearer token → { key, access } (a fixed set: npx csvmax's one, the mock's);
 * adminToken: the owner's key (the Worker's ADMIN_TOKEN), which also manages named keys kept in store.meta (GET, POST
 * and DELETE /?keys). space: the name whoami gives. publicBase(request): where public links live (https://…/p), or
 * null for none. binary false: text only (others are a 403, as Highland's binary module off). bases false: no ?bases.
 * cors: send CORS headers to any origin. identify(request): who a request without a known key is ({ key, access,
 * admin? }) or null, as Cloudflare Access's login (access.js). mcp: answer <api>/mcp as an MCP server (mcp.js), the
 * same keys; off where mcp could be a file of its own (npx csvmax's folder). sql: Highland's csvmax module over HTTP, POST
 * /csvmax/query and GET <file>?meta (csvmax.js and server/sql/, loaded on first use; csvmax is reserved then); off for npx
 * csvmax, which doesn't ship them. local: whoami says the files are on this computer (npx csvmax), so the app offers no
 * Server files. appsGuide(request): csvmax's apps guide as text, for the MCP's csvmax_apps_guide. Returns { handle(request, path), servePublic(request, path),
 * servePage(request, path) }, path being what follows the API's own (or /p/, /p-md/) prefix, as sent.
 */
export function createApi({ store, tokens = new Map(), adminToken = '', space = 'files', publicBase = null, binary = true, bases = true, cors = false, identify = null, mcp = false, sql = false, local = false, appsGuide = null }) {
  const corsed = (res) => {
    if (!cors) return res
    const out = new Response(res.body, res)
    for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v)
    return out
  }

  // --- Named keys: [{ id, name, access, hash, created }] in store.meta "keys"; a token is only ever kept as its hash.
  const keyring = () => (store.meta && adminToken ? store.meta.get('keys').then((k) => (Array.isArray(k) ? k : [])) : Promise.resolve([]))
  async function authorize(request) {
    const sent = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
    if (tokens.has(sent)) return tokens.get(sent)
    if (sent && adminToken) {
      const hash = await sha256(sent)
      if (hash === (await sha256(adminToken))) return { key: 'admin', access: 'read-write', admin: true }
      const found = (await keyring()).find((k) => k.hash === hash)
      if (found) return { key: found.name, access: found.access }
    }
    // No key it knows: whoever identify says the request is from (a Cloudflare Access login), if anyone.
    return identify ? identify(request) : null
  }
  const shown = ({ id, name, access, created }) => ({ id, name, access, created })
  async function keys(request, url) {
    if (request.method === 'GET') return json(200, { keys: (await keyring()).map(shown) })
    if (request.method === 'POST') {
      let body
      try {
        body = JSON.parse(new TextDecoder().decode(await readBody(request, 64 * 1024)))
      } catch {}
      const name = typeof body?.name === 'string' ? body.name.trim() : ''
      if (!name || name.length > 100) throw new Refused(400, 'A key needs a name, up to 100 characters')
      if (!['read-write', 'read-only'].includes(body.access)) throw new Refused(400, '"access" has to be "read-write" or "read-only"')
      const list = await keyring()
      if (name === 'admin' || list.some((k) => k.name === name)) throw new Refused(409, `There is a key named ${name} already`)
      const token = newToken()
      const key = { id: randomHex(6), name, access: body.access, hash: await sha256(token), created: new Date().toISOString() }
      await store.meta.put('keys', [...list, key])
      return json(200, { key: shown(key), token })
    }
    if (request.method === 'DELETE') {
      const id = url.searchParams.get('keys')
      const list = await keyring()
      if (!list.some((k) => k.id === id)) throw new Refused(404, 'No such key')
      await store.meta.put('keys', list.filter((k) => k.id !== id))
      return json(200, { revoked: id })
    }
    throw new Refused(405, 'Method not allowed')
  }

  // --- Public links: { [key or folder/]: id } in store.meta "public"; /p/<id>/<name> serves the file without a token,
  // /p/<id>/<path> a file under a public folder. A link stays with its file when it moves, and goes when it is deleted.
  const links = () => store.meta.get('public').then((p) => (p && typeof p === 'object' ? p : {}))
  const linkOf = (all, key, base) => {
    if (all[key]) return `${base}/${all[key]}/${key.endsWith('/') ? '' : encodeURIComponent(key.split('/').pop())}`
    for (const [k, id] of Object.entries(all))
      if (k.endsWith('/') && key.startsWith(k)) return `${base}/${id}/${key.slice(k.length).split('/').map(encodeURIComponent).join('/')}`
    return null
  }
  // A file's or folder's public link (?public, and the MCP's public_link, as Highland's): a file's or folder's ("/") link read, turned on (on true, an existing one kept) or
  // off (false). Inside a public folder the URLs are the folder's, "via" names it, and its link can't be changed (409).
  async function publicState(request, key, on) {
    const base = publicBase?.(request)
    if (!base || !store.meta) throw new Refused(404, 'This server has no public links')
    const folder = key.endsWith('/')
    const files = await store.list()
    if (folder ? !files.some((f) => f.key.startsWith(key)) : !files.some((f) => f.key === key)) throw new Refused(404, `No such object: ${key}`)
    let all = await links()
    const via = Object.keys(all).find((k) => k !== key && k.endsWith('/') && key.startsWith(k))
    if (on !== undefined && via && !all[key])
      throw new Refused(409, `${key} is public through the public folder ${via}; its link can't change until that folder is private`)
    if (on === true && !all[key]) await store.meta.put('public', (all = { ...all, [key]: randomHex(8) }))
    if (on === false && all[key]) {
      all = { ...all }
      delete all[key]
      await store.meta.put('public', all)
    }
    const url = linkOf(all, key, base)
    if (!url) return { path: key, public: false }
    return {
      path: key,
      public: true,
      url,
      ...(!folder && THUMBABLE.test(key) && { thumbUrl: `${url}?thumb` }),
      ...(!folder && MARKDOWN.test(key) && { renderedUrl: `${base}-md${url.slice(base.length)}` }),
      ...(via && { via }),
    }
  }
  /**
   * Public links after moves or deletes: each file's link follows it ([from, to]) or goes (to null), a file replaced by
   * a move loses its own, and with folder the public folders at or under folder.from follow to folder.to (or go).
   */
  async function relink(pairs, folder = null) {
    if (!store.meta) return
    const all = await links()
    const next = { ...all }
    let changed = false
    for (const [from, to] of pairs) {
      if (to && to in next) delete next[to], (changed = true)
      if (from in all) {
        delete next[from]
        if (to) next[to] = all[from]
        changed = true
      }
    }
    if (folder)
      for (const k of Object.keys(all))
        if (k.endsWith('/') && k.startsWith(folder.from)) {
          delete next[k]
          if (folder.to) next[folder.to + k.slice(folder.from.length)] = all[k]
          changed = true
        }
    if (changed) await store.meta.put('public', next)
  }

  // A path from a JSON body (bulk path, from and to; PATCH to; csvmax's file): one leading "/" dropped, then checked; a
  // folder keeps its trailing "/".
  async function bodyKey(value, field) {
    if (typeof value !== 'string') throw new Refused(400, `"${field}" must be a string`)
    const key = value.replace(/^\//, '')
    const bare = key.endsWith('/') ? key.slice(0, -1) : key
    try {
      await checked(bare)
    } catch (e) {
      if (/^Not a file path/.test(e.message)) throw new Refused(400, `Invalid path in "${field}": ${JSON.stringify(value)}`)
      throw e
    }
    return key
  }
  async function parseOperation(raw) {
    if (!isObject(raw)) throw new Refused(400, 'Operation must be an object')
    if (raw.op === 'delete') return { op: 'delete', path: await bodyKey(raw.path, 'path') }
    if (raw.op !== 'rename') throw new Refused(400, 'Unknown op: expected "delete" or "rename"')
    const from = await bodyKey(raw.from, 'from')
    const to = await bodyKey(raw.to, 'to')
    if (raw.overwrite !== undefined && typeof raw.overwrite !== 'boolean') throw new Refused(400, '"overwrite" must be true or false')
    const folder = from.endsWith('/')
    if (folder && !to.endsWith('/')) throw new Refused(400, `"to" must end in "/" to move folder ${from}`)
    if (!folder && to.endsWith('/')) throw new Refused(400, '"to" must be a file path, not a folder')
    if (from === to) throw new Refused(400, `Source and target are the same: ${from}`)
    if (folder && to.startsWith(from)) throw new Refused(400, `Cannot move folder ${from} into itself`)
    return { op: 'rename', from, to, overwrite: raw.overwrite === true }
  }
  // One operation against files (the listing, earlier operations applied), applied to it: what it will do.
  function plan(op, files) {
    const under = (prefix) => [...files].filter((k) => k.startsWith(prefix)).sort()
    if (op.op === 'delete') {
      const keys = op.path.endsWith('/') ? under(op.path) : files.has(op.path) ? [op.path] : []
      if (!keys.length) throw new Refused(404, op.path.endsWith('/') ? `No files under ${op.path}` : `No such object: ${op.path}`)
      for (const k of keys) files.delete(k)
      return { ...op, keys }
    }
    const folder = op.from.endsWith('/')
    const moves = folder ? under(op.from).map((k) => ({ from: k, to: op.to + k.slice(op.from.length) })) : files.has(op.from) ? [{ from: op.from, to: op.to }] : []
    if (!moves.length) throw new Refused(404, folder ? `No files under ${op.from}` : `No such object: ${op.from}`)
    const conflicts = moves.map((m) => m.to).filter((t) => files.has(t))
    if (conflicts.length && !op.overwrite)
      throw new Refused(409, `${conflicts.length} target file(s) already exist; set "overwrite": true to replace them`, { conflicts })
    // Moving a folder up (notes/sub/ -> notes/) can target files that are being moved themselves: refused even with overwrite.
    const sources = new Set(moves.map((m) => m.from))
    const clashes = conflicts.filter((t) => sources.has(t))
    if (clashes.length) throw new Refused(409, `${clashes.length} target file(s) are also being moved by this rename`, { conflicts: clashes })
    for (const m of moves) files.delete(m.from)
    for (const m of moves) files.add(m.to)
    return { ...op, moves }
  }
  /**
   * Deletes and renames ([{ op: 'delete', path } | { op: 'rename', from, to, overwrite? }], paths ending in "/" for
   * folders) as Highland's runOperations: every one checked against the listing first, as if the earlier ones had run,
   * and none run unless all pass ({ ran: false, failures }). Then they run in order; R2 has no transactions, so a
   * storage failure stops them, its result says what was done and the later ones are 424s ({ ran: true, results }).
   * by: who writes, for history.
   */
  async function runOperations(raws, by) {
    if (!Array.isArray(raws) || !raws.length || raws.length > MAX_OPERATIONS)
      throw new Refused(400, `Expected 1 to ${MAX_OPERATIONS} operations, got ${Array.isArray(raws) ? raws.length : 0}`)
    const failures = []
    const fail = (index, op, e) => {
      if (!(e instanceof Refused)) throw e
      failures.push({ index, ...describe(op), status: e.status, error: e.message, ...(e.extra.conflicts && { conflicts: e.extra.conflicts }) })
    }
    const ops = []
    for (const [index, raw] of raws.entries())
      try {
        ops[index] = await parseOperation(raw)
      } catch (e) {
        fail(index, raw, e)
      }
    const files = new Set((await store.list()).map((f) => f.key))
    const plans = []
    ops.forEach((op, index) => {
      try {
        plans[index] = plan(op, files)
      } catch (e) {
        fail(index, op, e)
      }
    })
    if (failures.length) return { ran: false, failures: failures.sort((a, b) => a.index - b.index) }
    const results = []
    let failed = false
    for (const p of plans) {
      if (failed) {
        results.push({ ...describe(p), status: 424, error: 'Not run: an earlier operation failed' })
        continue
      }
      let error
      if (p.op === 'delete') {
        const deleted = []
        try {
          for (const k of p.keys) await store.remove(k), deleted.push(k)
        } catch (e) {
          console.error(e)
          error = `Delete failed: ${e.message}`
        }
        await relink(deleted.map((k) => [k, null]), !error && p.path.endsWith('/') ? { from: p.path, to: null } : null)
        const notDeleted = p.keys.filter((k) => !deleted.includes(k))
        results.push({ ...describe(p), ...(error ? { status: 500, error, deleted, notDeleted } : { status: 200, deleted }) })
      } else {
        const moved = []
        try {
          for (const m of p.moves) await store.move(m.from, m.to, by), moved.push(m)
        } catch (e) {
          console.error(e)
          error = `Move failed: ${e.message}`
        }
        // A public folder follows once all its files have moved; after a failure it stays with the files left.
        await relink(moved.map((m) => [m.from, m.to]), !error && p.from.endsWith('/') ? { from: p.from, to: p.to } : null)
        const notMoved = p.moves.filter((m) => !moved.includes(m))
        results.push({ ...describe(p), ...(error ? { status: 500, error, moved, copied: [], notMoved } : { status: 200, moved }) })
      }
      if (error) failed = true
    }
    return { ran: true, results }
  }
  const jsonBody = async (request) => {
    const bytes = await readBody(request, 1024 * 1024)
    let body
    try {
      body = JSON.parse(new TextDecoder().decode(bytes))
    } catch {}
    if (!isObject(body)) throw new Refused(400, 'Body must be a JSON object')
    return body
  }
  const opsAnswer = ({ status, body }) => json(status, body)

  // POST /csvmax/query (Highland's handleCsvmax): {"file", "query"} or {"file", "report"}, JSON or CSV with ?format=csv;
  // only {"file"} describes it.
  async function csvmaxQuery(request, key, url) {
    if (key !== 'csvmax/query') throw new Refused(404, `No such csvmax endpoint: /${key}. Use POST /csvmax/query`)
    if (request.method !== 'POST') throw new Refused(405, `Method ${request.method} not allowed on /csvmax/query`)
    const format = url.searchParams.get('format') ?? 'json'
    if (format !== 'json' && format !== 'csv') throw new Refused(400, '"format" must be json or csv')
    const started = Date.now()
    const input = await jsonBody(request)
    const { query } = await import('./csvmax.js')
    let out
    try {
      out = await query(store, { file: input.file, query: input.query, report: input.report }, (p) => bodyKey(p, 'file'))
    } catch (e) {
      if (e?.constructor?.name === 'FileError') throw new Refused(e.status, e.message)
      if (e?.constructor?.name === 'QueryError') throw new Refused(400, e.message)
      throw e
    }
    const { mod, result } = out
    if (!Array.isArray(result.rows)) return json(200, result)
    if (format === 'csv') return new Response(mod.toCsv(result), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' } })
    return json(200, { columns: result.columns, rows: result.rows, ms: Date.now() - started })
  }

  // GET <file>?meta[&sampleRows=N] (Highland's handleMeta): a table's metadata, or a base's.
  async function meta(key, q) {
    if (!sql) throw new Refused(404, 'This server has no ?meta')
    const other = ['history', 'version', 'restore', 'public', 'thumb'].find((n) => q.has(n))
    if (other) throw new Refused(400, `?meta can’t be combined with ?${other}`)
    const given = q.get('sampleRows') ?? '0'
    if (!/^\d{1,2}$/.test(given) || Number(given) > 20) throw new Refused(400, '"sampleRows" must be a whole number from 0 to 20')
    const base = /\.base\.(ya?ml|enc)$/i.test(key)
    if (!base && !/\.csvy?$/i.test(key))
      throw new Refused(400, `?meta describes .csv, .csvy, .base.yaml and .base.enc files; ${key} is none of them. Read it with GET /${encodeURI(key)}`)
    const m = await import('./csvmax.js')
    return json(200, base ? await m.baseMeta(store, key, Number(given), (p) => bodyKey(p, 'path')) : await m.tableMeta(store, key, Number(given)))
  }

  // GET /'s public marks, as Highland lists them: a file public by its own link or through a public folder ("via": the
  // nearest one above it), the public folders that hold files, and the folders inside public ones.
  async function marked(files) {
    if (!publicBase || !store.meta) return { count: files.length, files }
    const all = await links()
    const folders = Object.keys(all).filter((k) => k.endsWith('/'))
    const nearest = (key) => folders.filter((f) => f !== key && key.startsWith(f)).sort((a, b) => b.length - a.length)[0]
    const subfolders = new Set()
    for (const f of files)
      for (let i = f.key.indexOf('/'); i >= 0; i = f.key.indexOf('/', i + 1)) if (nearest(f.key.slice(0, i + 1))) subfolders.add(f.key.slice(0, i + 1))
    return {
      count: files.length,
      files: files.map((f) => {
        const via = nearest(f.key)
        return all[f.key] || via ? { ...f, public: true, ...(via && { via }) } : f
      }),
      publicFolders: folders.filter((d) => files.some((f) => f.key.startsWith(d))).sort(),
      publicSubfolders: [...subfolders].sort().map((key) => ({ key, via: nearest(key) })),
    }
  }

  async function serve(file, key, extra = {}) {
    return new Response(file.body, {
      headers: { 'Content-Type': file.type ?? typeOf(key, file.body instanceof Uint8Array ? file.body : null), 'Cache-Control': 'no-store', ...extra },
    })
  }

  // A key the API takes: no empty, . or .. parts, no backslash or null; then whatever the store refuses.
  async function checked(key) {
    if (key.split('/').some((p) => !p || p === '.' || p === '..' || /[\\\0]/.test(p))) throw new Refused(400, `Not a file path: ${key}`)
    if (sql && key.split('/')[0] === 'csvmax') throw new Refused(400, 'csvmax is reserved on this server')
    await store.check(key)
  }

  async function route(request, path) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204 })
    const who = await authorize(request)
    if (!who) throw new Refused(401, 'unauthorized')
    const url = new URL(request.url)
    let key
    try {
      key = decodeURIComponent(path.replace(/^\/+/, ''))
    } catch {
      throw new Refused(400, 'Not a file path')
    }
    const q = url.searchParams
    const method = request.method

    if (mcp && key === 'mcp') {
      const { handleMcp } = await import('./mcp.js')
      return handleMcp(request, who, { store, checked, runOperations, binary, publicState: (k, on) => publicState(request, k, on), links: store.meta ? links : null, appsGuide: appsGuide && (() => appsGuide(request)) })
    }
    // Reads only, so a read-only key may query too.
    if (sql && (key === 'csvmax' || key.startsWith('csvmax/'))) return csvmaxQuery(request, key, url)
    if (!key && q.has('whoami'))
      return json(200, {
        server: 'csvmax',
        space,
        key: who.key,
        access: who.access,
        ...(who.admin ? { admin: true } : {}),
        ...(local ? { local: true } : {}),
        modules: { binary, public: !!(publicBase && store.meta), thumbnails: !!store.thumb, csvmax: bases, keys: !!(store.meta && adminToken), history: !!store.history, mcp },
      })
    if (!key && q.has('keys')) {
      if (!who.admin || !store.meta) throw new Refused(403, 'Only the admin key manages keys')
      return keys(request, url)
    }
    if (method !== 'GET' && who.access !== 'read-write')
      throw new Refused(403, 'This key is read-only: it can list and read files, but not change them')
    // A folder (a trailing "/") is a path for ?public, DELETE and PATCH only.
    const folderOk = key.endsWith('/') && (q.has('public') || method === 'DELETE' || method === 'PATCH')
    if (key) await checked(folderOk ? key.slice(0, -1) : key)
    if (key && q.has('public')) {
      const on = { GET: undefined, POST: true, DELETE: false }
      if (!(method in on)) throw new Refused(405, 'Method not allowed')
      return json(200, await publicState(request, key, on[method]))
    }

    if (method === 'GET') {
      if (!key && q.has('bases')) {
        if (!bases) throw new Refused(404, 'This server has no bases list')
        const list = await Promise.all(
          (await store.list())
            .filter((f) => /\.base\.(yaml|enc)$/i.test(f.key))
            .sort((a, b) => (a.key < b.key ? -1 : 1))
            .map(async ({ key, size, uploaded }) => {
              const file = await store.get(key)
              const body = file ? await bytesOf(file) : new Uint8Array(0)
              return /\.enc$/i.test(key) ? encEntry({ key, size, uploaded, encrypted: true }, body) : baseEntry({ key, size, uploaded }, body)
            })
        )
        const text = JSON.stringify({ bases: list })
        const headers = { 'Cache-Control': 'private, max-age=60', ETag: etagOf(text), Vary: 'Authorization' }
        if (request.headers.get('if-none-match') === headers.ETag) return new Response(null, { status: 304, headers })
        return new Response(text, { headers: { ...headers, 'Content-Type': 'application/json' } })
      }
      if (!key) return json(200, await marked((await store.list()).sort((a, b) => (a.key < b.key ? -1 : 1))))
      if (q.has('meta')) return meta(key, q)
      if (q.has('history')) {
        if (!store.history) throw new Refused(404, 'This server keeps no history')
        return json(200, { key, versions: await store.history(key) })
      }
      if (q.has('version')) {
        const file = store.version && (await store.version(key, q.get('version')))
        if (!file) throw new Refused(404, `No version ${q.get('version')} of ${key}`)
        return serve(file, key)
      }
      if (q.has('thumb')) {
        const thumb = store.thumb && (await store.thumb(key))
        if (!thumb) throw new Refused(404, 'no thumbnail')
        return new Response(thumb.body, { headers: { 'Content-Type': thumb.type ?? 'image/webp', 'Cache-Control': 'no-store' } })
      }
      const file = await store.get(key)
      if (!file) throw new Refused(404, `No file ${key}`)
      return serve(file, key)
    }

    if (method === 'POST') {
      // POST / with {"operations": [...]}: bulk deletes and renames, written as "bulk" in history (Highland's source).
      if (!key) {
        const { operations } = await jsonBody(request)
        if (!Array.isArray(operations)) throw new Refused(400, '"operations" must be an array')
        return opsAnswer(batchResponse(await runOperations(operations, { source: 'bulk', key: who.key })))
      }
      // A thumbnail of the image's version uploaded at ?of (as GET / or its POST gave it): a 412 when it changed since.
      if (q.has('thumb')) {
        if (!store.putThumb) throw new Refused(404, 'This server keeps no thumbnails')
        if (!THUMBABLE.test(key)) throw new Refused(400, 'Only images (PNG, JPEG, WebP, AVIF, GIF, BMP) have thumbnails')
        const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
        if (!['image/webp', 'image/jpeg', 'image/png'].includes(type)) throw new Refused(415, 'A thumbnail is image/webp, image/jpeg or image/png')
        const bytes = await readBody(request, MAX_THUMB)
        if (!bytes.length) throw new Refused(400, 'empty thumbnail')
        if (!(await store.get(key))) throw new Refused(404, `No file ${key}`)
        if (!(await store.putThumb(key, bytes, type, q.get('of') ?? ''))) throw new Refused(412, `${key} changed since that version`)
        return json(200, { key, thumb: true })
      }
      if (q.has('restore')) {
        const restored = store.restore && (await store.restore(key, q.get('restore'), { source: 'rest', key: who.key }))
        if (!restored) throw new Refused(404, `No version ${q.get('restore')} of ${key}`)
        return json(200, restored)
      }
      const bytes = await readBody(request, maxFor(key))
      if (!bytes.length) throw new Refused(400, 'The server can’t keep an empty file')
      if (!binary && !isText(bytes)) throw new Refused(403, 'The binary module is off for this space')
      return json(200, await store.put(key, bytes, { by: { source: 'rest', key: who.key } }))
    }

    // A file, or with a trailing "/" every file under a folder, through the same checks as a bulk request.
    if (method === 'DELETE') {
      if (!key) throw new Refused(400, 'missing key')
      return opsAnswer(singleResponse(await runOperations([{ op: 'delete', path: key }], { source: 'rest', key: who.key })))
    }
    if (method === 'PATCH') {
      if (!key) throw new Refused(400, 'missing key')
      const body = await jsonBody(request)
      return opsAnswer(singleResponse(await runOperations([{ op: 'rename', from: key, to: body.to, overwrite: body.overwrite }], { source: 'rest', key: who.key })))
    }
    throw new Refused(405, 'Method not allowed')
  }

  const answer = async (fn) => {
    try {
      return corsed(await fn())
    } catch (e) {
      if (!(e instanceof Refused)) console.error(e)
      return corsed(e instanceof Refused ? json(e.status, { error: e.message, ...e.extra }) : json(500, { error: 'Server error' }))
    }
  }

  // What a public link's path (<id>/<path inside a public folder>) reaches: { key, folder } (folder: { path, id }, the
  // public folder it is in, or null for a file's own link), key ending in "/" for a folder in one. Else a 404.
  async function publicTarget(request, path) {
    if (request.method !== 'GET' && request.method !== 'HEAD') throw new Refused(405, 'Method not allowed')
    if (!store.meta) throw new Refused(404, 'not found')
    const [id, ...rest] = path.replace(/^\/+/, '').split('/')
    const entry = Object.entries(await links()).find(([, v]) => v === id)
    if (!entry) throw new Refused(404, 'not found')
    let key = entry[0]
    if (!key.endsWith('/')) return { key, folder: null }
    try {
      key += rest.map(decodeURIComponent).join('/')
    } catch {
      throw new Refused(400, 'Not a file path')
    }
    if (key.endsWith('/')) {
      if (key.length > entry[0].length) await checked(key.slice(0, -1))
    } else await checked(key)
    return { key, folder: { path: entry[0], id } }
  }

  // A public text file for a page (pages/pages.js): { path, text, uploaded, source, urls }, or null when it's missing,
  // not text or over MAX_PAGE. urls(paths) gives the public URL of each path that is public and there.
  async function publicDoc(all, key, files) {
    const file = await store.get(key)
    if (!file) return null
    const bytes = file.body instanceof Uint8Array ? file.body : new Uint8Array(await new Response(file.body).arrayBuffer())
    if (bytes.length > MAX_PAGE || !isText(bytes)) return null
    const keys = async () => (files ??= await store.list()).map((f) => f.key)
    const urls = async (paths) => {
      const out = new Map()
      for (const p of paths) {
        const url = linkOf(all, p, '/p')
        if (url && (await keys()).some((k) => (p.endsWith('/') ? k.startsWith(p) : k === p))) out.set(p, url)
      }
      return out
    }
    return { path: key, text: new TextDecoder().decode(bytes), uploaded: new Date(file.uploaded ?? Date.now()), source: linkOf(all, key, '/p'), urls }
  }

  // Highland's folder page (its serveFolder): a folder inside a public folder, its folders then its files, sorted by
  // ?sort=, with its index.md or README.md above, and every path under the public folder for the page's quick search.
  async function folderPage(request, { key: target, folder }) {
    const all = await links()
    const files = (await store.list()).filter((f) => f.key.startsWith(folder.path))
    const here = files.filter((f) => f.key.startsWith(target))
    if (!here.length) throw new Refused(404, 'No such public folder')
    const pages = await import('./pages/pages.js')
    const sort = pages.parseSort(new URL(request.url).searchParams.get('sort'))
    const keep = sort === pages.DEFAULT_SORT ? '' : `?sort=${sort}`
    const folders = new Map()
    const inHere = []
    for (const file of here) {
      const rest = file.key.slice(target.length)
      const slash = rest.indexOf('/')
      const uploaded = new Date(file.uploaded)
      if (slash < 0) inHere.push({ ...file, uploaded })
      else {
        const name = rest.slice(0, slash)
        const newest = folders.get(name)
        if (!newest || uploaded > newest) folders.set(name, uploaded)
      }
    }
    const index = ['index.md', 'README.md', 'readme.md'].map((n) => inHere.find((f) => f.key === target + n)).find(Boolean)
    const inner = (path) => pages.encodePath(path.slice(folder.path.length))
    const lastName = (path) => path.split('/').at(-2)
    const segments = target.slice(folder.path.length).split('/').filter(Boolean)
    const crumbs = [folder.path, ...segments.map((_, i) => folder.path + segments.slice(0, i + 1).join('/') + '/')].map((path) => ({
      name: lastName(path),
      href: `/p/${folder.id}/${inner(path)}${keep}`,
    }))
    return pages.renderFolder({
      crumbs,
      sort,
      folders: pages.sortEntries([...folders].map(([name, changed]) => ({ name, changed, href: `/p/${folder.id}/${inner(target + name + '/')}${keep}` })), sort),
      files: pages.sortEntries(
        inHere.map((f) => ({ name: f.key.slice(target.length), changed: f.uploaded, href: `${MARKDOWN.test(f.key) ? '/p-md' : '/p'}/${folder.id}/${inner(f.key)}` })),
        sort,
      ),
      search: { id: folder.id, paths: files.map((f) => f.key.slice(folder.path.length)) },
      index: index ? ((await publicDoc(all, index.key, files)) ?? undefined) : undefined,
    })
  }

  // Highland's pageHeaders: sandboxed with scripts but not allow-same-origin (an opaque origin, which can't read this
  // origin's keys), scripts, styles and fonts only from /p-assets/ (pages/, with CORS headers from dist/_headers).
  const pageHeaders = (request) => {
    const assets = `${new URL(request.url).origin}/p-assets/`
    return {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'Content-Security-Policy': [
        'sandbox allow-scripts',
        "default-src 'none'",
        `script-src ${assets}`,
        `style-src 'unsafe-inline' ${assets}`,
        `font-src ${assets}`,
        'img-src * data:',
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; '),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    }
  }

  return {
    handle: (request, path) => answer(() => route(request, path)),
    /** GET /p/<id>/<rest>: a public file, without a token, in a sandbox (its own origin: a public SVG or HTML can't script this one). */
    /**
     * GET /p/<id>/<rest>: a public file, without a token, in a sandbox (its own origin: a public SVG or HTML can't script
     * this one). A public folder's /p/<id>/, and /p/<id>/<sub>/ in it, is its page (folderPage).
     */
    servePublic: (request, path) =>
      answer(async () => {
        const found = await publicTarget(request, path)
        if (found.key.endsWith('/')) return new Response(await folderPage(request, found), { headers: pageHeaders(request) })
        const { key } = found
        const thumb = new URL(request.url).searchParams.has('thumb') && store.thumb && (await store.thumb(key))
        const file = thumb ? { body: thumb.body, type: thumb.type } : await store.get(key)
        if (!file) throw new Refused(404, 'not found')
        return serve(file, key, {
          'Cache-Control': 'public, max-age=60',
          'Access-Control-Allow-Origin': '*',
          'Content-Security-Policy': 'sandbox',
          'X-Content-Type-Options': 'nosniff',
        })
      }),
    /**
     * GET /p-md/<id>/<rest>: a public Markdown file (up to 1 MB) as a page (pages/pages.js, Highland's renderer, loaded
     * only here), through the same link as /p/. Its relative links and images point at what is public (linked, or in a
     * public folder), and are text otherwise. Math, diagrams and code are drawn by /p-assets/page.js.
     */
    servePage: (request, path) =>
      answer(async () => {
        const { key } = await publicTarget(request, path)
        const doc = MARKDOWN.test(key) && (await publicDoc(await links(), key))
        if (!doc) throw new Refused(404, 'not found')
        const { renderMarkdown } = await import('./pages/pages.js')
        return new Response(await renderMarkdown(doc), { headers: pageHeaders(request) })
      }),
  }
}
