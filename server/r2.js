// A store (see api.js) over a Cloudflare R2 bucket: a file's key is its object's key. The server's own JSON (named keys,
// public links) is kept under .csvmax/, which isn't listed and can't be written as files. mcp is reserved, as on
// Highland (csvmax refuses it as a folder name).
//
// History: before a file is overwritten, the version it replaces is copied to .csvmax/history/<key>/<its uploaded
// time>, at most once every 10 minutes per file (csvmax saves after every burst of edits); before a delete, a restore or
// a move over it, always. A move takes the file's history with it. The Worker's daily cron (prune) deletes copies older
// than HISTORY_DAYS.
import { Refused, typeOf } from './api.js'

const OWN = '.csvmax/'
const HISTORY = `${OWN}history/`
const THROTTLE = 10 * 60 * 1000
export const HISTORY_DAYS = 30
// A version's name: the ISO time its file was saved.
const VERSION = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/

export function r2Store(bucket) {
  const info = (o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString() })
  const write = async (key, body) => info(await bucket.put(key, body, { httpMetadata: { contentType: typeOf(key, body) } }))
  /** Every object under prefix. */
  async function all(prefix) {
    const out = []
    let cursor
    do {
      const page = await bucket.list({ prefix, cursor, limit: 1000 })
      out.push(...page.objects)
      cursor = page.truncated ? page.cursor : undefined
    } while (cursor)
    return out
  }
  /** A file's kept versions, newest first: [{ version, size, uploaded, copied }] (copied: when the copy was made). */
  async function versions(key) {
    const prefix = `${HISTORY}${key}/`
    return (await all(prefix))
      .map((o) => ({ version: o.key.slice(prefix.length), size: o.size, copied: o.uploaded.getTime() }))
      .filter((v) => VERSION.test(v.version))
      .map((v) => ({ ...v, uploaded: v.version }))
      .sort((a, b) => (a.version < b.version ? 1 : -1))
  }
  /** Copy the file at key as it is now into its history: unless force, only 10 minutes after the last copy. */
  async function snapshot(key, force) {
    const head = await bucket.head(key)
    if (!head) return
    const name = head.uploaded.toISOString()
    const kept = await versions(key)
    if (kept.some((v) => v.version === name)) return
    if (!force && kept.length && Date.now() - Math.max(...kept.map((v) => v.copied)) < THROTTLE) return
    const o = await bucket.get(key)
    if (o) await bucket.put(`${HISTORY}${key}/${name}`, await o.arrayBuffer(), { httpMetadata: o.httpMetadata })
  }
  const put = async (key, body) => {
    await snapshot(key, false)
    return write(key, body)
  }
  return {
    async list() {
      const out = []
      let cursor
      do {
        const page = await bucket.list({ cursor, limit: 1000 })
        for (const o of page.objects) if (!o.key.startsWith(OWN)) out.push(info(o))
        cursor = page.truncated ? page.cursor : undefined
      } while (cursor)
      return out
    },
    async get(key) {
      const o = await bucket.get(key)
      return o && { body: o.body, size: o.size, uploaded: o.uploaded.toISOString(), type: o.httpMetadata?.contentType }
    },
    put,
    async taken(to) {
      return !!(await bucket.head(to))
    },
    // R2 has no rename: a copy, then the original deleted (so the moved file has a new uploaded time). A file moved over
    // keeps its version in its history; the moved file's history goes with it.
    async move(from, to) {
      await snapshot(to, true)
      const o = await bucket.get(from)
      const moved = await write(to, new Uint8Array(await o.arrayBuffer()))
      for (const v of await all(`${HISTORY}${from}/`)) {
        const copy = await bucket.get(v.key)
        if (copy) await bucket.put(`${HISTORY}${to}/${v.key.slice(`${HISTORY}${from}/`.length)}`, await copy.arrayBuffer(), { httpMetadata: copy.httpMetadata })
        await bucket.delete(v.key)
      }
      await bucket.delete(from)
      return moved
    },
    async remove(key) {
      await snapshot(key, true)
      await bucket.delete(key)
    },
    async history(key) {
      return (await versions(key)).map(({ version, size, uploaded }) => ({ version, size, uploaded }))
    },
    async version(key, version) {
      if (!VERSION.test(version)) return null
      const o = await bucket.get(`${HISTORY}${key}/${version}`)
      return o && { body: o.body, size: o.size, uploaded: version, type: o.httpMetadata?.contentType }
    },
    /** Put a kept version back as the file (the version it replaces kept first): its info, or null without it. */
    async restore(key, version) {
      if (!VERSION.test(version)) return null
      const o = await bucket.get(`${HISTORY}${key}/${version}`)
      if (!o) return null
      const bytes = new Uint8Array(await o.arrayBuffer())
      await snapshot(key, true)
      return write(key, bytes)
    },
    /** Delete history copies made more than days ago (the Worker's daily cron); how many went. */
    async prune(days = HISTORY_DAYS) {
      const old = (await all(HISTORY)).filter((o) => Date.now() - o.uploaded.getTime() > days * 86400_000).map((o) => o.key)
      for (let i = 0; i < old.length; i += 1000) await bucket.delete(old.slice(i, i + 1000))
      return old.length
    },
    async check(key) {
      const first = key.split('/')[0]
      if (first === '.csvmax' || first === 'mcp') throw new Refused(400, `${first} is reserved on this server`)
    },
    meta: {
      async get(name) {
        const o = await bucket.get(`${OWN}${name}.json`)
        return o ? o.json() : null
      },
      async put(name, value) {
        await bucket.put(`${OWN}${name}.json`, JSON.stringify(value), { httpMetadata: { contentType: 'application/json' } })
      },
    },
  }
}
