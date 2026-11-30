// Server files (FileManager.vue): Highland's file manager (its ui/ listing.js, upload.js and ui.js) over csvmax's
// server.js. One listing (GET /), the folders worked out from its paths and the ones made in this tab, folder rows with
// their counts, public marks and the quick search; the one question dialog (AskDialog) and the status line; uploads of
// files and whole folders, with csvmax's own image optimizing (images.js) and thumbnails (server.js storeThumb).
import { ref, shallowRef, computed } from 'vue'
import * as server from './server.js'

// --- The question and the status line ---------------------------------------------------------------------------------

/** The open question: { title, message, warning, list, input, placeholder, buttons: [{ id, label, primary, danger }], resolve }. */
export const question = shallowRef(null)
/** Asks a question: { button, value } for the button pressed (value: the input's text), or null for Esc or Cancel. */
export function ask({ title, message = '', warning = '', list = null, input = null, placeholder = '', buttons }) {
  return new Promise((resolve) => {
    question.value?.resolve(null)
    question.value = { title, message, warning, list, input, placeholder, buttons, resolve }
  })
}
/** The status line at the bottom: { text, kind: 'ok' | 'error' | 'busy' } or null. */
export const status = ref(null)
let timer
export function notify(text, kind = 'ok') {
  clearTimeout(timer)
  status.value = { text, kind }
  if (kind === 'ok') timer = setTimeout(() => (status.value = null), 6000)
}

