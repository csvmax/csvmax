// Ported from the csvmax app's src/csvy.js: reading a CSVY file's YAML front matter (its view and settings).

import { load } from 'js-yaml'

// `---`, the YAML, `---`, each on a line of its own, at the very start.
const FRONT_MATTER = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/

/** { yaml, csv } when the text starts with a front matter block, else null. */
export function splitFrontMatter(text) {
  const m = FRONT_MATTER.exec(text)
  return m ? { yaml: m[1] ?? '', csv: text.slice(m[0].length) } : null
}

const isMap = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const entries = (x) => (isMap(x) ? Object.entries(x) : [])

// The front matter keys csvmax writes (csvmax csvy.js toMeta). A map with none of them isn't the csvmax app's.
const KEYS = [
  'version',
  'header',
  'delimiter',
  'zoom',
  'galleryZoom',
  'rowHeight',
  'quickFilter',
  'filters',
  'sort',
  'hidden',
  'frozen',
  'widths',
  'types',
  'summaries',
  'dismissedSuggestions',
  'reports',
  'gallery',
  'tab',
]

// Views saved before one field type per column kept chips, Markdown, URL and formula columns apart from
// their type. migrateColumns turns such columns into the one types list ([name, entry]); a view in the new
// shape passes through. (csvmax marks this "REMOVE AFTER batch 9"; keep it while csvmax reads such files.)
const OLD_KEYS = ['chips', 'chipSettings', 'markdown', 'urls', 'formulas']

export function migrateColumns(c) {
  if (!isMap(c) || !OLD_KEYS.some((k) => k in c)) return c
  const { chips, chipSettings, markdown, urls, formulas, types, ...rest } = c
  const list = (x) => (Array.isArray(x) ? x : [])
  const str = (x) => typeof x === 'string'
  const byName = new Map(list(types).filter((t) => Array.isArray(t) && str(t[0])))
  const settings = new Map(list(chipSettings).filter((t) => Array.isArray(t) && str(t[0]) && isMap(t[1])))
  const add = (name, entry) => str(name) && !byName.has(name) && byName.set(name, entry)
  for (const name of list(markdown)) add(name, { type: 'markdown' })
  for (const name of list(chips)) {
    const s = settings.get(name) ?? {}
    const dictionary = Array.isArray(s.dictionary) ? s.dictionary : null
    add(
      name,
      s.strict === true && dictionary
        ? { type: 'chips', multi: s.multi === true, open: false, dictionary }
        : { type: 'chips', multi: s.multi === true, open: true, extra: dictionary ?? [] },
    )
  }
  for (const name of list(urls)) add(name, { type: 'url' })
  for (const f of list(formulas)) {
    if (isMap(f) && str(f.name)) byName.set(f.name, { type: 'formula', formula: f.formula, format: f.format ?? null, after: f.after ?? null })
  }
  return { ...rest, types: [...byName] }
}

/** Back from front matter to { view, settings }, unchecked; null when there is nothing of csvmax in it. */
export function fromMeta(m) {
  if (!isMap(m) || !KEYS.some((k) => k !== 'version' && k in m)) return null
  const list = (x) => (Array.isArray(x) ? x : [])
  return {
    view: {
      reports: list(m.reports),
      columns: {
        types: entries(m.types),
        // Older files' keys, for migrateColumns.
        ...Object.fromEntries(OLD_KEYS.filter((k) => k in m).map((k) => [k, k === 'chipSettings' ? entries(m[k]) : m[k]])),
      },
    },
    settings: { header: m.header, delimiter: m.delimiter },
  }
}

/** The front matter's YAML as an object; throws when it can't be read. */
export const readYaml = (yaml) => load(yaml)
