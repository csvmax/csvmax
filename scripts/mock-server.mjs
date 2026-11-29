// A local stand-in for a "Connect to your server" file server, for development and testing.
// Follows the API in SERVER-API.md; files live in memory.
//
//   node scripts/mock-server.mjs [port]      (default 8787)
//   TOKEN=secret      the read-write key of the space "test" (default: test-token)
//   READ_ONLY_TOKEN=  a read-only key of the same space (default: read-only-token)
//   DEMO_TOKEN=       the read-only key of a second space, "demo", as csvmax's demo (default: demo-token)
//   NO_CORS=1         answer without CORS headers, to see how the app reports a CORS failure
//   BINARY=0          text only, as a Highland space with its binary module off: other bytes are refused (403)
//   SEED=dir          start "test" with the files under dir (keys are their paths in it)
//   DEMO_SEED=dir     the same for "demo"
//   LOG=1             print each request (method, path, space), to see what writes
//   BASES=0           GET /?bases is a 404, as Highland's with its csvmax module off
//   THUMB_FAIL=regex  keys listed with "thumb": true whose ?thumb is a 404 anyway, as when an image changes between
//                     Highland's list and the request
// Thumbnails, as Highland's thumbnails module has them: a seed's .thumbs/<key> is <key>'s thumbnail, GET /<key>?thumb
// sends it (404 when there is none) and GET / lists <key> with "thumb": true. A write, move or delete of <key> drops it.
// Like Highland, GET /?whoami answers { space, key, access, modules }, and a read-only key's writes get a 403.
// GET /?bases (Highland's csvmax module) answers { bases: [{ key, size, uploaded, name, icon, iconColor, background, welcome,
// tables }] } for every *.base.yaml file (any case), size and uploaded as GET / gives them, each other field only when
// the file has it (tables: how many it lists), with an ETag (If-None-Match: 304); a file that can't be read as a YAML
// mapping is { key, size, uploaded, error }. Encrypted bases (*.base.enc) are in the same list as
// { key, size, uploaded, encrypted: true, name?, icon?, iconColor?, background? } from their header line, or
// { key, size, uploaded, encrypted: true, error } when it can't be read.
import { createServer } from 'node:http'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { load } from 'js-yaml'
import { createHash } from 'node:crypto'

const port = Number(process.argv[2] ?? process.env.PORT ?? 8787)
const cors = !process.env.NO_CORS
const MAX = 10 * 1024 * 1024
// An encrypted base (*.base.enc), one file holding a base and its tables: up to 25 MB, as on Highland.
const MAX_ENC = 25 * 1024 * 1024
const binary = process.env.BINARY !== '0'
const log = !!process.env.LOG
const bases = process.env.BASES !== '0'
const spaces = { test: new Map(), demo: new Map() } // space → key → { body: Buffer, uploaded }
const published = new Set() // `${space}/${key}` with a public link
const thumbs = { test: new Map(), demo: new Map() } // space → key → thumbnail bytes
const thumbFail = process.env.THUMB_FAIL ? new RegExp(process.env.THUMB_FAIL) : null
// Bearer token → the key: its space, name and access.
const keys = new Map([
  [process.env.TOKEN ?? 'test-token', { space: 'test', key: 'main', access: 'read-write' }],
  [process.env.READ_ONLY_TOKEN ?? 'read-only-token', { space: 'test', key: 'reader', access: 'read-only' }],
  [process.env.DEMO_TOKEN ?? 'demo-token', { space: 'demo', key: 'demo', access: 'read-only' }],
])

// Content types by extension, as Highland serves them; anything else is text/plain for text.
const TYPES = {
  md: 'text/markdown', csv: 'text/csv', json: 'application/json', txt: 'text/plain', svg: 'image/svg+xml', html: 'text/html',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', pdf: 'application/pdf',
}
const isText = (body) => {
  try {
    return !new TextDecoder('utf-8', { fatal: true }).decode(body).includes('\0')
  } catch {
    return false
  }
}
const typeOf = (key, body) => {
  const t = TYPES[key.split('.').pop().toLowerCase()]
  if (t) return t.startsWith('text/') || t === 'application/json' ? `${t}; charset=utf-8` : t
  return isText(body) ? 'text/plain; charset=utf-8' : 'application/octet-stream'
}

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
for (const [space, dir] of [['test', process.env.SEED], ['demo', process.env.DEMO_SEED]])
  if (dir)
    for (const path of walk(dir)) {
      const key = relative(dir, path).split('\\').join('/')
      if (key.startsWith('.thumbs/')) thumbs[space].set(key.slice('.thumbs/'.length), readFileSync(path))
      else spaces[space].set(key, { body: readFileSync(path), uploaded: new Date().toISOString() })
    }