export const formatSize = (n) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 2 : 1)} MB`
export function formatDate(iso) {
  const d = new Date(iso)
  if (isNaN(d)) return ''
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleString(undefined, { year: sameYear ? undefined : 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const ext = (path) => (/\.([^./]+)$/.exec(path)?.[1] ?? '').toLowerCase()
const IMAGES = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'ico', 'bmp'])
export const isImagePath = (path) => IMAGES.has(ext(path))
export const isMarkdownPath = (path) => ['md', 'markdown'].includes(ext(path))
// Files a notepad window opens (Notepads.vue): text by their extension, or with none (README, Makefile); dotfiles
// such as .gitignore have theirs as a name.
const TEXT = new Set(
  ('md markdown mdx txt text log csv csvy tsv json jsonc json5 jsonl ndjson geojson yaml yml toml ini cfg conf env properties ' +
    'xml svg html htm xhtml css scss sass less js mjs cjs jsx ts mts cts tsx vue svelte astro py rb go rs java kt kts swift ' +
    'c h cc cpp hpp cs m php pl lua r sh bash zsh fish ps1 bat cmd sql graphql gql proto dart scala clj ex exs erl hs elm ' +
    'tex bib rst adoc org diff patch lock gitignore gitattributes editorconfig dockerfile makefile srt vtt ics vcf rtf').split(' ')
)
export const isTextPath = (path) => {
  const name = baseName(path)
  return !name.includes('.') || TEXT.has(ext(name))
}
/** What csvmax opens itself (a table or a base); the rest the file manager shows. */
export const opensInCsvmax = (path) => server.isTable(path) || server.isBase(path)
export const fileIcon = (path) => (server.isBase(path) ? 'base' : { csv: 'file-csv', csvy: 'file-csvy', md: 'file-text', markdown: 'file-text', txt: 'file-text' }[ext(path)] ?? 'file')
export const baseName = (path) => path.replace(/\/$/, '').split('/').pop()
/** The folder a path is in: '' for the root, else ending in '/'. */
export const parentOf = (path) => path.replace(/\/$/, '').replace(/[^/]*$/, '')
/** A name or path as typed, checked as csvmax checks keys (server.js keyProblem): an error message, or ''. */
export const pathProblem = (path) => server.keyProblem(path) || (path.split('/')[0] === 'csvmax' ? 'csvmax is reserved on the server; pick another name.' : '')

// --- The listing ------------------------------------------------------------------------------------------------------

const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** A search box's text as the words search() matches. */
export const searchWords = (query) => fold(query).split(/\s+/).filter(Boolean)

/** `madeFolders`: a computed Set of folders made here ('notes/'), which hold nothing on the server yet. */
export function useListing(madeFolders) {
  const files = ref([])
  const publicFolders = ref(new Set())
  const publicVia = ref(new Map())
  const loaded = ref(false)
  const listError = ref('')

  async function reload() {
    try {
      const listed = await server.listAll()
      files.value = listed.files
      publicFolders.value = new Set(listed.publicFolders)
      publicVia.value = new Map(listed.publicSubfolders.map((f) => [f.key, f.via]))
      listError.value = ''
    } catch (e) {
      listError.value = e.message
    } finally {
      loaded.value = true
    }
  }

  const byPath = computed(() => new Map(files.value.map((f) => [f.key, f])))
  /** The public folder a folder ('' for the top) is public through, itself or the nearest above it, or ''. */
  function publicThrough(folder) {
    for (let f = folder; f; f = parentOf(f)) if (publicFolders.value.has(f)) return f
    return ''
  }
  /** Every folder: from the files' paths and the ones made here, with their parents. */
  const allFolders = computed(() => {
    const set = new Set()
    const add = (path) => {
      for (let i = path.indexOf('/'); i >= 0; i = path.indexOf('/', i + 1)) set.add(path.slice(0, i + 1))
    }
    for (const f of files.value) add(f.key)
    for (const f of madeFolders.value) add(f)
    return [...set].sort()
  })
  /** Each folder's file count, total size and newest upload, at any depth. */
  const folderStats = computed(() => {
    const stats = new Map()
    for (const f of files.value)
      for (let i = f.key.indexOf('/'); i >= 0; i = f.key.indexOf('/', i + 1)) {
        const path = f.key.slice(0, i + 1)
        const s = stats.get(path) ?? { count: 0, size: 0, uploaded: '' }
        s.count++
        s.size += f.size
        if (f.uploaded > s.uploaded) s.uploaded = f.uploaded
        stats.set(path, s)
      }
    return stats
  })
  function folderEntry(path) {
    const stats = folderStats.value.get(path)
    if (!stats) return { path, name: baseName(path), folder: true, count: 0, size: 0, uploaded: '', empty: true }
    const via = publicVia.value.get(path)
    return { path, name: baseName(path), folder: true, ...stats, public: publicFolders.value.has(path) || !!via, via }
  }
  const fileEntry = (f) => ({ path: f.key, name: baseName(f.key), folder: false, size: f.size, uploaded: f.uploaded, public: !!f.public, via: f.via, thumb: !!f.thumb })
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.path.localeCompare(b.path, undefined, { numeric: true })
  /** What's directly in a folder ('' for the top): its folders first, then its files, each by name. */
  function entriesIn(cwd) {
    const folders = allFolders.value.filter((p) => p.length > cwd.length && p.startsWith(cwd) && p.indexOf('/', cwd.length) === p.length - 1)
    const list = files.value.filter((f) => f.key.startsWith(cwd) && !f.key.includes('/', cwd.length))
    return [...folders.map(folderEntry).sort(byName), ...list.map(fileEntry).sort(byName)]
  }
  /** Names and paths across the whole server, folders too: case and accents don't matter, every word must appear. */
  function search(words) {
    const match = (path) => {
      const p = fold('/' + path)
      return words.every((w) => p.includes(w))
    }
    return [...allFolders.value.filter(match).map(folderEntry).sort(byName), ...files.value.filter((f) => match(f.key)).map(fileEntry).sort(byName)]
  }
  return { files, loaded, listError, reload, byPath, publicThrough, allFolders, entriesIn, search }
}

// --- Uploads ------------------------------------------------------------------------------------------------------------

const OPTIMIZE_KEY = 'csvmax:optimize-images'
/** Optimize images (images.js optimize), shared with the Server path picker's uploader: on unless turned off. */
export const optimizeOn = ref(localStorage.getItem(OPTIMIZE_KEY) !== 'false')
export function setOptimize(on) {
  optimizeOn.value = on
  localStorage.setItem(OPTIMIZE_KEY, String(on))
}

/**
 * Uploads [{ path, file }] (full keys), refusing what the server can't keep and asking before replacing what
 * `exists(path)` says is there. Images are optimized first while Optimize images is on (the key keeps the name the
 * optimized file has: photo.avif becomes photo.webp), and get their thumbnail where the server keeps them (server.js
 * makesThumbs). Resolves to the [{ path, file }] written, as sent; the status line tells the rest.
 */
export async function uploadFiles(items, exists) {
  const refused = []
  let keep = []
  for (const i of items) {
    const problem = pathProblem(i.path)
    if (problem) refused.push(`${i.path}: ${problem}`)
    else if (!i.file.size) refused.push(`${i.path}: empty files can’t be stored`)
    else if (i.file.size > server.MAX_BYTES) refused.push(`${i.path}: over 10 MB`)
    else keep.push(i)
  }
  if (refused.length) {
    const a = await ask({
      title: keep.length ? `${refused.length} of ${items.length} files can’t be uploaded` : 'Not uploaded',
      list: refused,
      buttons: keep.length ? [{ id: 'ok', label: `Upload the other ${keep.length}`, primary: true }] : [],
    })
    if (!a) keep = []
  }
  if (!keep.length) return []
  notify(optimizeOn.value ? 'Preparing…' : `Uploading… 0 of ${keep.length}`, 'busy')
  if (optimizeOn.value) {
    const { optimize } = await import('./images.js')
    keep = await Promise.all(
      keep.map(async (i) => {
        const { file, optimized } = await optimize(i.file).catch(() => ({ optimized: false }))
        // The path keeps its own name (a pasted image's pasted-<time>.png); only a changed extension is taken over.
        return optimized ? { path: i.path.replace(/[^.]*$/, file.name.split('.').pop()), file } : i
      })
    )
  }
  const clashes = keep.filter((i) => exists(i.path))
  let todo = keep
  if (clashes.length) {
    status.value = null
    const a = await ask({
      title: clashes.length === 1 ? 'A file with that name is already there' : `${clashes.length} files are already there`,
      message: 'Overwrite replaces them with the uploaded files; Skip uploads only the new ones.',
      list: clashes.map((i) => i.path),
      buttons: [...(clashes.length < keep.length ? [{ id: 'skip', label: 'Skip those' }] : []), { id: 'overwrite', label: 'Overwrite', danger: true }],
    })
    if (!a) return []
    if (a.button === 'skip') todo = keep.filter((i) => !clashes.includes(i))
  }
  if (!todo.length) return []
  const thumbs = await server.makesThumbs()
  let done = 0
  const failed = []
  const written = []
  const queue = [...todo]
  const worker = async () => {
    for (let i; (i = queue.shift()); ) {
      try {
        const saved = await server.uploadFile(i.path, i.file)
        if (thumbs) await server.storeThumb(i.path, i.file, saved.uploaded)
        written.push(i)
      } catch (e) {
        failed.push(`${i.path}: ${e.message}`)
      }
      notify(`Uploading… ${++done} of ${todo.length}`, 'busy')
    }
  }
  notify(`Uploading… 0 of ${todo.length}`, 'busy')
  await Promise.all([worker(), worker(), worker()])
  server.forgetThumbs()
  if (failed.length) notify(`${failed.length} not uploaded: ${failed.join('; ')}`, 'error')
  else notify(`Uploaded ${todo.length === 1 ? todo[0].path : todo.length + ' files'}`)
  return written
}

/** Every file under a dropped entry, with its path relative to the drop. */
export async function entryFiles(entry, prefix = '') {
  if (entry.isFile) return [{ path: prefix + entry.name, file: await new Promise((res, rej) => entry.file(res, rej)) }]
  const reader = entry.createReader()
  const children = []
  for (let batch; (batch = await new Promise((res, rej) => reader.readEntries(res, rej))).length; ) children.push(...batch)
  return (await Promise.all(children.map((c) => entryFiles(c, prefix + entry.name + '/')))).flat()
}
