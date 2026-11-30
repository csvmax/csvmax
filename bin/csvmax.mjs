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
import { stat, realpath } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { Readable } from 'node:stream'
import { spawn } from 'node:child_process'
import { parseArgs } from 'node:util'
import { createApi, Refused } from '../server/api.js'
import { folderStore } from '../server/folder.js'
import { toRequest, send } from '../server/node.js'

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
// The pages that may call this server: csvmax's own sites, its dev server, and --app's.
const ORIGINS = new Set(['https://csvmax.com', 'https://csv-max.web.app', 'http://localhost:5173', app.origin])
// The folder's file server API, as the Cloudflare Worker and the mock server have it (server/api.js).
const api = createApi({ store: folderStore(rootReal), space: 'local', local: true, tokens: new Map([[token, { key: 'local', access: 'read-write' }]]) })
const authorized = (req) => {
  const sent = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer /, ''))
  const mine = Buffer.from(token)
  return sent.length === mine.length && timingSafeEqual(sent, mine)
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

// The page's own requests, which only npx csvmax has: GET /api/?session (before any key), and with the key the
// heartbeat (GET /api/?ping, without walking the folder) and stopping this run (POST /api/?stop, once answered).
function local(req, res, url) {
  if (req.method === 'OPTIONS') return null
  if (req.method === 'GET' && url.searchParams.has('session')) return session(req, url)
  if (!url.searchParams.has('ping') && !url.searchParams.has('stop')) return null
  if (!authorized(req)) throw new Refused(401, 'unauthorized')
  if (req.method === 'GET' && url.searchParams.has('ping')) return [200, { ok: true }]
  if (req.method === 'POST' && url.searchParams.has('stop')) {
    res.once('finish', stop)
    return [200, { stopping: true }]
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
  let status, out
  try {
    // Only addressed as this machine: a page on another name that resolves here (DNS rebinding) gets nothing.
    if (!hosts().has(req.headers.host)) throw new Refused(403, 'Wrong host')
    if (!isApi(req.url)) {
      if (args.values.direct) throw new Refused(404, 'Not found: with --direct, csvmax is at its own site')
      return await proxy(req, res)
    }
    const url = new URL(req.url, `http://${req.headers.host}`)
    const mine = url.pathname === '/api/' ? local(req, res, url) : null
    if (!mine) return await send(res, await api.handle(toRequest(req), url.pathname.slice('/api'.length)))
    ;[status, out] = mine
  } catch (e) {
    status = e instanceof Refused ? e.status : 500
    out = { error: e instanceof Refused ? e.message : 'Server error' }
    if (!(e instanceof Refused)) console.error(e)
    if (res.headersSent) return res.end()
  }
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(out))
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
