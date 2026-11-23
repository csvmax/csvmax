#!/usr/bin/env node
// npx csvmax [folder]: local mode. Serves a folder on this machine through the file server API in SERVER-API.md under
// /api/ (GET /api/ lists, GET/POST/PATCH/DELETE /api/<key>, GET /api/?bases), on 127.0.0.1
// only, with a bearer token made for this run. Every other path is csvmax itself, passed through from --app's site
// (csvmax.com), so the page and the folder share one origin: no mixed content (Safari) and no local network prompt
// (Chrome, Firefox). The page asks GET /api/?session for the token (server.js connectSelf), which only a page of this
// origin can read. The port comes from the folder's path, so a folder keeps its address (and the browser's storage
// for it) from run to run. --direct is the older way: csvmax.com itself, handed the token in #local= (Root.vue),
// reaching the folder across origins. Hidden files and folders, node_modules and whatever .gitignore files ignore are
// neither listed nor read nor written.
import { createServer } from 'node:http'
import { readFile, writeFile, readdir, stat, lstat, mkdir, rename, unlink, realpath } from 'node:fs/promises'
import { join, dirname, basename, resolve, sep } from 'node:path'
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { Readable } from 'node:stream'
import { spawn } from 'node:child_process'
import { parseArgs } from 'node:util'
import ignore from 'ignore'
import { load } from 'js-yaml'

const HELP = `Usage: npx csvmax [folder] [options]

Opens csvmax in your browser with the folder (default: the current one) as its workspace:
files open from it and save back to it as you edit.

Options:
  --port <n>     port on 127.0.0.1 (default: one from the folder's path, 4700 to 4999,
                 or the next free one)
  --app <url>    the csvmax to serve (default https://csvmax.com/app/)
  --direct       open --app's site itself rather than serving it from 127.0.0.1
                 (needs its permission prompt in Chrome and Firefox; not Safari)
  --no-open      print the link instead of opening the browser
  -h, --help     show this
`

let args
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: 'string' },
      app: { type: 'string', default: 'https://csvmax.com/app/' },
      direct: { type: 'boolean', default: false },
      'no-open': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })
} catch (e) {
  console.error(`${e.message}\n\n${HELP}`)
  process.exit(2)
}
if (args.values.help) {
  console.log(HELP)
  process.exit(0)
}

const root = resolve(args.positionals[0] ?? '.')
let rootReal
try {
  rootReal = await realpath(root)
  if (!(await stat(rootReal)).isDirectory()) throw new Error()
} catch {
  console.error(`csvmax: ${root} isn't a folder.`)
  process.exit(1)
}
let app
try {
  app = new URL(args.values.app)
  if (!/^https?:$/.test(app.protocol)) throw new Error()
} catch {
  console.error(`csvmax: --app has to be an http(s) URL, such as http://localhost:5173/app/.`)
  process.exit(2)
}

const token = randomBytes(24).toString('base64url')
const MAX = 10 * 1024 * 1024
// An encrypted base (*.base.enc) is one file holding a base and all its tables: up to 25 MB, as on Highland.
const MAX_ENC = 25 * 1024 * 1024
// The pages that may call this server: csvmax's own sites, its dev server, and --app's.
const ORIGINS = new Set(['https://csvmax.com', 'https://csv-max.web.app', 'http://localhost:5173', app.origin])
const TYPES = {
  md: 'text/markdown', csv: 'text/csv', csvy: 'text/csv', yaml: 'text/yaml', yml: 'text/yaml', json: 'application/json', txt: 'text/plain',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  ico: 'image/x-icon', bmp: 'image/bmp', pdf: 'application/pdf',
}

class Refused extends Error {
  constructor(status, message, extra = {}) {
    super(message)
    this.status = status
    this.extra = extra
  }
}

