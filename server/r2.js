// A store (see api.js) over a Cloudflare R2 bucket: a file's key is its object's key. The server's own JSON (named keys,
// public links) is kept under .csvmax/, which isn't listed and can't be written as files. mcp is reserved, as on
// Highland (csvmax refuses it as a folder name).
import { Refused, typeOf } from './api.js'

const OWN = '.csvmax/'

export function r2Store(bucket) {
  const info = (o) => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString() })
  const put = async (key, body) => info(await bucket.put(key, body, { httpMetadata: { contentType: typeOf(key, body) } }))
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
    // R2 has no rename: a copy, then the original deleted (so the moved file has a new uploaded time).
    async move(from, to) {
      const o = await bucket.get(from)
      const moved = await put(to, new Uint8Array(await o.arrayBuffer()))
      await bucket.delete(from)
      return moved
    },
    async remove(key) {
      await bucket.delete(key)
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
