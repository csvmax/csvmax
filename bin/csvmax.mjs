#!/usr/bin/env node
// npx csvmax [folder]: local mode. Serves a folder on this machine through the file server API in README's "Connect
// to your server" (GET / lists, GET/POST/PATCH/DELETE /<key>, GET /?bases), on 127.0.0.1 only, with a bearer token
// made for this run, and opens csvmax in the browser connected to it (#local= in the URL: Root.vue). Hidden files and
// folders, node_modules and whatever .gitignore files ignore are neither listed nor read nor written.
import { createServer } from 'node:http'
import { readFile, writeFile, readdir, stat, lstat, mkdir, rename, unlink, realpath } from 'node:fs/promises'
import { join, dirname, basename, resolve, sep } from 'node:path'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { spawn } from 'node:child_process'
import { parseArgs } from 'node:util'
import ignore from 'ignore'
import { load } from 'js-yaml'

const HELP = `Usage: npx csvmax [folder] [options]

Opens csvmax in your browser with the folder (default: the current one) as its workspace:
files open from it and save back to it as you edit.

Options:
  --port <n>     port on 127.0.0.1 (default 4747, or the next free one)
  --app <url>    the csvmax to open (default https://csvmax.com/app/)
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
function body(req) {
  return new Promise((done, fail) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size <= MAX) chunks.push(c)
    })
    req.on('end', () => (size > MAX ? fail(new Refused(413, 'File over 10 MB')) : done(Buffer.concat(chunks))))
    req.on('error', fail)
  })
}

async function handle(req, res, url) {
  if (req.method === 'OPTIONS') return [204, '']
  const sent = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer /, ''))
  const mine = Buffer.from(token)
  if (sent.length !== mine.length || !timingSafeEqual(sent, mine)) throw new Refused(401, 'unauthorized')
  let key
  try {
    key = decodeURIComponent(url.pathname.slice(1))
  } catch {
    throw new Refused(400, 'Not a file path')
  }

  if (!key) {
    if (req.method !== 'GET') throw new Refused(405, 'Method not allowed')
    // The page's heartbeat (server.js ping): only that this run is up, without walking the folder.
    if (url.searchParams.has('ping')) return [200, { ok: true }]
    const files = await list()
    if (!url.searchParams.has('bases')) return [200, { count: files.length, files }]
    const bases = []
    for (const f of files.filter((f) => /\.base\.yaml$/i.test(f.key)))
      bases.push(baseEntry(f.key, await readFile(join(rootReal, ...f.key.split('/'))).catch(() => Buffer.alloc(0))))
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
    const bytes = await body(req)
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

let port = Number(args.values.port ?? 4747)
const hosts = () => new Set([`127.0.0.1:${port}`, `localhost:${port}`])
const server = createServer(async (req, res) => {
  const origin = req.headers.origin
  if (origin && ORIGINS.has(origin)) {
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
    ;[status, out, type] = await handle(req, res, new URL(req.url, `http://${req.headers.host}`))
  } catch (e) {
    status = e instanceof Refused ? e.status : 500
    out = { error: e instanceof Refused ? e.message : 'Server error', ...(e.extra ?? {}) }
    if (!(e instanceof Refused)) console.error(e)
  }
  if (Buffer.isBuffer(out) || typeof out === 'string') {
    res.writeHead(status, { 'Content-Type': type ?? 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(out)
  } else {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(out))
  }
})

// The next free port when it is taken, unless --port named one.
for (let tries = 0; ; tries++) {
  const error = await new Promise((done) => {
    server.once('error', done)
    server.listen(port, '127.0.0.1', () => done(null))
  })
  if (!error) break
  if (error.code !== 'EADDRINUSE' || args.values.port || tries >= 20) {
    console.error(`csvmax: couldn't listen on 127.0.0.1:${port}: ${error.message}`)
    process.exit(1)
  }
  port++
}

const handoff = Buffer.from(JSON.stringify({ server: `http://127.0.0.1:${port}`, key: token, name: basename(rootReal), root: rootReal })).toString('base64url')
const link = `${app.href}#local=${handoff}`
console.log(`csvmax is serving ${rootReal}\n`)
if (!args.values['no-open']) {
  const [cmd, ...rest] =
    process.platform === 'darwin' ? ['open', link] : process.platform === 'win32' ? ['cmd', '/c', 'start', '', link] : ['xdg-open', link]
  const child = spawn(cmd, rest, { stdio: 'ignore', detached: true })
  child.on('error', () => console.log('Couldn’t open the browser.'))
  child.unref()
  console.log('Opening it in your browser. If nothing opens, go to:')
} else console.log('Open it in your browser:')
console.log(`  ${link}\n\nThe link works while this runs. Press Ctrl+C to stop.`)