// --- What the workspace holds --------------------------------------------------------------------------------------
const hidden = (name) => name.startsWith('.') || name === 'node_modules'
const within = (real) => real === rootReal || real.startsWith(rootReal + sep)
/** The .gitignore in the folder at parts (from the root), as a matcher for paths from there; null without one. */
async function gitignore(parts) {
  try {
    return ignore().add(await readFile(join(rootReal, ...parts, '.gitignore'), 'utf8'))
  } catch {
    return null
  }
}
/** Whether parts (a file, or with dir a folder) is ignored by one of matchers: [{ depth, ig }] of folders above it. */
const ignored = (matchers, parts, dir) => matchers.some(({ depth, ig }) => ig.ignores(parts.slice(depth).join('/') + (dir ? '/' : '')))

/** Every file in the workspace: [{ key, size, uploaded }]. Symlinks count when they are files inside the folder. */
async function list() {
  const out = []
  const walk = async (parts, matchers) => {
    const here = await gitignore(parts)
    if (here) matchers = [...matchers, { depth: parts.length, ig: here }]
    let entries
    try {
      entries = await readdir(join(rootReal, ...parts), { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (hidden(e.name)) continue
      const p = [...parts, e.name]
      const path = join(rootReal, ...p)
      if (e.isDirectory()) {
        if (!ignored(matchers, p, true)) await walk(p, matchers)
        continue
      }
      if (ignored(matchers, p, false)) continue
      try {
        if (e.isSymbolicLink() && !within(await realpath(path))) continue
        const s = await stat(path)
        if (s.isFile()) out.push({ key: p.join('/'), size: s.size, uploaded: s.mtime.toISOString() })
      } catch {}
    }
  }
  await walk([], [])
  return out
}

/** The file path of a key, once it is one the workspace may hold; throws Refused saying why not. */
async function pathOf(key) {
  const parts = key.split('/')
  if (!key || parts.some((p) => !p || p === '.' || p === '..' || /[\\\0]/.test(p))) throw new Refused(400, `Not a file path: ${key}`)
  if (parts.some(hidden)) throw new Refused(400, `${key} is hidden (a name starting with a dot, or node_modules), so csvmax keeps out of it`)
  const matchers = []
  for (let i = 0; i < parts.length; i++) {
    const here = await gitignore(parts.slice(0, i))
    if (here) matchers.push({ depth: i, ig: here })
    if (ignored(matchers, parts.slice(0, i + 1), i < parts.length - 1)) throw new Refused(400, `${key} is ignored by a .gitignore, so csvmax keeps out of it`)
  }
  const path = join(rootReal, ...parts)
  // Its nearest part that exists has to be inside the folder (no symlink out of it).
  for (let p = path; ; p = dirname(p)) {
    let real
    try {
      real = await realpath(p)
    } catch {
      continue
    }
    if (!within(real)) throw new Refused(400, `${key} leads outside the folder`)
    break
  }
  return path
}
const exists = (path) => lstat(path).then((s) => s.isFile() || s.isSymbolicLink(), () => false)
const info = async (key, path) => {
  const s = await stat(path)
  return { key, size: s.size, uploaded: s.mtime.toISOString() }
}
async function missing(path, key) {
  if (!(await exists(path))) throw new Refused(404, `No file ${key}`)
}

/**
 * What GET /?bases says of an encrypted base (*.base.enc), as Highland does: its readable header (line 1, within the
 * first 4,096 bytes, line break included; a BOM and \r\n are read too) with encrypted: true, or why it can't be read.
 */
function encEntry(head, body) {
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

/** What GET /?bases says of a base file, as Highland does: its fields that the file has, or why it can't be read. */
function baseEntry(key, body) {
  if (!body.length) return { key, error: 'Empty file' }
  if (body.length > 1024 * 1024) return { key, error: 'Over 1 MB' }
  let raw
  try {
    raw = load(body.toString('utf8'))
  } catch (e) {
    return { key, error: `Invalid YAML: ${e.reason ?? e.message} (line ${(e.mark?.line ?? 0) + 1})` }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return { key, error: `Not a YAML mapping (it's ${Array.isArray(raw) ? 'a list' : raw === null || raw === undefined ? 'empty' : `a ${typeof raw}`})` }
  const entry = { key }
  for (const f of ['name', 'icon', 'iconColor', 'background', 'welcome'])
    if (['string', 'number', 'boolean'].includes(typeof raw[f])) entry[f] = String(raw[f])
  if (Array.isArray(raw.tables)) entry.tables = raw.tables.length
  return entry
}

// --- Requests ------------------------------------------------------------------------------------------------------
function body(req, max = MAX) {
  return new Promise((done, fail) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size <= max) chunks.push(c)
    })
    req.on('end', () => (size > max ? fail(new Refused(413, `File over ${max / 1024 / 1024} MB`)) : done(Buffer.concat(chunks))))
    req.on('error', fail)
  })
}

