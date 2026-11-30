// Connect to your server: the user's own file server, its requests and what this browser keeps about it.
// GET <url>/ lists the files, GET <url>/<key> reads one, POST <url>/<key> writes one, PATCH <url>/<key> renames or
// moves one and DELETE <url>/<key> deletes one; every request sends
// Authorization: Bearer <token>. See SERVER-API.md.
import { ref, shallowRef, computed } from 'vue'
import { RASTER } from './images.js'

const CONNECTION_KEY = 'csvmax:server'
// The last server files opened, per server URL: { [url]: key[] }, newest first.
const RECENT_KEY = 'csvmax:server-recent'
// The view of each server CSV file (a CSVY file keeps its own), by URL and key: { [url\nkey]: view }.
const VIEWS_KEY = 'csvmax:server-views'
const RECENT = 5
const VIEWS = 100
// The server's limit. It may count a megabyte as a million bytes; then it says so with a 413.
export const MAX_BYTES = 10 * 1024 * 1024
// An encrypted base (sealed.js) is one file holding a base and all its tables: Highland takes it up to 25 MB.
const MAX_SEALED = 25 * 1024 * 1024

const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
const write = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

// A connection made by an ?open= link (Root.vue): kept in sessionStorage, for this browser tab only, in place of the
// one in localStorage, which stays as it is and is back in the next tab or visit.
const TAB_KEY = 'csvmax:server-tab'
const readTab = () => {
  try {
    return JSON.parse(sessionStorage.getItem(TAB_KEY))
  } catch {
    return null
  }
}
const writeTab = (value) => {
  try {
    if (value === null) sessionStorage.removeItem(TAB_KEY)
    else sessionStorage.setItem(TAB_KEY, JSON.stringify(value))
  } catch {}
}
const valid = (c) => (c && typeof c.url === 'string' && typeof c.token === 'string' ? c : null)
// The demo's connection is never kept (see use): one an older version kept is dropped here, so the page opens as if
// it had never been tried.
if (read(CONNECTION_KEY)?.demo === true) write(CONNECTION_KEY, null)
if (readTab()?.demo === true) writeTab(null)
const tabbed = valid(readTab())
/**
 * { url, token, demo?, tab?, local? } while connected, else null. demo: the demo (whoami said so when connecting), kept
 * in this page's memory only; tab: an ?open= link's connection, or local mode's, for this browser tab only; local:
 * { name, root } of the folder npx csvmax serves (connectLocal).
 */
export const connection = ref(tabbed ? { ...tabbed, tab: true } : valid(read(CONNECTION_KEY)))
const same = (a, b) => !!a && !!b && a.url === b.url && a.token === b.token

// --- Demo mode -------------------------------------------------------------
// The demo is Highland's space named "demo" with a read-only key (GET /?whoami). Nothing is written to the server
// then: a file saved is kept in this page's memory instead (kept), where it reads and lists as saved, and a reload
// or another connection drops it. Moving, deleting and making a file public are refused before they are sent
// (request), and the app disables Upload, New file, Rename, Move and Delete with DEMO_OFF as the reason.
export const DEMO_OFF = 'Not available in the demo'
export const demo = ref(connection.value?.demo === true)
const isDemoInfo = (info) => info?.space === 'demo' && info.access === 'read-only'
const kept = new Map()
const keptViews = new Map()
let keptRecent = []
// Views and recent files of the demo, or of a link's connection (which may be another space at the same URL as the
// user's own), stay in memory too: the browser's own are left as they are. Local mode's are kept, by folder.
const inMemory = () => demo.value || (!!connection.value?.tab && !connection.value.local)
// What recent files, views and moves are kept under: the server's URL, or in local mode the folder (its port and
// token change from run to run, and another folder may get the same port).
const storeId = () => (connection.value.local ? `local:${connection.value.local.root}` : connection.value.url)
/** Whether connection is the demo, whoami asked when the flag doesn't say so yet. */
const isDemo = async (conn = connection.value) => (same(conn, connection.value) && demo.value) || isDemoInfo(await serverInfo(conn))

/**
 * Make conn the connection (null: none): the demo's memory starts empty, and it is stored for this tab (a link's) or
 * for this browser. The demo's is stored nowhere, however it was reached: a reload is the browser's own connection
 * again (only a URL with its ?open= link reconnects it). Leaving a link's or the demo's connection leaves the
 * browser's own as it is.
 */
function use(conn) {
  const wasOwn = !!connection.value && !connection.value.tab && !demo.value
  kept.clear()
  keptViews.clear()
  keptRecent = []
  keptLink = ''
  connection.value = conn
  stopped.value = false
  stoppedHere.value = false
  accessEnded.value = false
  demo.value = conn?.demo === true
  writeTab(conn?.tab && !conn.demo ? conn : null)
  if (conn ? !conn.tab && !conn.demo : wasOwn) write(CONNECTION_KEY, conn)
}

