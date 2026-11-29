// A store (see api.js) that keeps files in memory, for the mock server. Like Highland, mcp is reserved. thumbs: key →
// thumbnail bytes, listed as "thumb": true; thumbFail: a RegExp of keys listed so whose ?thumb is a 404 anyway.
import { Refused } from './api.js'

export function memoryStore({ files = new Map(), thumbs = new Map(), thumbFail = null } = {}) {
  const meta = new Map()
  const info = (key) => ({ key, size: files.get(key).body.length, uploaded: files.get(key).uploaded })
  const store = {
    files,
    async list() {
      return [...files.keys()].map((key) => ({ ...info(key), thumb: thumbs.has(key) || null }))
    },
    async get(key) {
      const f = files.get(key)
      return f ? { body: f.body, size: f.body.length, uploaded: f.uploaded } : null
    },
    async put(key, body) {
      files.set(key, { body, uploaded: new Date().toISOString() })
      thumbs.delete(key)
      return info(key)
    },
    async taken(to) {
      return files.has(to)
    },
    // A copy, then the original deleted: the moved file has a new uploaded time, as on Highland.
    async move(from, to) {
      files.set(to, { body: files.get(from).body, uploaded: new Date().toISOString() })
      files.delete(from)
      thumbs.delete(from)
      thumbs.delete(to)
      return info(to)
    },
    async remove(key) {
      files.delete(key)
      thumbs.delete(key)
    },
    async check(key) {
      if (key.split('/')[0] === 'mcp') throw new Refused(400, 'mcp is reserved')
    },
    async thumb(key) {
      return thumbs.has(key) && !thumbFail?.test(key) ? { body: thumbs.get(key) } : null
    },
    async putThumb(key, bytes, type, of) {
      if (files.get(key)?.uploaded !== of) return false
      thumbs.set(key, bytes)
      return true
    },
    meta: {
      get: async (name) => meta.get(name) ?? null,
      put: async (name, value) => void meta.set(name, value),
    },
  }
  return store
}