function send(res, status, body, type = 'application/json', headers = {}) {
  if (cors) {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
  }
  res.writeHead(status, { 'Content-Type': type, ...headers })
  res.end(type === 'application/json' ? JSON.stringify(body) : body)
}
const fail = (res, status, error) => send(res, status, { error })

/**
 * What GET /?bases says of an encrypted base (*.base.enc), as Highland does: its readable header (line 1, within the
 * first 4,096 bytes, line break included; a BOM and \r\n are read too) with encrypted: true, or why it can't be read.
 */
function encEntry(key, { body, uploaded }) {
  const head = { key, size: body.length, uploaded, encrypted: true }
  const cut = body.subarray(0, 4096)
  const nl = cut.indexOf(10)
  if (nl < 0) return { ...head, error: 'No line break in the first 4096 bytes' }
  const line = cut.subarray(0, nl).toString('utf8').replace(/^\uFEFF/, '').replace(/\r$/, '')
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
function baseEntry(key, { body, uploaded }) {
  const head = { key, size: body.length, uploaded }
  if (!body.length) return { ...head, error: 'Empty file' }
  if (body.length > 1024 * 1024) return { ...head, error: 'Over 1 MB' }
  if (!isText(body)) return { ...head, error: 'Not a text file' }
  let raw
  try {
    raw = load(body.toString('utf8'))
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

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, '', 'text/plain')
  const who = keys.get(req.headers.authorization?.replace(/^Bearer /, ''))
  if (log) console.log(`${req.method} ${req.url} ${who ? `(${who.space}, ${who.access})` : '(no key)'}`)
  if (!who) return fail(res, 401, 'unauthorized')
  const files = spaces[who.space]
  const publicInfo = (key) =>
    published.has(`${who.space}/${key}`) ? { public: true, url: `http://localhost:${port}/p/${who.space}/${key}` } : { public: false }
  const info = (key) => ({ key, size: files.get(key).body.length, uploaded: files.get(key).uploaded })
  const listed = (key) => ({ ...info(key), thumb: thumbs[who.space].has(key) || null })
  const url = new URL(req.url, 'http://x')
  const key = decodeURIComponent(url.pathname.slice(1))
  if (key === 'mcp' || key.startsWith('mcp/')) return fail(res, 400, 'mcp is reserved')
  if (req.method !== 'GET' && who.access !== 'read-write')
    return fail(res, 403, 'This key is read-only: it can list and read files, but not change them')

  if (req.method === 'GET') {
    if (!key && url.searchParams.has('whoami'))
      return send(res, 200, { space: who.space, key: who.key, access: who.access, modules: { binary, public: false, thumbnails: thumbs[who.space].size > 0, csvmax: bases } })
    if (!key && url.searchParams.has('bases')) {
      if (!bases) return fail(res, 404, 'The csvmax module is off for this space, so it has no bases list')
      const list = [...files.keys()]
        .filter((k) => /\.base\.(yaml|enc)$/i.test(k))
        .sort()
        .map((k) => (/\.enc$/i.test(k) ? encEntry(k, files.get(k)) : baseEntry(k, files.get(k))))
      const etag = `"${createHash('sha1').update(JSON.stringify(list)).digest('hex').slice(0, 16)}"`
      const headers = { 'Cache-Control': 'private, max-age=60', ETag: etag, Vary: 'Authorization' }
      if (req.headers['if-none-match'] === etag) return send(res, 304, '', 'text/plain', headers)
      return send(res, 200, { bases: list }, 'application/json', headers)
    }
    if (!key) {
      const list = [...files.keys()].sort().map(listed)
      return send(res, 200, { count: list.length, files: list })
    }
    if (!files.has(key)) return fail(res, 404, 'not found')
    if (url.searchParams.has('public')) return send(res, 200, publicInfo(key))
    if (url.searchParams.has('thumb'))
      return thumbs[who.space].has(key) && !thumbFail?.test(key) ? send(res, 200, thumbs[who.space].get(key), 'image/webp') : fail(res, 404, 'no thumbnail')
    return send(res, 200, files.get(key).body, typeOf(key, files.get(key).body))
  }

  // Public links, as Highland's GET and POST /<key>?public answer (the link itself serves nothing here).
  if (req.method === 'POST' && url.searchParams.has('public')) {
    if (!files.has(key)) return fail(res, 404, 'not found')
    published.add(`${who.space}/${key}`)
    return send(res, 200, publicInfo(key))
  }

  if (req.method === 'POST') {
    if (!key || key.endsWith('/')) return fail(res, 400, 'missing key')
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      const max = /\.base\.enc$/i.test(key) ? MAX_ENC : MAX
      if (size > max) return fail(res, 413, `file too large (max ${max / 1024 / 1024} MB)`)
      chunks.push(chunk)
    }
    const body = Buffer.concat(chunks)
    if (!body.length) return fail(res, 400, 'empty body')
    if (!binary && !isText(body)) return fail(res, 403, 'The binary module is off for this space')
    files.set(key, { body, uploaded: new Date().toISOString() })
    thumbs[who.space].delete(key)
    return send(res, 200, info(key))
  }

  // Rename or move, and delete: one file at a time, answering as Highland does (folders, a trailing /, aren't here).
  if (req.method === 'DELETE') {
    if (!files.has(key)) return send(res, 404, { op: 'delete', path: key, status: 404, error: `No such object: ${key}` })
    files.delete(key)
    thumbs[who.space].delete(key)
    return send(res, 200, { op: 'delete', path: key, status: 200, deleted: [key] })
  }

  if (req.method === 'PATCH') {
    let body
    try {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {}
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(res, 400, 'Body must be a JSON object')
    const rename = { op: 'rename', from: key, to: body.to }
    if (typeof body.to !== 'string') return send(res, 400, { ...rename, status: 400, error: '"to" must be a string' })
    const to = body.to.replace(/^\/+/, '')
    rename.to = to
    if (body.overwrite !== undefined && typeof body.overwrite !== 'boolean')
      return send(res, 400, { ...rename, status: 400, error: '"overwrite" must be true or false' })
    const parts = to.split('/')
    if (!to || to.endsWith('/') || parts.some((p) => !p || p === '.' || p === '..') || parts[0] === 'mcp')
      return send(res, 400, { ...rename, status: 400, error: `Invalid path in "to": ${JSON.stringify(body.to)}` })
    if (key === to) return send(res, 400, { ...rename, status: 400, error: `Source and target are the same: ${key}` })
    if (!files.has(key)) return send(res, 404, { ...rename, status: 404, error: `No such object: ${key}` })
    if (files.has(to) && body.overwrite !== true)
      return send(res, 409, {
        ...rename,
        status: 409,
        error: '1 target file(s) already exist; set "overwrite": true to replace them',
        conflicts: [to],
      })
    // A copy, then the original deleted: the moved file has a new uploaded time.
    files.set(to, { body: files.get(key).body, uploaded: new Date().toISOString() })
    files.delete(key)
    thumbs[who.space].delete(key)
    thumbs[who.space].delete(to)
    return send(res, 200, { ...rename, status: 200, moved: [{ from: key, to }] })
  }

  fail(res, 405, 'method not allowed')
}).listen(port, () =>
  console.log(
    `mock file server on http://localhost:${port} (${[...keys].map(([t, k]) => `${t}: ${k.space} ${k.access}`).join(', ')}${cors ? '' : ', no CORS'}${binary ? '' : ', text only'}${bases ? '' : ', no ?bases'}; ${spaces.test.size} files in test, ${spaces.demo.size} in demo, ${thumbs.test.size + thumbs.demo.size} thumbnails)`
  )
)
