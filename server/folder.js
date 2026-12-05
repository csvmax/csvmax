// A store (see api.js) over a folder on this machine, for npx csvmax. Hidden files and folders, node_modules and
// whatever .gitignore files ignore are neither listed nor read nor written; symlinks count when they are files inside
// the folder. A write goes to a file beside the target first, then is moved over it: a reader never sees half a file.
import { readFile, writeFile, readdir, stat, lstat, mkdir, rename, unlink, realpath } from 'node:fs/promises'
import { join, dirname, basename, sep } from 'node:path'
import { randomBytes } from 'node:crypto'
import ignore from 'ignore'
import { Refused } from './api.js'

/** The store for the folder at rootReal (its real path). */
export function folderStore(rootReal) {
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

  /** The file path of a key, once it is one the workspace may hold; throws Refused saying why not. */
  async function pathOf(key) {
    const parts = key.split('/')
    if (parts.some(hidden)) throw new Refused(400, `${key} is hidden (a name starting with a dot, or node_modules), so CSVmax keeps out of it`)
    const matchers = []
    for (let i = 0; i < parts.length; i++) {
      const here = await gitignore(parts.slice(0, i))
      if (here) matchers.push({ depth: i, ig: here })
      if (ignored(matchers, parts.slice(0, i + 1), i < parts.length - 1)) throw new Refused(400, `${key} is ignored by a .gitignore, so CSVmax keeps out of it`)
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

  return {
    async list() {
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
    },
    async get(key) {
      const path = await pathOf(key)
      if (!(await exists(path))) return null
      const body = await readFile(path)
      const s = await stat(path)
      return { body: new Uint8Array(body.buffer, body.byteOffset, body.length), size: s.size, uploaded: s.mtime.toISOString() }
    },
    async put(key, bytes) {
      const path = await pathOf(key)
      await mkdir(dirname(path), { recursive: true })
      const temp = join(dirname(path), `.${basename(path)}.csvmax-${randomBytes(4).toString('hex')}`)
      await writeFile(temp, bytes)
      await rename(temp, path)
      return info(key, path)
    },
    // On a case-insensitive disk a.csv → A.csv finds "A.csv" there already: itself.
    async taken(to, from) {
      const target = await pathOf(to)
      if (!(await exists(target))) return false
      return (await realpath(target)) !== (await realpath(await pathOf(from)))
    },
    async move(from, to) {
      const target = await pathOf(to)
      await mkdir(dirname(target), { recursive: true })
      await rename(await pathOf(from), target)
      return info(to, target)
    },
    async remove(key) {
      await unlink(await pathOf(key))
    },
    async check(key) {
      await pathOf(key)
    },
  }
}