// --- The page's session --------------------------------------------------------------------------------------------
// GET /api/?session: the token and the folder, for a page of this origin (server.js connectSelf). It never has CORS
// headers, so another site's page can't read it; one that says where it comes from (Origin, Sec-Fetch-Site) has to be
// this origin. With reconnect, a tab of an earlier run asks: this run then doesn't open another tab.
let reconnected = false
function session(req, url) {
  const site = req.headers['sec-fetch-site']
  const origin = req.headers.origin
  if ((site && site !== 'same-origin' && site !== 'none') || (origin && origin !== `http://${req.headers.host}`))
    throw new Refused(403, 'Only csvmax served here can ask for the session')
  // A tab of this folder only: one of another folder (the port was its own before) leaves this run's tab to open.
  if (url.searchParams.get('reconnect') === rootReal) reconnected = true
  return [200, { key: token, name: basename(rootReal), root: rootReal }]
}

// --- csvmax itself ---------------------------------------------------------------------------------------------------
// Every path outside /api/ is --app's site's, fetched from there as asked (its caching headers too) and sent on.
async function proxy(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new Refused(405, 'Method not allowed')
  // A path on --app's site, never another host (an absolute-form request line).
  if (!req.url.startsWith('/') || req.url.startsWith('//')) throw new Refused(400, 'Bad path')
  if (req.url === '/') {
    res.writeHead(302, { Location: app.pathname })
    return res.end()
  }
  const headers = {}
  for (const h of ['accept', 'accept-language', 'if-none-match', 'if-modified-since', 'cache-control'])
    if (req.headers[h]) headers[h] = req.headers[h]
  let up
  try {
    up = await fetch(`${app.origin}${req.url}`, { method: req.method, headers })
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    return res.end(
      `<!doctype html><meta charset="utf-8"><title>csvmax</title><body style="font:15px system-ui;padding:40px;max-width:560px">` +
        `<h1 style="font-size:18px">Couldn’t load csvmax</h1><p>npx csvmax is serving ${escapeHtml(rootReal)}, but couldn’t fetch csvmax ` +
        `from ${escapeHtml(app.origin)}: ${escapeHtml(e.cause?.code ?? e.message)}. Check your internet connection and reload.</p>`
    )
  }
  // fetch has undone any compression: the length and encoding are this response's own now.
  const out = {}
  for (const [k, v] of up.headers) if (!['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(k)) out[k] = v
  res.writeHead(up.status, out)
  if (!up.body || req.method === 'HEAD') return res.end()
  Readable.fromWeb(up.body).pipe(res)
}
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

async function handle(req, res, url) {
  if (req.method === 'OPTIONS') return [204, '']
  if (req.method === 'GET' && url.pathname === '/api/' && url.searchParams.has('session')) return session(req, url)
  const sent = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer /, ''))
  const mine = Buffer.from(token)
  if (sent.length !== mine.length || !timingSafeEqual(sent, mine)) throw new Refused(401, 'unauthorized')
  let key
  try {
    key = decodeURIComponent(url.pathname.slice('/api/'.length))
  } catch {
    throw new Refused(400, 'Not a file path')
  }

  if (!key) {
    // Stop the local server (server.js stopLocal): this run ends once the answer is sent.
    if (req.method === 'POST' && url.searchParams.has('stop')) {
      res.once('finish', stop)
      return [200, { stopping: true }]
    }
    if (req.method !== 'GET') throw new Refused(405, 'Method not allowed')
    // The page's heartbeat (server.js ping): only that this run is up, without walking the folder.
    if (url.searchParams.has('ping')) return [200, { ok: true }]
    const files = await list()
    if (!url.searchParams.has('bases')) return [200, { count: files.length, files }]
    const bases = []
    for (const f of files.filter((f) => /\.base\.(yaml|enc)$/i.test(f.key))) {
      const bytes = await readFile(join(rootReal, ...f.key.split('/'))).catch(() => Buffer.alloc(0))
      // Encrypted bases as Highland lists them, with the size and time GET / gives.
      bases.push(/\.enc$/i.test(f.key) ? encEntry({ key: f.key, size: f.size, uploaded: f.uploaded, encrypted: true }, bytes) : baseEntry(f.key, bytes))
    }
    return [200, { bases }]
  }

  const path = await pathOf(key)
  if (req.method === 'GET') {
    await missing(path, key)
    const bytes = await readFile(path)
    const type = TYPES[key.split('.').pop().toLowerCase()] ?? 'application/octet-stream'
    return [200, bytes, type.startsWith('text/') || type === 'application/json' ? `${type}; charset=utf-8` : type]
  }
  if (req.method === 'POST') {
    const bytes = await body(req, /\.base\.enc$/i.test(key) ? MAX_ENC : MAX)
    if (!bytes.length) throw new Refused(400, 'The server can’t keep an empty file')
    await mkdir(dirname(path), { recursive: true })
    // Written beside it, then moved over it: a reader never sees half a file.
    const temp = join(dirname(path), `.${basename(path)}.csvmax-${randomBytes(4).toString('hex')}`)
    await writeFile(temp, bytes)
    await rename(temp, path)
    return [200, await info(key, path)]
  }
  if (req.method === 'PATCH') {
    let json
    try {
      json = JSON.parse((await body(req)).toString('utf8'))
    } catch {
      throw new Refused(400, 'The body has to be JSON: {"to": "<new path>"}')
    }
    if (typeof json?.to !== 'string') throw new Refused(400, 'The body has to be JSON: {"to": "<new path>"}')
    const to = json.to.replace(/^\/+/, '')
    const target = await pathOf(to)
    await missing(path, key)
    // On a case-insensitive disk a.csv → A.csv finds "A.csv" there already: itself.
    const same = (await exists(target)) && (await realpath(target)) === (await realpath(path))
    if (!same && (await exists(target)) && json.overwrite !== true) throw new Refused(409, `${to} already exists`, { conflicts: [to] })
    await mkdir(dirname(target), { recursive: true })
    await rename(path, target)
    return [200, await info(to, target)]
  }
  if (req.method === 'DELETE') {
    await missing(path, key)
    await unlink(path)
    return [200, { key, deleted: true }]
  }
  throw new Refused(405, 'Method not allowed')
}

