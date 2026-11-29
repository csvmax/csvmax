// A store (see api.js) over a Cloudflare R2 bucket: a file's key is its object's key. The server's own JSON (named keys,
// public links) is kept under .csvmax/, which isn't listed and can't be written as files. mcp is reserved, as on
// Highland (csvmax refuses it as a folder name).
//
// History, by Highland's rules (history.js): a text file (up to 10 MB) about to be replaced is copied to
// .csvmax/history/<key>/<version id> (Highland's ids: the time it was replaced, base 36, and 4 random hex digits) when
// the write is from MCP, from another source or key than the version's own, or when that version is 15 minutes old;
// before a delete, a restore or a move over it, always. A file keeps at most 20 versions, each for 30 days (the
// Worker's daily cron, prune, drops expired ones, a deleted file's too). Each file carries who wrote it (custom
// metadata source, rest or mcp, and key, the key's name), and its versions also when it was written. A move takes the
// file's history with it.
//
// Thumbnails: .csvmax/thumbs/<key>, made by csvmax in the browser and posted with ?thumb, each tagged with the uploaded
// time of the image version it shows (custom metadata "of"). GET / lists an image with "thumb": true only while that is
// its current version; a thumbnail left from an older one is ignored, and replaced when csvmax makes the next.
import { Refused, typeOf, isText } from './api.js'
import { isVersionId, newVersionId, versionTime, prunable, shouldSnapshot, RETENTION_MS } from './history.js'

const OWN = '.csvmax/'
const HISTORY = `${OWN}history/`
const THUMBS = `${OWN}thumbs/`
// Text files up to this size have history, as on Highland.
const MAX_HISTORY_BYTES = 10 * 1024 * 1024
// Copies made before Highland's ids, named by the ISO time their file was saved (their object's time is when they were
// replaced): still listed, read and restored.
const OLD_VERSION = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/
const isVersion = (v) => isVersionId(v) || OLD_VERSION.test(v)

export function r2Store(bucket) {
  const info = (o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString(), etag: o.etag })
  // expect: the ETag the file has to have, or the write is refused (null), atomically (R2's onlyIf). by: { source, key }.
  async function write(key, body, { expect, by, meta } = {}) {
    const o = await bucket.put(key, body, {
      httpMetadata: { contentType: typeOf(key, body) },
      customMetadata: by ? { source: by.source, key: by.key } : (meta ?? {}),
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
  /** A file's kept versions, newest first: [{ version, size, written, replaced, source, key, object }]. */
  async function versions(key) {
    const prefix = `${HISTORY}${key}/`
    return (await all(prefix))
      .map((o) => {
        const version = o.key.slice(prefix.length)
        const m = o.customMetadata ?? {}
        const replaced = isVersionId(version) ? versionTime(version) : o.uploaded.getTime()
        return { version, size: o.size, written: m.written ?? version, replaced, source: m.source, key: m.key ?? m.by, object: o.key }
      })
      .filter((v) => isVersion(v.version))
      .sort((a, b) => b.replaced - a.replaced)
  }
  /**
   * Keep the file at key as it is now in its history when Highland's rules say so (shouldSnapshot for writer, or always
   * with force), then drop its versions past 20 or 30 days.
   */
  async function snapshot(key, force, writer) {
    const head = await bucket.head(key)
    if (!head || head.size > MAX_HISTORY_BYTES) return
    const now = Date.now()
    if (!force && !shouldSnapshot({ uploaded: head.uploaded, customMetadata: { ...head.customMetadata, key: head.customMetadata?.key ?? head.customMetadata?.by } }, writer ?? { source: 'rest', key: '' }, now)) return
    const o = await bucket.get(key)
    if (!o) return
    const bytes = new Uint8Array(await o.arrayBuffer())
    if (!isText(bytes)) return
    const m = o.customMetadata ?? {}
    const id = newVersionId(now)
    await bucket.put(`${HISTORY}${key}/${id}`, bytes, {
      httpMetadata: o.httpMetadata,
      customMetadata: { written: o.uploaded.toISOString(), ...(m.source && { source: m.source }), ...((m.key ?? m.by) !== undefined && { key: m.key ?? m.by }) },
    })
    const kept = await versions(key)
    // Highland's prunable works on its ids; an old ISO-named copy counts by when it was replaced.
    const byId = new Map(kept.map((v) => [isVersionId(v.version) ? v.version : newVersionId(v.replaced).slice(0, 9) + '0000', v.object]))
    const drop = prunable([...byId.keys()], now).map((i) => byId.get(i))
    if (drop.length) await bucket.delete(drop)
  }
  const put = async (key, body, opts = {}) => {
    // A refused write (opts.expect) leaves at most a copy of the current version, which history may keep (as on Highland).
    await snapshot(key, false, opts.by)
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
    // uploaded: when that version was written; replaced: when it was replaced or deleted.
    async history(key) {
      return (await versions(key)).map(({ version, size, written, replaced, source, key }) => ({
        version, size, uploaded: written, replaced: new Date(replaced).toISOString(), source: source ?? null, key: key ?? null,
      }))
    },
    async version(key, version) {
      if (!isVersion(version)) return null
      const o = await bucket.get(`${HISTORY}${key}/${version}`)
      return o && { body: o.body, size: o.size, uploaded: o.customMetadata?.written ?? version, type: o.httpMetadata?.contentType }
    },
    /** Put a kept version back as the file (the version it replaces kept first): its info, or null without it. */
    async restore(key, version, by) {
      if (!isVersion(version)) return null
      const o = await bucket.get(`${HISTORY}${key}/${version}`)
      if (!o) return null
      const bytes = new Uint8Array(await o.arrayBuffer())
      await snapshot(key, true)
      return write(key, bytes, { by })
    },
    /** Delete versions replaced more than 30 days ago (Highland's RETENTION_MS; the Worker's daily cron); how many went. */
    async prune() {
      const now = Date.now()
      const replaced = (o) => {
        const id = o.key.split('/').pop()
        return isVersionId(id) ? versionTime(id) : o.uploaded.getTime()
      }
      const old = (await all(HISTORY)).filter((o) => now - replaced(o) > RETENTION_MS).map((o) => o.key)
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