// --- Local mode: is npx csvmax still running? -------------------------------------------------------------------------
// The folder's server ends with npx csvmax (Ctrl+C, a closed terminal), and with it every save. While the tab shows,
// it is asked every few seconds (GET /?ping, which the CLI answers without reading the folder), and every request's
// answer says so too: stopped is true while it can't be reached or refuses the key (a new run on the same port has its
// own), false again once it answers. A new run has a new key: a page npx csvmax serves itself (local.self) asks it for
// the new session every second while stopped and goes on with it (reconnect), when it serves the same folder; one on
// csvmax.com (--direct) only comes back from a pause (a laptop asleep), as the new run opens its own tab.
export const STOPPED = 'npx csvmax stopped'
export const stopped = ref(false)
// Stopped from this tab (stopLocal), rather than in its terminal: StoppedDialog says so.
export const stoppedHere = ref(false)
const PING = 4000
function heard(conn, ok) {
  if (!conn.local || !same(conn, connection.value)) return
  stopped.value = !ok
  if (ok) stoppedHere.value = false
}
// A frozen npx csvmax (Ctrl+Z, a stuck machine) still has its port open: the request hangs rather than fails, so one
// unanswered for PING_WAIT counts as stopped. One ping at a time.
const PING_WAIT = 3000
let pinging = false
let pinged = 0
async function ping() {
  const conn = connection.value
  if (pinging || !conn?.local || document.visibilityState !== 'visible') return
  pinging = true
  pinged = Date.now()
  try {
    const res = await fetch(`${conn.url}/?ping`, {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${conn.token}` },
      signal: AbortSignal.timeout(PING_WAIT),
    })
    heard(conn, res.ok)
  } catch {
    heard(conn, false)
  } finally {
    pinging = false
  }
}
/** Stopped, on a page npx csvmax serves: a new run of it in the same folder gives this tab its key, and saving goes on. */
async function reconnect() {
  const conn = connection.value
  if (pinging) return
  pinging = true
  try {
    const s = await sessionOf(conn.local.root)
    if (!s || s.root !== conn.local.root || !same(conn, connection.value)) return
    conn.token = s.key
    writeTab({ url: conn.url, token: conn.token, tab: true, local: { ...conn.local } })
    stopped.value = false
    stoppedHere.value = false
  } catch {
  } finally {
    pinging = false
  }
}
/**
 * End npx csvmax from the page (POST /?stop): the tab then shows it stopped, as every other one on the folder does, and
 * one it serves itself reconnects to the next run. Throws a ServerError when it doesn't stop (a run older than 0.3).
 */
export async function stopLocal() {
  const conn = connection.value
  let res
  try {
    res = await fetch(`${conn.url}/?stop`, { method: 'POST', cache: 'no-store', headers: { Authorization: `Bearer ${conn.token}` } })
  } catch {
    res = null
  }
  if (res && !res.ok && res.status !== 401)
    throw new ServerError('This npx csvmax can’t be stopped from the page (it is older than 0.3). Press Ctrl+C in its terminal.')
  if (!same(conn, connection.value)) return
  stopped.value = true
  stoppedHere.value = true
}
setInterval(() => {
  if (document.visibilityState !== 'visible') return
  if (stopped.value && connection.value?.local?.self) reconnect()
  else if (accessEnded.value) recheckAccess()
  else if (Date.now() - pinged >= PING) ping()
}, 1000)
document.addEventListener('visibilitychange', ping)
addEventListener('focus', ping)

// The ?open= link the page came from, kept in the address bar unless the link said strip (Root.vue): every page URL
// keeps it (withLink), so a reload opens the link again, afresh. Dropped with another connection.
let keptLink = ''
export const keepLink = (open) => (keptLink = open)
export const withLink = (url) => (keptLink ? `${url}${url.includes('?') ? '&' : '?'}open=${keptLink}` : url)
// The server's name in the app's words (Files on …, Delete … from …): its host, or local mode's folder name.
export const host = computed(() => {
  try {
    return connection.value && (connection.value.local?.name ?? new URL(connection.value.url).host)
  } catch {
    return ''
  }
})

/** The URL as typed, without trailing slashes; throws a ServerError when it isn't an http(s) URL. */
export function normalUrl(url) {
  let u
  try {
    u = new URL(url.trim())
  } catch {
    throw new ServerError('Enter the server’s full URL, starting with https://.')
  }
  if (!/^https?:$/.test(u.protocol)) throw new ServerError('The URL has to start with https:// or http://.')
  // Highland's MCP endpoint (…/mcp) pasted for the server: the files are at its root.
  u.pathname = u.pathname.replace(/\/mcp\/?$/, '')
  return u.href.replace(/\/+$/, '')
}

// Messages read after "Not saved: " or "Couldn't open …: ". A failed fetch is 'offline' or UNREACHABLE
// (down, wrong address, or no CORS: the browser doesn't tell which); status is the HTTP one, 0 without.
const UNREACHABLE = 'couldn’t reach the server'
export class ServerError extends Error {
  // reason: the server's own words ({"error": …}), when it gave any.
  constructor(message, status = 0, reason = '') {
    super(message)
    this.status = status
    this.reason = reason
  }
}

const encodeKey = (key) => key.split('/').map(encodeURIComponent).join('/')

// The app's own URL path, /app/ (Vite's base): the page with no file open. Every page URL is under it, never at the
// host's root, and names no host: the app runs at csv-max.web.app/app/ and behind csvmax.com/app/ alike.
export const homePath = import.meta.env.BASE_URL
// The page's own URL for a server file: /app/f/<key>, each folder and the name encoded. Only the path, never the
// server's URL or token: a link opens the file on whatever server the browser is connected to.
export const pagePath = (key) => `${homePath}f/${encodeKey(key)}`
/** The key in a page path made by pagePath, or null when the path isn't one. */
export function keyFromPath(path) {
  const m = path.startsWith(homePath) && path.slice(homePath.length).match(/^f\/(.+)$/)
  if (!m) return null
  try {
    return m[1].split('/').map(decodeURIComponent).join('/')
  } catch {
    return null
  }
}

// json: a body to send as JSON; query: what follows the path (?public), as it is.
async function request(conn, key, { json, query = '', ...init } = {}) {
  // Nothing but reads goes to the demo's server, whatever asks.
  if (init.method && init.method !== 'GET' && (await isDemo(conn))) throw new ServerError('not available in the demo')
  // A Cloudflare Access login's redirect to its sign-in page is kept as it comes (opaqueredirect), not followed.
  const viaAccess = conn.token === ACCESS_TOKEN
  let res
  try {
    res = await fetch(`${conn.url}/${encodeKey(key)}${query}`, {
      ...init,
      ...(json ? { body: JSON.stringify(json) } : {}),
      ...(viaAccess ? { redirect: 'manual' } : {}),
      cache: 'no-store',
      headers: { Authorization: `Bearer ${conn.token}`, ...(json ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    })
  } catch {
    // A local folder is on this computer: offline or not, it is unreachable only once npx csvmax has stopped.
    if (conn.local) throw (heard(conn, false), new ServerError(STOPPED))
    if (!navigator.onLine) throw new ServerError('offline')
    if (viaAccess) throw (endAccess(conn), new ServerError(ACCESS_ENDED))
    const page = location.protocol === 'https:'
    const plain = /^http:\/\/(?!localhost[:/]|127\.0\.0\.1[:/]|\[::1\])/.test(`${conn.url}/`)
    throw new ServerError(page && plain ? 'the browser blocks http:// servers from an https page' : UNREACHABLE)
  }
  // A 401 from a local folder's port: npx csvmax stopped, and another run (with another key) has the port now.
  heard(conn, res.status !== 401)
  if (conn.local && res.status === 401) throw new ServerError(STOPPED, 401)
  if (viaAccess && (res.type === 'opaqueredirect' || res.status === 401)) throw (endAccess(conn), new ServerError(ACCESS_ENDED, 401))
  if (res.ok) return res
  let reason = ''
  let body = null
  try {
    body = await res.json()
    reason = body?.error ?? ''
  } catch {}
  const s = res.status
  throw Object.assign(new ServerError(
    s === 401 || s === 403
      ? `the server refused the token (${s})`
      : s === 413
        ? 'file over 10 MB'
        : s === 415
          ? 'the server only takes UTF-8 text without null characters'
          : s === 404
            ? 'not found on the server (404)'
            : `${reason || 'server error'} (${s})`,
    s,
    reason
  ), { body })
}

/** [{ key, size, uploaded }] on the server. */
export async function listFiles(conn = connection.value) {
  const res = await request(conn, '')
  let data
  try {
    data = await res.json()
  } catch {}
  if (!Array.isArray(data?.files)) throw new ServerError('That doesn’t look like a file server: GET / didn’t return a list of files.')
  const files = data.files.filter((f) => f && typeof f.key === 'string')
  if (!kept.size || !same(conn, connection.value)) return files
  // The demo's files saved in memory, as if on the server.
  const entry = ({ key, size, uploaded }) => ({ key, size, uploaded })
  const listed = files.map((f) => (kept.has(f.key) ? entry(kept.get(f.key)) : f))
  return [...listed, ...[...kept.values()].filter((k) => !files.some((f) => f.key === k.key)).map(entry)]
}

/**
 * The space's bases in one request (Highland's GET /?bases, with its csvmax module): [{ key, size?, uploaded?, name?, icon?,
 * iconColor?, background?, welcome?, tables?, error? }] as the server has them (size and uploaded as GET / gives them), each field only when the file has it, or null when
 * the server doesn't answer it (a 404, or anything else than { bases: [...] }: a server that ignores ?bases sends its
 * list of files). Other failures throw a ServerError. base.js basesInfo uses it.
 */
export async function listBases(conn = connection.value) {
  let res
  try {
    res = await request(conn, '', { query: '?bases' })
  } catch (e) {
    if (e.status === 404) return null
    throw e
  }
  const data = await res.json().catch(() => null)
  return Array.isArray(data?.bases) ? data.bases.filter((b) => b && typeof b === 'object' && typeof b.key === 'string') : null
}
/**
 * A file to open: { entry, content }, its entry in the list ({ key, size, uploaded }) and its text read after it (never
 * older than the entry), or null when the server doesn't have it. In the demo the text is read without the list (the
 * demo's is hundreds of files): entry is { key, later: true } then, which the first change check after it replaces
 * with the list's (App serverChange, BaseApp serverBase), taking that version for the one opened.
 */
export async function fetchFile(key) {
  if (vault.has(key)) return { entry: vaultEntry(key), content: vault.get(key).text }
  if (demo.value && !kept.has(key)) {
    try {
      return { entry: { key, later: true }, content: await readFile(key) }
    } catch (e) {
      if (e.status === 404) return null
      throw e
    }
  }
  const entry = (await listFiles()).find((f) => f.key === key) ?? null
  return entry && { entry, content: await readFile(key) }
}
/** Whether key is a demo file saved in this page's memory (which the server's answers don't have). */
export const keptInPage = (key) => kept.has(key)
/** The demo files saved in this page's memory, as [{ key, size, uploaded }] (listFiles lists them with the server's). */
export const keptFiles = () => [...kept.values()].map(({ key, size, uploaded }) => ({ key, size, uploaded }))

/** A file's text, exactly as stored (in the demo, as saved in memory; an encrypted base's table, in the vault). */
export async function readFile(key) {
  if (vault.has(key)) return vault.get(key).text
  if (kept.has(key)) return kept.get(key).text
  return (await request(connection.value, key)).text()
}

/**
 * A file's first line, read only that far (the rest of the download is canceled): at most max bytes, without its line
 * break, a BOM or a \r. Throws a ServerError when it can't be read, and an Error when there is no line break in max.
 */
export async function readHead(key, max = 4096) {
  const cut = (t) => {
    const i = t.indexOf('\n')
    if (i < 0 || new TextEncoder().encode(t.slice(0, i + 1)).length > max) throw new Error('no line break in its first 4,096 bytes')
    return t.slice(0, i).replace(/^\uFEFF/, '').replace(/\r$/, '')
  }
  if (kept.has(key)) return cut(kept.get(key).text)
  const res = await request(connection.value, key)
  const reader = res.body.getReader()
  let bytes = new Uint8Array(0)
  try {
    while (bytes.length < max && !bytes.includes(10)) {
      const { done, value } = await reader.read()
      if (done) break
      const next = new Uint8Array(bytes.length + value.length)
      next.set(bytes)
      next.set(value, bytes.length)
      bytes = next
    }
  } finally {
    reader.cancel().catch(() => {})
  }
  return cut(new TextDecoder().decode(bytes.subarray(0, max)))
}

// --- Encrypted bases' tables -----------------------------------------------------------------------------------------
// An encrypted base (BaseApp, sealed.js) keeps its tables' CSVY text in this tab's memory under keys that name no
// server file (<base key>#<table id>.csvy): reading and writing one never makes a request. The base's owner (onWrite)
// hears of each write and saves the whole encrypted file itself.
const vault = new Map()
let vaultStamp = 0
/** Whether key is an encrypted base's table, kept in this tab's memory. */
export const inVault = (key) => vault.has(key)
/** Put an encrypted base's table in the vault (or replace its text from outside, as a merge does); its entry. */
export function vaultPut(key, text, onWrite) {
  const entry = { key, size: new Blob([text]).size, uploaded: `vault-${++vaultStamp}`, text, onWrite: onWrite ?? vault.get(key)?.onWrite }
  vault.set(key, entry)
  return { key, size: entry.size, uploaded: entry.uploaded }
}
/** An encrypted base's table's entry ({ key, size, uploaded }), or null. */
export const vaultEntry = (key) => (vault.has(key) ? (({ key, size, uploaded }) => ({ key, size, uploaded }))(vault.get(key)) : null)
export const vaultDrop = (key) => vault.delete(key)

/** A Server path value's text: a key read with the token, a public URL without it. */
export async function readValue(value) {
  if (!isUrlValue(value)) return readFile(value)
  let res
  try {
    res = await fetch(value.trim(), { cache: 'no-store', referrerPolicy: 'no-referrer' })
  } catch {
    throw new ServerError(navigator.onLine ? UNREACHABLE : 'offline')
  }
  if (res.status === 404) throw new ServerError('not found at its public link (404)', 404)
  if (!res.ok) throw new ServerError(`the public link answered ${res.status}`, res.status)
  return res.text()
}

/**
 * What the server says about the token (Highland's GET /?whoami): { space, access, modules }, or null for a
 * server that isn't Highland (it answers with something else) or can't be reached. Kept per URL and token.
 */
const infos = new Map()
export function serverInfo(conn = connection.value) {
  if (!conn) return Promise.resolve(null)
  const id = `${conn.url}\n${conn.token}`
  if (!infos.has(id))
    infos.set(
      id,
      request(conn, '', { query: '?whoami' })
        .then((res) => res.json())
        .then((info) => (info && typeof info.space === 'string' && typeof info.access === 'string' ? info : null))
        .catch(() => (infos.delete(id), null))
    )
  return infos.get(id)
}

/** Whether the server is Highland: it answers whoami, and isn't csvmax's own (server/api.js says server: "csvmax"). */
export const isHighland = async (conn) => {
  const info = await serverInfo(conn)
  return !!info && info.server !== 'csvmax'
}

// --- csvmax's own server (server/api.js) ------------------------------------------------------------------------------
// The page csvmax's Cloudflare Worker serves is told where its file server is (<meta name="csvmax-server">), so the
// Connect form has it filled in and asks only for a key. Its admin key (whoami admin) manages the others (KeysDialog).
const hostedMeta = document.querySelector('meta[name="csvmax-server"]')
export const hostedUrl = hostedMeta?.content ? new URL(hostedMeta.content, location.origin).href.replace(/\/+$/, '') : ''
// Behind Cloudflare Access (data-access): the login stands in for a key (server/access.js), so the page connects to
// its server at load with ACCESS_TOKEN, a stand-in the server doesn't know (it goes by the login's cookie).
export const hostedAccess = !!hostedUrl && !!hostedMeta?.hasAttribute('data-access')
export const ACCESS_TOKEN = 'cloudflare-access'
// The login ran out (Access sends its sign-in page instead, or the server refuses its token): AccessDialog locks the
// page until it works again, asked every few seconds while the tab shows (signed in again in another tab), when the
// saves that couldn't go are made (App and BaseApp watch it).
export const ACCESS_ENDED = 'your Cloudflare Access sign-in has ended'
export const accessEnded = ref(false)
const endAccess = (conn) => same(conn, connection.value) && (accessEnded.value = true)
let accessAsked = 0
async function recheckAccess() {
  const conn = connection.value
  if (Date.now() - accessAsked < 3000 || conn?.token !== ACCESS_TOKEN) return
  accessAsked = Date.now()
  try {
    const res = await fetch(`${conn.url}/?whoami`, { cache: 'no-store', redirect: 'manual', headers: { Authorization: `Bearer ${conn.token}` } })
    if (res.ok && same(conn, connection.value)) accessEnded.value = false
  } catch {}
}
/** Whether the connection is a Cloudflare Access login: Disconnect is Log out then (it would connect again at load). */
export const viaAccess = computed(() => connection.value?.token === ACCESS_TOKEN)
/** Log out of Cloudflare Access: this browser forgets the connection, and the page goes to Access's logout. */
export function logOutAccess() {
  use(null)
  location.assign('/cdn-cgi/access/logout')
}
/** Connect to this page's server with its Cloudflare Access login, kept for this browser as a key's would be. */
export async function connectAccess() {
  const { conn, info } = await whoamiCheck(hostedUrl, ACCESS_TOKEN)
  use({ ...conn, demo: isDemoInfo(info) })
}
// File history (csvmax's server on Cloudflare: whoami modules.history): the versions a file's saves replaced.
/** Whether the server keeps file history. */
export const hasHistory = async () => !!connection.value && !demo.value && (await serverInfo())?.modules?.history === true
/** A file's kept versions, newest first: [{ version, size, uploaded }] (Highland's { id, time } read as those). */
export const listVersions = async (key) =>
  ((await (await request(connection.value, key, { query: '?history' })).json()).versions ?? []).map((v) => ({ ...v, version: v.version ?? v.id, uploaded: v.uploaded ?? v.time }))
/** A kept version's text. */
export const readVersion = async (key, version) => (await request(connection.value, key, { query: `?version=${encodeURIComponent(version)}` })).text()
/** Put a kept version back as the file (the server keeps the one it replaces): { key, size, uploaded }. */
export async function restoreVersion(key, version) {
  listed = null
  return (await request(connection.value, key, { method: 'POST', query: `?restore=${encodeURIComponent(version)}` })).json()
}

/** The server's named keys: [{ id, name, access, created }]. */
export const listKeys = async () => (await (await request(connection.value, '', { query: '?keys' })).json()).keys ?? []
/** Make a key: { key: { id, name, access, created }, token }; the token is never shown again. */
export const createKey = async (name, access) =>
  (await request(connection.value, '', { method: 'POST', query: '?keys', json: { name, access } })).json()
export const revokeKey = (id) => request(connection.value, '', { method: 'DELETE', query: `?keys=${encodeURIComponent(id)}` })

/**
 * The public URL of a file (or, with folder, a folder) on the server, made public first when it isn't yet:
 * GET /<key>?public reads its link (one through a public folder included), POST /<key>?public turns one on.
 * Throws a ServerError saying why not (a read-only key, the public module off, a server without public links);
 * nothing is posted to a server whose GET doesn't answer as Highland does.
 */
export async function publicUrl(key, folder = false) {
  const path = folder ? `${pathKey(key)}/` : pathKey(key)
  let info = await publicLink(path)
  if (!info.public) info = await publicLink(path, true)
  if (!info.public || typeof info.url !== 'string') throw new ServerError('the server didn’t give it a public link')
  return info.url
}
/**
 * A file's public link (a folder's: path ending in "/"), as Highland's ?public gives it: { path, public, url?, thumbUrl?,
 * renderedUrl?, via?, ownUrl? }. on true turns it on (POST), false off (DELETE); left out, it is read. Throws a
 * ServerError saying why not.
 */
export async function publicLink(path, on) {
  let res
  try {
    res = await request(connection.value, path, { method: on === undefined ? 'GET' : on ? 'POST' : 'DELETE', query: '?public' })
  } catch (e) {
    if (e.status === 403 && /read-only/i.test(e.reason)) throw new ServerError('the key is read-only, so it can’t make files public', 403, e.reason)
    if (e.status === 403 && /public module/i.test(e.reason)) throw new ServerError('public links are off on this server', 403, e.reason)
    if (e.status === 404) throw new ServerError('not found on the server (404)', 404, e.reason)
    if (e.status === 409) throw new ServerError(e.reason || 'it is public through its folder', 409, e.reason)
    throw e
  }
  let info = null
  try {
    info = await res.json()
  } catch {}
  if (typeof info?.public !== 'boolean') throw new ServerError('the server doesn’t make public links')
  return info
}

// --- Server path cells ---------------------------------------------------
// A Server path column's cells hold a file's key (or a folder's, a prefix of keys) from the server root, as
// SQL reports name files: personal/books/notes/dune.md. With "Allow multiple", one per line. With "Store public
// URLs", a value is the file's public URL instead (https://…/p/<id>/dune.md), which needs no token to read.

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i
/** A cell's text as a key: no spaces around it, no slashes before or after. */
export const pathKey = (text) => String(text ?? '').trim().replace(/^\/+|\/+$/g, '')
/** Whether a value is a URL (a public link) rather than a key. */
export const isUrlValue = (value) => /^https?:\/\//i.test(String(value ?? '').trim())
/** A Server path cell's values, one per line, blank lines left out: keys (pathKey), or URLs as they are. */
export const pathValues = (text) =>
  String(text ?? '')
    .split(/\r?\n/)
    .map((v) => (isUrlValue(v) ? v.trim() : pathKey(v)))
    .filter(Boolean)
/** The first of a cell's values, or '': what Main image and main content use. */
export const firstValue = (text) => pathValues(text)[0] ?? ''
// A URL's path without its query, or the key.
const pathOf = (value) => {
  if (!isUrlValue(value)) return pathKey(value)
  try {
    return new URL(value.trim()).pathname
  } catch {
    return value
  }
}
export const isImageKey = (value) => IMAGE.test(pathOf(value))
export const isMarkdownKey = (value) => /\.md$/i.test(pathOf(value))
/** The file's or folder's own name, its last part (a URL's decoded). */
export function baseName(value) {
  const name = pathOf(value).replace(/\/+$/, '').split('/').at(-1)
  try {
    return isUrlValue(value) ? decodeURIComponent(name) : name
  } catch {
    return name
  }
}
// A Highland public link: /p/<id>/…, whose ?thumb is its thumbnail (or redirects to the image when it has none).
const PUBLIC_LINK = /^https?:\/\/[^/]+\/p\/[0-9a-f]+\//i
const publicThumb = (value) => (PUBLIC_LINK.test(value) && !/\.svg$/i.test(pathOf(value)) ? `${value}?thumb` : null)
/** A small version of an image value for the card popup's file lists: a public link's ?thumb, else the image itself. */
export const thumbOf = (value) => (publicThumb(value) ? Promise.resolve(publicThumb(value)) : imageUrl(value))
/** Every folder files are in, from their keys' prefixes: a/b/c.md is in a and a/b. Sorted. */
export const foldersOf = (files) =>
  [...new Set(files.flatMap((f) => f.key.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))))].sort()
/** Whether key is a file in files, or (folder) a folder holding some. */
export const existsIn = (files, key, folder = false) =>
  folder ? files.some((f) => f.key.startsWith(`${key}/`)) : files.some((f) => f.key === key)

// Images of Server path cells as object URLs, by server URL and key: each is downloaded once and kept (or its
// failure) until forgetImages, when another file or base opens.
const images = new Map()
/**
 * An image file as an object URL for <img>. Rejects with a ServerError saying why not: missing, refused, or sent as
 * text (a server keeping text only, as Highland does with its binary module off).
 */
export function imageUrl(key) {
  // A public URL loads as it is, without the token.
  if (isUrlValue(key)) return Promise.resolve(key.trim())
  return download(key)
}
// query: '' for the image, '?thumb' for its thumbnail: two entries, each downloaded once.
function download(key, query = '') {
  const id = `${connection.value?.url}\n${key}${query}`
  let url = images.get(id)
  if (!url) {
    url = (async () => {
      if (!connection.value) throw new ServerError('not connected')
      let res
      try {
        res = await request(connection.value, key, { query })
      } catch (e) {
        if (e.status === 403) throw new ServerError(`the server refused to send it (403${e.reason ? `: ${e.reason}` : ''})`, 403)
        throw e
      }
      const type = (res.headers.get('content-type') ?? '').toLowerCase()
      const bytes = await res.arrayBuffer()
      // Sent as text, or text whatever its type says (an SVG is text, and an image).
      if (/^(text\/|application\/(json|xml|yaml|toml))/.test(type) || (!type.includes('svg') && isText(bytes)))
        throw new ServerError('the server sent text, not an image: it has to keep binary files')
      return URL.createObjectURL(new Blob([bytes], { type: type.startsWith('image/') ? type : '' }))
    })()
    url.catch(() => {})
    images.set(id, url)
  }
  return url
}
const isText = (bytes) => {
  try {
    return !new TextDecoder('utf-8', { fatal: true }).decode(bytes).includes('\0')
  } catch {
    return false
  }
}
export function forgetImages() {
  for (const url of images.values()) url.then(URL.revokeObjectURL, () => {})
  images.clear()
  imageRatios.clear()
  thumbs = null
}

// Highland's thumbnails (its thumbnails module): GET /<key>?thumb is a 320 px WebP of an image, and GET / marks the
// images that have one for their current version with "thumb": true. Which ones do is read from the list once, the
// first time a card asks, and kept until forgetImages, as the images are: { url, keys: Promise<Set> }.
let thumbs = null
/**
 * A thumbnail of an image value for S and M cards, or null when it has none (load the image instead): a key's ?thumb
 * when the server lists it with "thumb": true and sends it, a public link's ?thumb (which redirects to the image when
 * there is none). Never rejects.
 */
export async function thumbUrl(value) {
  if (isUrlValue(value)) return publicThumb(value.trim())
  const url = connection.value?.url
  if (thumbs?.url !== url) thumbs = { url, files: fileList().then((files) => new Map(files.map((f) => [f.key, f])), () => new Map()) }
  const file = (await thumbs.files).get(value)
  if (file?.thumb === true) return download(value, '?thumb').catch(() => null)
  // csvmax's own server keeps the thumbnails csvmax makes: one without is made now, from the image, and kept there.
  if (file && RASTER.test(value) && (await makesThumbs())) return backfillThumb(file)
  return null
}

// --- Thumbnails on csvmax's own server ---------------------------------------------------------------------------------
// It keeps a thumbnail per image (POST /<key>?thumb&of=<uploaded>), but never decodes images: csvmax makes them here, as
// it uploads one, and for an image that has none the first time a card shows it (with a read-write key).
/** Whether this connection takes thumbnails from csvmax. */
export async function makesThumbs(conn = connection.value) {
  const info = conn && !demo.value ? await serverInfo(conn) : null
  return info?.server === 'csvmax' && info.access === 'read-write' && info.modules?.thumbnails === true
}
/** Make key's thumbnail from image (a Blob of its version uploaded at uploaded) and keep it on the server; the thumbnail, or null. */
export async function storeThumb(key, image, uploaded) {
  if (!RASTER.test(key) && !/\.gif$/i.test(key)) return null
  try {
    const { makeThumb } = await import('./images.js')
    const thumb = await makeThumb(image)
    await request(connection.value, key, { method: 'POST', body: thumb, query: `?thumb&of=${encodeURIComponent(uploaded)}`, headers: { 'Content-Type': thumb.type } })
    return thumb
  } catch {
    return null
  }
}
// Two at a time: a gallery of a hundred images doesn't decode them all at once.
const lanes = [Promise.resolve(), Promise.resolve()]
let lane = 0
function backfillThumb(file) {
  const i = lane++ % lanes.length
  const job = lanes[i].then(async () => {
    const id = `${connection.value?.url}\n${file.key}?thumb`
    const res = await request(connection.value, file.key)
    const thumb = await storeThumb(file.key, await res.blob(), file.uploaded)
    if (!thumb) return null
    const url = URL.createObjectURL(thumb)
    images.set(id, Promise.resolve(url))
    return url
  })
  lanes[i] = job.catch(() => {})
  return job.catch(() => null)
}
// Images' width / height as image-only cards found them (GalleryView), by the cell's text, until forgetImages: a
// card scrolled back into view keeps its shape instead of starting square again.
export const imageRatios = new Map()

// The list of files for showing Server path cells (is it there?), read at most every few seconds; writes,
// moves and deletes from here read it again.
let listed = null
export function fileList() {
  if (!listed || Date.now() - listed.at > 4000) {
    const mine = (listed = { at: Date.now(), files: listFiles() })
    mine.files.catch(() => listed === mine && (listed = null))
  }
  return listed.files
}

/**
 * Files (or, with folders, the folders they are in) as the rows of a tree: folders first, then files, by name;
 * only matches of query, with the folders holding them open. expanded: folder paths opened by hand. Each row is
 * { type: 'folder' | 'file', path, name, depth, open, file }. The Open file dialog and the Server path picker.
 */
export function fileTree(files, { query = '', expanded = new Set(), folders = false } = {}) {
  const q = query.trim().toLowerCase()
  const root = { folders: new Map(), files: [] }
  const folderAt = (parts) => {
    let node = root
    parts.forEach((p, i) => {
      if (!node.folders.has(p)) node.folders.set(p, { path: parts.slice(0, i + 1).join('/'), folders: new Map(), files: [] })
      node = node.folders.get(p)
    })
    return node
  }
  if (folders) {
    for (const path of foldersOf(files)) if (!q || path.toLowerCase().includes(q)) folderAt(path.split('/'))
  } else {
    for (const f of files) {
      if (q && !f.key.toLowerCase().includes(q)) continue
      folderAt(f.key.split('/').slice(0, -1)).files.push(f)
    }
  }
  const out = []
  const order = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  const walk = (node, depth) => {
    for (const [name, folder] of [...node.folders].sort(([a], [b]) => order(a, b))) {
      const open = !!q || expanded.has(folder.path)
      out.push({ type: 'folder', path: folder.path, name, depth, open, empty: !folder.folders.size && !folder.files.length })
      if (open) walk(folder, depth + 1)
    }
    for (const f of [...node.files].sort((a, b) => order(a.key, b.key)))
      out.push({ type: 'file', path: f.key, name: f.key.split('/').at(-1), depth, file: f })
  }
  walk(root, 0)
  return out
}

// The Server path picker (PathPicker, in App): { value, pick, multi, makePublic, folder, uploadFolder, uploadFirst,
// resolve } while it is open. pickPath opens it with the column's settings (pick, multi, makePublic: its "Store public
// URLs", uploadFolder: its "Upload folder", uploadFirst: "Open uploader first") and folder, where Upload… starts
// when the cell is empty and there is no Upload folder; it resolves to the cell's new text, or null when canceled.
export const pathRequest = shallowRef(null)
export function pickPath(value, { pick = 'all', multi = false, makePublic = false, folder = '', uploadFolder = '', uploadFirst = false } = {}) {
  pathRequest.value?.resolve(null)
  return new Promise((resolve) => {
    pathRequest.value = {
      value,
      pick,
      multi,
      makePublic,
      folder,
      uploadFolder,
      uploadFirst,
      resolve: (path) => {
        pathRequest.value = null
        resolve(path)
      },
    }
  })
}

/** Write a file; { key, size, uploaded } as the server has it now. */
export async function writeFile(key, text) {
  if (vault.has(key)) {
    const info = vaultPut(key, text)
    vault.get(key).onWrite?.(key)
    return info
  }
  if (!text) throw new ServerError('the server can’t keep an empty file')
  if (text.includes('\0')) throw new ServerError('the file has null characters, which the server doesn’t take')
  const max = /\.base\.enc$/i.test(key) ? MAX_SEALED : MAX_BYTES
  if (new Blob([text]).size > max) throw new ServerError(`file over ${max / 1024 / 1024} MB`, 413)
  listed = null
  if (await isDemo()) {
    const info = { key, size: new Blob([text]).size, uploaded: new Date().toISOString() }
    kept.set(key, { ...info, text })
    return info
  }
  return (await request(connection.value, key, { method: 'POST', body: text })).json()
}

/** Upload a file from this computer (a File, any bytes) to key, over one already there; { key, size, uploaded }. */
export async function uploadFile(key, file) {
  if (!file.size) throw new ServerError('the server can’t keep an empty file')
  if (file.size > MAX_BYTES) throw new ServerError('file over 10 MB', 413)
  listed = null
  return (await request(connection.value, key, { method: 'POST', body: file })).json()
}

/**
 * Rename or move a file to key to; with overwrite, over a file already there (without, that is a ServerError with
 * status 409). Its recent entry and kept view follow it, and other tabs of this browser can find it (movedTo).
 */
export async function moveFile(from, to, overwrite = false) {
  if (vault.has(from)) throw new ServerError('an encrypted base’s table isn’t a file on the server')
  listed = null
  await request(connection.value, from, { method: 'PATCH', json: overwrite ? { to, overwrite } : { to } })
  follow(from, to)
}

/** Delete a file; it leaves recent files, and its kept view goes. */
export async function deleteFile(key) {
  if (vault.has(key)) throw new ServerError('an encrypted base’s table isn’t a file on the server')
  listed = null
  await request(connection.value, key, { method: 'DELETE' })
  follow(key, null)
}

// --- Server files (FileManager): csvmax's own file manager, only for a remote server --------------------------------
// Shown while connected to a server that answers GET /?whoami (Highland, or csvmax's own on Cloudflare), unless whoami
// says its files are on this computer ("local": true, npx csvmax) or it is the demo.
/** Whether Server files is offered for this connection. */
export async function remoteFiles(conn = connection.value) {
  if (!conn || conn.local || (same(conn, connection.value) && demo.value)) return false
  const info = await serverInfo(conn)
  return !!info && info.local !== true && !isDemoInfo(info)
}
// The file manager's page: /app/server-files, then what it shows: a folder (/app/server-files/notes/2026/) or a file
// csvmax doesn't open itself (/app/server-files/notes/today.md).
export const filesPath = `${homePath}server-files`
/** What a Server files page path shows: '' for the root, a folder ending in "/" or a file; null when it isn't one. */
export function filesRoute(path) {
  if (path !== filesPath && !path.startsWith(`${filesPath}/`)) return null
  try {
    return path.slice(filesPath.length + 1).split('/').map(decodeURIComponent).join('/')
  } catch {
    return ''
  }
}
/** The page path of a folder ('' for the root, else ending in "/") or a file in Server files. */
export const filesPage = (path) => (path ? `${filesPath}/${encodeKey(path)}` : filesPath)
/**
 * Everything GET / says: { files: [{ key, size, uploaded, thumb?, public?, via? }], publicFolders: ['notes/'],
 * publicSubfolders: [{ key, via }] } (the last two Highland's, and this repository's server's, public folders).
 */
export async function listAll() {
  const res = await request(connection.value, '')
  const data = await res.json().catch(() => null)
  if (!Array.isArray(data?.files)) throw new ServerError('That doesn’t look like a file server: GET / didn’t return a list of files.')
  return { files: data.files.filter((f) => f && typeof f.key === 'string'), publicFolders: data.publicFolders ?? [], publicSubfolders: data.publicSubfolders ?? [] }
}
/** A file's bytes, with the type the server sends. */
export const readBlob = async (key) => (await request(connection.value, key)).blob()
/**
 * Deletes and renames ([{ op: 'delete', path } | { op: 'rename', from, to, overwrite? }], folders ending in "/") in one
 * request (POST / with {"operations": [...]}): all checked first, none run unless all pass. The files moved and
 * deleted take what this browser keeps about them along (recent files, views, the moves other tabs read). A refusal is
 * a ServerError whose body (the server's answer: { failures } or { results }) says why.
 */
export async function bulk(operations) {
  listed = null
  thumbs = null
  const res = await fetchJson('', { method: 'POST', json: { operations } })
  // What ran, ran: also when a later operation failed partway.
  for (const r of res.body?.results ?? []) {
    for (const m of r.moved ?? []) follow(m.from, m.to)
    for (const k of r.deleted ?? []) follow(k, null)
  }
  if (!res.ok) throw Object.assign(new ServerError(res.body?.error ?? `server error (${res.status})`, res.status, res.body?.error ?? ''), { body: res.body })
  return res.body
}
// A request whose refusal's body is wanted as it is (bulk's failures), not only its error.
async function fetchJson(key, init) {
  try {
    const r = await request(connection.value, key, init)
    return { ok: true, status: r.status, body: await r.json().catch(() => null) }
  } catch (e) {
    if (!e.status) throw e
    return { ok: false, status: e.status, body: e.body ?? { error: e.reason || e.message } }
  }
}
/** The images' thumbnails are read from the list again next time (files were uploaded or moved). */
export const forgetThumbs = () => (thumbs = null)

// Files moved (to: the new key) or deleted (to: null) from this browser, per server URL: { [url]: [from, to][] },
// newest last. A tab whose file is gone from the server looks here for where it went.
const MOVES_KEY = 'csvmax:server-moves'
const MOVES = 50
/** What this browser keeps about from goes to to (null: away), and the move is logged. */
function follow(from, to) {
  const url = storeId()
  const recent = read(RECENT_KEY) ?? {}
  if (Array.isArray(recent[url]))
    write(RECENT_KEY, { ...recent, [url]: [...new Set(recent[url].map((k) => (k === from ? to : k)))].filter(Boolean) })
  const views = read(VIEWS_KEY) ?? {}
  const view = views[viewId(from)]
  delete views[viewId(from)]
  if (to) delete views[viewId(to)]
  write(VIEWS_KEY, views)
  if (to && view) saveServerView(to, view)
  const moves = read(MOVES_KEY) ?? {}
  write(MOVES_KEY, { ...moves, [url]: [...(Array.isArray(moves[url]) ? moves[url] : []), [from, to]].slice(-MOVES) })
}

/** Where key went, when this browser moved it (also in steps): the key it has now in files, or null. */
export function movedTo(key, files) {
  const moves = read(MOVES_KEY)?.[storeId()]
  if (!Array.isArray(moves)) return null
  const seen = new Set()
  while (key && !seen.has(key)) {
    seen.add(key)
    key = moves.findLast(([from]) => from === key)?.[1] ?? null
    if (key && files.some((f) => f.key === key)) return key
  }
  return null
}

/** Test a URL and token (see whoamiCheck), then keep them. Throws a ServerError saying what went wrong. */
export async function connect(url, token) {
  const { conn, info } = await whoamiCheck(url, token)
  use({ ...conn, demo: isDemoInfo(info) })
}

/**
 * Connect to your server from the demo: url and token tested as connect does, then kept for this browser without
 * switching to them in this page, which reloads onto them (ServerConnect): nothing open from the demo can save to
 * them meanwhile. False, keeping nothing, when they are the demo's.
 */
export async function connectNext(url, token) {
  const { conn, info } = await whoamiCheck(url, token)
  if (isDemoInfo(info)) return false
  write(CONNECTION_KEY, conn)
  writeTab(null)
  return true
}

/**
 * An ?open= link's server and key: tested as connect does, then kept for this browser tab only, but only a key whoami
 * calls read-only; any other is refused before anything is kept. Resolves to the connection.
 */
export async function connectLink(url, token) {
  const { conn, info } = await whoamiCheck(url, token)
  if (info?.access !== 'read-only') {
    const where = new URL(conn.url).host
    throw new ServerError(
      `Links can only carry read-only keys. ${info ? `This link’s key can change files on ${where}.` : `${where} doesn’t say this link’s key is read-only.`}`
    )
  }
  use({ ...conn, demo: isDemoInfo(info), tab: true })
  return connection.value
}

/**
 * Local mode: the folder npx csvmax serves on this machine (bin/csvmax.mjs), from the #local= it opened the page with
 * (Root.vue). Tested as connect does and kept for this browser tab only, as a link's is, but with its recent files and
 * views kept by folder. Only a loopback URL: a #local= can't connect the page anywhere else.
 */
export async function connectLocal(url, token, { name, root, self = false }) {
  // npx csvmax serves the folder under /api (at its root before version 0.2).
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/api)?\/?$/.test(String(url))) throw new ServerError('This local link doesn’t point at this computer.')
  const conn = await check(url, token).catch((e) => {
    if (!e.message.startsWith('Couldn’t reach')) throw e
    throw new ServerError(
      'Couldn’t reach npx csvmax on this computer: it has stopped (run it again), or the browser kept this page from reaching it. Chrome and Firefox ask first: allow this site to reach apps on your device. Safari doesn’t allow it.'
    )
  })
  use({ ...conn, tab: true, local: { name: String(name || 'Folder'), root: String(root || conn.url), self } })
}

// --- A page npx csvmax serves itself ----------------------------------------------------------------------------------
// npx csvmax (bin/csvmax.mjs) serves csvmax at http://127.0.0.1:<port>/app/ and the folder at /api/ of the same origin.
// Such a page asks GET /api/?session for the folder and its key, which only a page of this origin can read.
export const servedLocally = location.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(location.hostname)
/** { key, name, root } of the npx csvmax serving this page, or null (another server here, such as Vite's). */
async function sessionOf(reconnect = '') {
  const res = await fetch(`${location.origin}/api/?session${reconnect ? `&reconnect=${encodeURIComponent(reconnect)}` : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(PING_WAIT) })
  const s = res.ok ? await res.json().catch(() => null) : null
  return typeof s?.key === 'string' && typeof s.root === 'string' ? s : null
}
/** Connect this tab to the folder of the npx csvmax serving the page; false when none does (nothing is changed). */
export async function connectSelf() {
  if (!servedLocally) return false
  const s = await sessionOf().catch(() => null)
  if (!s) return false
  await connectLocal(`${location.origin}/api`, s.key, { name: s.name, root: s.root, self: true })
  return true
}

/** { url, token } as typed, normalized; throws a ServerError when either can't be. */
function typed(url, token) {
  const conn = { url: normalUrl(url), token: token.trim() }
  if (!conn.token) throw new ServerError('Enter the bearer token.')
  return conn
}

/**
 * { conn, info }: Highland's whoami (serverInfo) answers only a key that works, so its answer is the test, without
 * GET / (the whole file list: the demo's is hundreds of files). Any other answer (another server, a refused key,
 * offline) is tested with GET / as check does, which says what went wrong; info is null then. Connecting asks whoami
 * anyway (is it the demo? may a link carry the key?), so a server that isn't Highland gets the same two requests.
 */
async function whoamiCheck(url, token) {
  const conn = typed(url, token)
  const info = await serverInfo(conn)
  return { conn: info ? conn : await check(conn.url, conn.token), info }
}

/** { url, token } once GET / answers with them; throws a ServerError saying what went wrong. */
async function check(url, token) {
  const conn = typed(url, token)
  try {
    await listFiles(conn)
  } catch (e) {
    if (e.status === 401 || e.status === 403) throw new ServerError(`The server refused the token (${e.status}).`)
    if (e.status === 404) throw new ServerError('Nothing at that URL (404). Check the address.')
    if (e.message === 'offline') throw new ServerError('You’re offline.')
    if (e.message === UNREACHABLE)
      throw new ServerError(
        'Couldn’t reach the server: it is down, the URL is wrong, or it doesn’t allow cross-origin (CORS) requests from this page with an Authorization header.'
      )
    throw new ServerError(e.status ? `The server answered: ${e.message}.` : `${e.message[0].toUpperCase()}${e.message.slice(1)}.`)
  }
  return conn
}

/** Forget the connection: a link's only in this tab, where the browser's own one stays for the next visit. */
export const disconnect = () => use(null)
/** Out of the demo (its picker closed, or its base): back to the browser's own connection, or none, as a reload would. */
export const leaveDemo = () => demo.value && use(valid(read(CONNECTION_KEY)))

export const isCsvy = (key) => /\.csvy$/i.test(key)
export const isTable = (key) => /\.csvy?$/i.test(key)
// A base (BaseApp.vue): a YAML file listing several CSV and CSVY files that open together, or an encrypted base
// (sealed.js), one file holding a base and its tables.
export const isBase = (key) => /\.base\.(yaml|enc)$/i.test(key)

/** The CSV and CSVY files on the server, [{ key, size, uploaded }], or null when not connected or the list can't be read. */
export async function tableFiles() {
  if (!connection.value) return null
  try {
    return (await listFiles()).filter((f) => isTable(f.key))
  } catch {
    return null
  }
}

/**
 * A key as typed: no leading or trailing slashes, no empty, . or .. folders, not under the reserved mcp.
 * Returns an error message, or '' when it is fine.
 */
export function keyProblem(key) {
  const parts = key.split('/')
  if (!key || parts.some((p) => !p.trim())) return 'Folder and name can’t be empty or have empty parts (//).'
  if (parts.some((p) => p === '.' || p === '..')) return 'Folders can’t be . or ..'
  if (parts[0] === 'mcp') return 'mcp is reserved on the server; pick another folder.'
  return ''
}

export const recentFiles = () => {
  if (inMemory()) return keptRecent
  const all = read(RECENT_KEY)
  return (connection.value && Array.isArray(all?.[storeId()]) && all[storeId()]) || []
}
export function addRecent(key) {
  if (inMemory()) return void (keptRecent = [key, ...keptRecent.filter((k) => k !== key)].slice(0, RECENT))
  const all = read(RECENT_KEY) ?? {}
  const url = storeId()
  all[url] = [key, ...(Array.isArray(all[url]) ? all[url] : []).filter((k) => k !== key)].slice(0, RECENT)
  write(RECENT_KEY, all)
}

const viewId = (key) => `${storeId()}\n${key}`
export const serverView = (key) => (inMemory() ? keptViews.get(key) : read(VIEWS_KEY)?.[viewId(key)]) ?? null
export function saveServerView(key, view) {
  if (inMemory()) return void keptViews.set(key, view)
  const all = read(VIEWS_KEY) ?? {}
  const id = viewId(key)
  delete all[id]
  all[id] = view
  // Newest last: the oldest go first when there are too many.
  write(VIEWS_KEY, Object.fromEntries(Object.entries(all).slice(-VIEWS)))
}

// Whether the connection is the demo, asked again at each load: the flag kept with it only covers the time until
// whoami answers. One that turns out to be the demo stays for this page but is no longer kept.
if (connection.value) {
  const conn = connection.value
  serverInfo(conn).then((info) => {
    if (!same(conn, connection.value) || !(demo.value = isDemoInfo(info))) return
    if (conn.tab) writeTab(null)
    else write(CONNECTION_KEY, null)
  })
}
