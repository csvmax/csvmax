// A store (see api.js) over a Cloudflare R2 bucket: a file's key is its object's key. The server's own JSON (named keys,
// public links) is kept under .csvmax/, which isn't listed and can't be written as files. mcp is reserved, as on
// Highland (csvmax refuses it as a folder name).
//
// History: before a file is overwritten, the version it replaces is copied to .csvmax/history/<key>/<its uploaded
// time>, at most once every 10 minutes per file (csvmax saves after every burst of edits); before a delete, a restore or
// a move over it, always. A move takes the file's history with it. The Worker's daily cron (prune) deletes copies older
// than HISTORY_DAYS. Each file carries who wrote it (custom metadata source, rest or mcp, and by, the key's name), which
// its history copies keep, as Highland's versions say.
//
// Thumbnails: .csvmax/thumbs/<key>, made by csvmax in the browser and posted with ?thumb, each tagged with the uploaded
// time of the image version it shows (custom metadata "of"). GET / lists an image with "thumb": true only while that is
// its current version; a thumbnail left from an older one is ignored, and replaced when csvmax makes the next.
import { Refused, typeOf } from './api.js'

const OWN = '.csvmax/'
const HISTORY = `${OWN}history/`
const THUMBS = `${OWN}thumbs/`
const THROTTLE = 10 * 60 * 1000
export const HISTORY_DAYS = 30
// A version's name: the ISO time its file was saved.
const VERSION = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/

export function r2Store(bucket) {
  const info = (o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString(), etag: o.etag })
  // expect: the ETag the file has to have, or the write is refused (null), atomically (R2's onlyIf). by: { source, key }.
  async function write(key, body, { expect, by, meta } = {}) {
    const o = await bucket.put(key, body, {
      httpMetadata: { contentType: typeOf(key, body) },
      customMetadata: by ? { source: by.source, by: by.key } : (meta ?? {}),
      ...(expect && { onlyIf: { etagMatches: expect } }),
    })
    return o && info(o)
  }
  /** Every object under prefix. */
  async function all(prefix) {
    const out = []
    let cursor
    do {
      const page = await bucket.list({ prefix, cursor, limit: 1000, include: ['customMetadata'] })
      out.push(...page.objects)
      cursor = page.truncated ? page.cursor : undefined
    } while (cursor)
    return out
  }
  /** A file's kept versions, newest first: [{ version, size, uploaded, copied, source, by }] (copied: when the copy was made). */
  async function versions(key) {
    const prefix = `${HISTORY}${key}/`
    return (await all(prefix))
      .map((o) => ({ version: o.key.slice(prefix.length), size: o.size, copied: o.uploaded.getTime(), source: o.customMetadata?.source, by: o.customMetadata?.by }))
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
    if (o) await bucket.put(`${HISTORY}${key}/${name}`, await o.arrayBuffer(), { httpMetadata: o.httpMetadata, customMetadata: o.customMetadata })
  }
  const put = async (key, body, opts = {}) => {
    // A refused write (opts.expect) leaves at most a copy of the current version, which history may keep.
    await snapshot(key, false)
    return write(key, body, opts)
  }
  return {
    async list() {
      const out = []
      const thumbs = new Map()
      let cursor
      do {
        const page = await bucket.list({ cursor, limit: 1000, include: ['customMetadata'] })
        for (const o of page.objects)
          if (!o.key.startsWith(OWN)) out.push(info(o))
          else if (o.key.startsWith(THUMBS)) thumbs.set(o.key.slice(THUMBS.length), o.customMetadata?.of)
        cursor = page.truncated ? page.cursor : undefined
      } while (cursor)
      for (const f of out) if (thumbs.get(f.key) === f.uploaded) f.thumb = true
      return out
    },
    async thumb(key) {
      const [o, file] = await Promise.all([bucket.get(`${THUMBS}${key}`), bucket.head(key)])
      if (!o || !file || o.customMetadata?.of !== file.uploaded.toISOString()) return null
      return { body: o.body, type: o.httpMetadata?.contentType }
    },
    async putThumb(key, bytes, type, of) {
      const file = await bucket.head(key)
      if (!file || file.uploaded.toISOString() !== of) return false
      await bucket.put(`${THUMBS}${key}`, bytes, { httpMetadata: { contentType: type }, customMetadata: { of } })
      return true
    },
    async get(key) {
      const o = await bucket.get(key)
      return o && { body: o.body, size: o.size, uploaded: o.uploaded.toISOString(), etag: o.etag, type: o.httpMetadata?.contentType }
    },
    put,
    async taken(to) {
      return !!(await bucket.head(to))
    },
    // R2 has no rename: a copy, then the original deleted (so the moved file has a new uploaded time). A file moved over
    // keeps its version in its history; the moved file's history goes with it.
    async move(from, to, by) {
      await snapshot(to, true)
      const o = await bucket.get(from)
      const moved = await write(to, new Uint8Array(await o.arrayBuffer()), by ? { by } : { meta: o.customMetadata })
      for (const v of await all(`${HISTORY}${from}/`)) {
        const copy = await bucket.get(v.key)
        if (copy) await bucket.put(`${HISTORY}${to}/${v.key.slice(`${HISTORY}${from}/`.length)}`, await copy.arrayBuffer(), { httpMetadata: copy.httpMetadata, customMetadata: copy.customMetadata })
        await bucket.delete(v.key)
      }
      await bucket.delete([from, `${THUMBS}${from}`, `${THUMBS}${to}`])
      return moved
    },
    async remove(key) {
      await snapshot(key, true)
      await bucket.delete([key, `${THUMBS}${key}`])
    },
    async history(key) {
      // replaced: when the copy was made, which is when that version was replaced or deleted.
      return (await versions(key)).map(({ version, size, uploaded, copied, source, by }) => ({
        version, size, uploaded, replaced: new Date(copied).toISOString(), ...(source && { source }), ...(by && { by }),
      }))
    },
    async version(key, version) {
      if (!VERSION.test(version)) return null
      const o = await bucket.get(`${HISTORY}${key}/${version}`)
      return o && { body: o.body, size: o.size, uploaded: version, type: o.httpMetadata?.contentType }
    },
    /** Put a kept version back as the file (the version it replaces kept first): its info, or null without it. */
    async restore(key, version, by) {
      if (!VERSION.test(version)) return null
      const o = await bucket.get(`${HISTORY}${key}/${version}`)
      if (!o) return null
      const bytes = new Uint8Array(await o.arrayBuffer())
      await snapshot(key, true)
      return write(key, bytes, { by })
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
