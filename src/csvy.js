// CSVY: the CSV text after a YAML front matter block holding the view (csvhaus:view in App.vue)
// and the settings that go with it. The YAML library is only fetched when one is read or written.

// `---`, the YAML, `---`, each on a line of its own, at the very start.
const FRONT_MATTER = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/

/** { yaml, csv } when the text starts with a front matter block, else null. */
export function splitFrontMatter(text) {
  const m = FRONT_MATTER.exec(text)
  return m ? { yaml: m[1] ?? '', csv: text.slice(m[0].length) } : null
}

const yamlLib = () => import('js-yaml')
const isMap = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const entries = (x) => (isMap(x) ? Object.entries(x) : [])

/**
 * The front matter for a view as App saves it ({ filter, rules, columns, reports, gallery, tab }) and its settings
 * ({ header, delimiter, zoom, galleryZoom, rowHeight }). Key names are part of the format: keep them.
 */
export function toMeta({ filter = '', rules = [], columns: c = {}, reports = [], gallery: g = null, tab = null }, { header, delimiter, zoom, galleryZoom, rowHeight }) {
  return {
    version: 1,
    header,
    // Only when set by hand; without it the delimiter is detected.
    ...(delimiter ? { delimiter } : {}),
    // Text size: zoom is the table's, galleryZoom the Gallery's. Files saved before galleryZoom have zoom for both.
    zoom,
    galleryZoom,
    rowHeight,
    quickFilter: filter,
    // column: the column's position, counting from 0.
    filters: rules.map(({ column, op, value, join }) => ({ column, op, value, join })),
    sort: c.sort ? { column: c.sort.title, direction: c.sort.dir } : null,
    hidden: c.hidden ?? [],
    frozen: c.frozen ?? null,
    widths: Object.fromEntries(c.widths ?? []),
    // Each column's field type with its settings, by name (types.js columnType): Text columns have none.
    // Formula columns are here in table order, with their formula, format and the column left of them.
    types: Object.fromEntries(c.types ?? []),
    summaries: Object.fromEntries(c.summaries ?? []),
    // Columns whose type suggestion was dismissed.
    dismissedSuggestions: c.dismissed ?? [],
    // SQL reports, in the order the menu lists them.
    reports: reports.map(({ title, query }) => ({ title, query })),
    // Gallery view: on or off, the cards' title column, the fields they show in order (null: every
    // visible column), the Markdown column an opened card shows as its main content, and the cards' width:
    // small, medium or large.
    gallery: { enabled: !!g?.on, title: g?.title ?? null, fields: g?.fields ?? null, mainContent: g?.main ?? null, cardSize: g?.size ?? 'medium' },
    // The tab last used on the file: table, gallery or text.
    tab,
  }
}

const KEYS = Object.keys(toMeta({}, { delimiter: ',' }))

// --- REMOVE AFTER batch 9: migration of views saved before one field type per column ----------------
// Views (csvhaus:view, server CSV files' views) and CSVY files saved before kept a column's chips,
// chip settings, Markdown, URL and formula columns apart from its type: chips, chipSettings, markdown,
// urls and formulas next to types. migrateColumns turns such a view's columns into the one types list
// ([name, entry], types.js columnType), wherever a view is read: App's validView (stored views, server
// views, opened CSVY files) and SQL on other server CSVY files. A view in the new shape passes through.
// An open chip dictionary (other values allowed) becomes extras: the table drops the ones cells use as
// soon as it has the cells, so only unused values stay. Precedence is the old one: a type, then
// Markdown, chips, URL.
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
        : { type: 'chips', multi: s.multi === true, open: true, extra: dictionary ?? [] }
    )
  }
  for (const name of list(urls)) add(name, { type: 'url' })
  for (const f of list(formulas)) {
    if (isMap(f) && str(f.name)) byName.set(f.name, { type: 'formula', formula: f.formula, format: f.format ?? null, after: f.after ?? null })
  }
  return { ...rest, types: [...byName] }
}
// --- end of REMOVE AFTER batch 9 -----------------------------------------------------------------------

/**
 * Back from front matter to { view, settings } in the shapes toMeta takes, unchecked: App checks
 * them as it checks a stored view. null when there is nothing of csvhaus in it.
 */
export function fromMeta(m) {
  if (!isMap(m) || !KEYS.some((k) => k !== 'version' && k in m)) return null
  const list = (x) => (Array.isArray(x) ? x : [])
  return {
    view: {
      filter: m.quickFilter,
      reports: list(m.reports),
      gallery: isMap(m.gallery)
        ? { on: m.gallery.enabled, title: m.gallery.title, fields: m.gallery.fields, main: m.gallery.mainContent, size: m.gallery.cardSize }
        : null,
      tab: m.tab,
      rules: list(m.filters),
      columns: {
        hidden: m.hidden,
        types: entries(m.types),
        // Older files' keys, for migrateColumns. REMOVE AFTER batch 9 (with the block above).
        ...Object.fromEntries(OLD_KEYS.filter((k) => k in m).map((k) => [k, k === 'chipSettings' ? entries(m[k]) : m[k]])),
        widths: entries(m.widths),
        frozen: m.frozen,
        formulas: m.formulas,
        summaries: entries(m.summaries),
        dismissed: m.dismissedSuggestions,
        sort: isMap(m.sort) ? { title: m.sort.column, dir: m.sort.direction } : null,
      },
    },
    settings: { header: m.header, delimiter: m.delimiter, zoom: m.zoom, galleryZoom: m.galleryZoom, rowHeight: m.rowHeight },
  }
}

/** The front matter's YAML as an object; throws when it can't be read. */
export async function readYaml(yaml) {
  const { load } = await yamlLib()
  return load(yaml)
}

/** The meta as YAML, ending in a newline. */
export async function toYaml(meta) {
  const { dump } = await yamlLib()
  return dump(meta, { lineWidth: -1, noRefs: true })
}

/** A CSVY file: the front matter, then the CSV text exactly as it is. */
export async function writeCsvy(meta, csv) {
  return `---\n${await toYaml(meta)}---\n${csv}`
}
