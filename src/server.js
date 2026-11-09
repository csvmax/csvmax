// Connect to your server: the user's own file server, its requests and what this browser keeps about it.
// GET <url>/ lists the files, GET <url>/<key> reads one, POST <url>/<key> writes one, PATCH <url>/<key> renames or
// moves one and DELETE <url>/<key> deletes one; every request sends
// Authorization: Bearer <token>. See README's Connect to your server section.
import { ref, computed } from 'vue'

const CONNECTION_KEY = 'csvhaus:server'
// The last server files opened, per server URL: { [url]: key[] }, newest first.
const RECENT_KEY = 'csvhaus:server-recent'
// The view of each server CSV file (a CSVY file keeps its own), by URL and key: { [url\nkey]: view }.
const VIEWS_KEY = 'csvhaus:server-views'
const RECENT = 5
const VIEWS = 100
// The server's limit. It may count a megabyte as a million bytes; then it says so with a 413.
export const MAX_BYTES = 10 * 1024 * 1024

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

const stored = read(CONNECTION_KEY)
/** { url, token } while connected, else null. */
export const connection = ref(stored && typeof stored.url === 'string' && typeof stored.token === 'string' ? stored : null)
export const host = computed(() => {
  try {
    return connection.value && new URL(connection.value.url).host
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
  return u.href.replace(/\/+$/, '')
}

// Messages read after "Not saved: " or "Couldn't open …: ". A failed fetch is 'offline' or UNREACHABLE
// (down, wrong address, or no CORS: the browser doesn't tell which); status is the HTTP one, 0 without.
const UNREACHABLE = 'couldn’t reach the server'
export class ServerError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.status = status
  }
}

const encodeKey = (key) => key.split('/').map(encodeURIComponent).join('/')

// The page's own URL for a server file: /f/<key>, each folder and the name encoded. Only the path, never the
// server's URL or token: a link opens the file on whatever server the browser is connected to.
export const pagePath = (key) => `/f/${encodeKey(key)}`
/** The key in a page path made by pagePath, or null when the path isn't one. */
export function keyFromPath(path) {
  const m = path.match(/^\/f\/(.+)$/)
  if (!m) return null
  try {
    return m[1].split('/').map(decodeURIComponent).join('/')
  } catch {
    return null
  }
}

// json: a body to send as JSON.
async function request(conn, key, { json, ...init } = {}) {
  let res
  try {
    res = await fetch(`${conn.url}/${encodeKey(key)}`, {
      ...init,
      ...(json ? { body: JSON.stringify(json) } : {}),
      cache: 'no-store',
      headers: { Authorization: `Bearer ${conn.token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) },
    })
  } catch {
    if (!navigator.onLine) throw new ServerError('offline')
    const page = location.protocol === 'https:'
    const plain = /^http:\/\/(?!localhost[:/]|127\.0\.0\.1[:/]|\[::1\])/.test(`${conn.url}/`)
    throw new ServerError(page && plain ? 'the browser blocks http:// servers from an https page' : UNREACHABLE)
  }
  if (res.ok) return res
  let reason = ''
  try {
    reason = (await res.json()).error ?? ''
  } catch {}
  const s = res.status
  throw new ServerError(
    s === 401 || s === 403
      ? `the server refused the token (${s})`
      : s === 413
        ? 'file over 10 MB'
        : s === 415
          ? 'the server only takes UTF-8 text without null characters'
          : s === 404
            ? 'not found on the server (404)'
            : `${reason || 'server error'} (${s})`,
    s
  )
}

/** [{ key, size, uploaded }] on the server. */
export async function listFiles(conn = connection.value) {
  const res = await request(conn, '')
  let data
  try {
    data = await res.json()
  } catch {}
  if (!Array.isArray(data?.files)) throw new ServerError('That doesn’t look like a file server: GET / didn’t return a list of files.')
  return data.files.filter((f) => f && typeof f.key === 'string')
}

/** A file's text, exactly as stored. */
export async function readFile(key) {
  return (await request(connection.value, key)).text()
}

/** Write a file; { key, size, uploaded } as the server has it now. */
export async function writeFile(key, text) {
  if (!text) throw new ServerError('the server can’t keep an empty file')
  if (text.includes('\0')) throw new ServerError('the file has null characters, which the server doesn’t take')
  if (new Blob([text]).size > MAX_BYTES) throw new ServerError('file over 10 MB', 413)
  return (await request(connection.value, key, { method: 'POST', body: text })).json()
}

/**
 * Rename or move a file to key to; with overwrite, over a file already there (without, that is a ServerError with
 * status 409). Its recent entry and kept view follow it, and other tabs of this browser can find it (movedTo).
 */
export async function moveFile(from, to, overwrite = false) {
  await request(connection.value, from, { method: 'PATCH', json: overwrite ? { to, overwrite } : { to } })
  follow(from, to)
}

/** Delete a file; it leaves recent files, and its kept view goes. */
export async function deleteFile(key) {
  await request(connection.value, key, { method: 'DELETE' })
  follow(key, null)
}

// Files moved (to: the new key) or deleted (to: null) from this browser, per server URL: { [url]: [from, to][] },
// newest last. A tab whose file is gone from the server looks here for where it went.
const MOVES_KEY = 'csvhaus:server-moves'
const MOVES = 50
/** What this browser keeps about from goes to to (null: away), and the move is logged. */
function follow(from, to) {
  const url = connection.value.url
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
  const moves = read(MOVES_KEY)?.[connection.value.url]
  if (!Array.isArray(moves)) return null
  const seen = new Set()
  while (key && !seen.has(key)) {
    seen.add(key)
    key = moves.findLast(([from]) => from === key)?.[1] ?? null
    if (key && files.some((f) => f.key === key)) return key
  }
  return null
}

/** Test a URL and token with GET /, then keep them. Throws a ServerError saying what went wrong. */
export async function connect(url, token) {
  const conn = { url: normalUrl(url), token: token.trim() }
  if (!conn.token) throw new ServerError('Enter the bearer token.')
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
  connection.value = conn
  write(CONNECTION_KEY, conn)
}

export function disconnect() {
  connection.value = null
  write(CONNECTION_KEY, null)
}

export const isCsvy = (key) => /\.csvy$/i.test(key)
export const isTable = (key) => /\.csvy?$/i.test(key)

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
  const all = read(RECENT_KEY)
  return (connection.value && Array.isArray(all?.[connection.value.url]) && all[connection.value.url]) || []
}
export function addRecent(key) {
  const all = read(RECENT_KEY) ?? {}
  const url = connection.value.url
  all[url] = [key, ...(Array.isArray(all[url]) ? all[url] : []).filter((k) => k !== key)].slice(0, RECENT)
  write(RECENT_KEY, all)
}

const viewId = (key) => `${connection.value.url}\n${key}`
export const serverView = (key) => read(VIEWS_KEY)?.[viewId(key)] ?? null
export function saveServerView(key, view) {
  const all = read(VIEWS_KEY) ?? {}
  const id = viewId(key)
  delete all[id]
  all[id] = view
  // Newest last: the oldest go first when there are too many.
  write(VIEWS_KEY, Object.fromEntries(Object.entries(all).slice(-VIEWS)))
}