// The folder's own port: the same one each run, unless --port names one or it is taken.
const PORTS = [4700, 300]
let port = Number(args.values.port ?? PORTS[0] + (createHash('sha256').update(rootReal).digest().readUInt32BE(0) % PORTS[1]))
const hosts = () => new Set([`127.0.0.1:${port}`, `localhost:${port}`])
const isApi = (url) => url === '/api' || url.startsWith('/api/') || url.startsWith('/api?')
const server = createServer(async (req, res) => {
  const origin = req.headers.origin
  // Across origins only with --direct, where the page is --app's site itself; never for the session.
  if (args.values.direct && origin && ORIGINS.has(origin) && isApi(req.url) && !/[?&]session\b/.test(req.url)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
    if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true')
  }
  res.setHeader('Vary', 'Origin')
  let status, out, type
  try {
    // Only addressed as this machine: a page on another name that resolves here (DNS rebinding) gets nothing.
    if (!hosts().has(req.headers.host)) throw new Refused(403, 'Wrong host')
    if (!isApi(req.url)) {
      if (args.values.direct) throw new Refused(404, 'Not found: with --direct, csvmax is at its own site')
      return await proxy(req, res)
    }
    ;[status, out, type] = await handle(req, res, new URL(req.url, `http://${req.headers.host}`))
  } catch (e) {
    status = e instanceof Refused ? e.status : 500
    out = { error: e instanceof Refused ? e.message : 'Server error', ...(e.extra ?? {}) }
    if (!(e instanceof Refused)) console.error(e)
    if (res.headersSent) return res.end()
  }
  if (Buffer.isBuffer(out) || typeof out === 'string') {
    res.writeHead(status, { 'Content-Type': type ?? 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(out)
  } else {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(out))
  }
})

/** The session of an npx csvmax already on port p ({ key, root }), or null when something else (or nothing) is. */
function running(p) {
  return new Promise((done) => {
    const req = httpRequest({ host: '127.0.0.1', port: p, path: '/api/?session', timeout: 1500 }, (res) => {
      let text = ''
      res.on('data', (c) => (text += c))
      res.on('end', () => {
        try {
          const s = JSON.parse(text)
          done(typeof s?.key === 'string' && typeof s.root === 'string' ? s : null)
        } catch {
          done(null)
        }
      })
    })
    req.on('error', () => done(null))
    req.on('timeout', () => (req.destroy(), done(null)))
    req.end()
  })
}

/** The address to open for the folder on port p with key: csvmax served there, or with --direct --app's site. */
function linkFor(p, key) {
  if (!args.values.direct) return `http://127.0.0.1:${p}${app.pathname}`
  const handoff = Buffer.from(JSON.stringify({ server: `http://127.0.0.1:${p}/api`, key, name: basename(rootReal), root: rootReal })).toString('base64url')
  return `${app.href}#local=${handoff}`
}
function openBrowser(link) {
  const [cmd, ...rest] =
    process.platform === 'darwin' ? ['open', link] : process.platform === 'win32' ? ['cmd', '/c', 'start', '', link] : ['xdg-open', link]
  const child = spawn(cmd, rest, { stdio: 'ignore', detached: true })
  child.on('error', () => console.log('Couldn’t open the browser.'))
  child.unref()
}

// The folder's port, or the next free one; this folder already served there (another npx csvmax in it) is opened as
// it is.
for (let tries = 0; ; tries++) {
  const error = await new Promise((done) => {
    server.once('error', done)
    server.listen(port, '127.0.0.1', () => done(null))
  })
  if (!error) break
  const other = error.code === 'EADDRINUSE' && (await running(port))
  if (other && other.root === rootReal) {
    const link = linkFor(port, other.key)
    console.log(`csvmax is already serving ${rootReal} (another npx csvmax).\n`)
    if (!args.values['no-open']) openBrowser(link)
    console.log(`${args.values['no-open'] ? 'Open' : 'Opening'} it in your browser:\n  ${link}`)
    process.exit(0)
  }
  if (error.code !== 'EADDRINUSE' || args.values.port || tries >= 20) {
    console.error(`csvmax: couldn't listen on 127.0.0.1:${port}: ${error.message}`)
    process.exit(1)
  }
  port++
}

function stop() {
  console.log('\nStopped from csvmax in the browser.')
  server.close()
  server.closeAllConnections()
  process.exit(0)
}

const link = linkFor(port, token)
console.log(`csvmax is serving ${rootReal}\n`)
// A tab of an earlier run on this port asks for the new session within a second or so (server.js): it reconnects,
// and no other tab opens.
if (!args.values.direct) await new Promise((done) => setTimeout(done, 1600))
if (reconnected) console.log('Reconnected the csvmax tab that was open. To open another one, go to:')
else if (!args.values['no-open']) {
  openBrowser(link)
  console.log('Opening it in your browser. If nothing opens, go to:')
} else console.log('Open it in your browser:')
console.log(`  ${link}\n\n${args.values.direct ? 'The link works' : 'It works'} while this runs. Press Ctrl+C to stop.`)
