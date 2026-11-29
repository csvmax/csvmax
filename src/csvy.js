// CSVY: the CSV text after a YAML front matter block holding the view (csvmax:view in App.vue)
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
 * The front matter for a view as App saves it ({ filter, rules, columns, reports, gallery, tab, headerHint }) and its settings
 * ({ header, delimiter, zoom, galleryZoom, popupSize, popupZoom, rowHeight }). Key names are part of the format: keep them.
 */
export function toMeta({ filter = '', rules = [], columns: c = {}, reports = [], gallery: g = null, tab = null, headerHint = null }, { header, delimiter, zoom, galleryZoom, popupSize, popupZoom, rowHeight }) {
  return {
    version: 1,
    header,
    // Only when set by hand; without it the delimiter is detected.
    ...(delimiter ? { delimiter } : {}),
    // Text size: zoom is the table's, galleryZoom the Gallery's. Files saved before galleryZoom have zoom for both.
    zoom,
    galleryZoom,
    // The card popup's size (small, medium or large) and zoom. Files saved before them have neither.
    popupSize,
    popupZoom,
    rowHeight,
    quickFilter: filter,
    // column: the column's position, counting from 0.
    filters: rules.map(({ column, op, value, join }) => ({ column, op, value, join })),
    sort: c.sort ? { column: c.sort.title, direction: c.sort.dir } : null,
    // Group by: up to three columns by name, outermost first, each with its groups' order (asc or desc).
    groupBy: (c.groups ?? []).map(({ title, dir }) => ({ column: title, direction: dir })),
    // Collapse all was used last: groups start collapsed. toggledGroups are the groups the other way (collapsed
    // ones, or after Collapse all the expanded ones), each as its values from the outermost level in ('' for (Empty)).
    allGroupsCollapsed: !!c.groupsClosed,
    toggledGroups: c.toggled ?? [],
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
    // visible column), the Markdown column (or Server path one) an opened card shows as its main content, the URL
    // or Server path column of images it shows as its main image, whether cards show that image on top or only
    // that image, and the cards' width: small, medium or large. The title, main content and main image are the
    // table's row popup's too; a title of { rowNumber: true } is the row's number ("Row #N").
    gallery: {
      enabled: !!g?.on,
      title: g?.title ?? null,
      fields: g?.fields ?? null,
      mainContent: g?.main ?? null,
      mainImage: g?.image ?? null,
      showImageOnCards: !!g?.cover,
      showOnlyMainImage: !!g?.only,
      cardSize: g?.size ?? 'medium',
    },
    // The tab last used on the file: table, gallery or text.
    tab,
    // The Header row hint ("first row looks like data / names") was dismissed: a hash of the first row it was
    // dismissed for (it shows again when the first row changes), or null.
    headerHintDismissed: headerHint,
  }
}

const KEYS = Object.keys(toMeta({}, { delimiter: ',' }))

/**
 * Back from front matter to { view, settings } in the shapes toMeta takes, unchecked: App checks
 * them as it checks a stored view. null when there is nothing of csvmax in it.
 */
export function fromMeta(m) {
  if (!isMap(m) || !KEYS.some((k) => k !== 'version' && k in m)) return null
  const list = (x) => (Array.isArray(x) ? x : [])
  return {
    view: {
      filter: m.quickFilter,
      reports: list(m.reports),
      gallery: isMap(m.gallery)
        ? {
            on: m.gallery.enabled,
            title: m.gallery.title,
            fields: m.gallery.fields,
            main: m.gallery.mainContent,
            image: m.gallery.mainImage,
            cover: m.gallery.showImageOnCards,
            only: m.gallery.showOnlyMainImage,
            size: m.gallery.cardSize,
          }
        : null,
      tab: m.tab,
      headerHint: m.headerHintDismissed,
      rules: list(m.filters),
      columns: {
        hidden: m.hidden,
        types: entries(m.types),
        widths: entries(m.widths),
        frozen: m.frozen,
        summaries: entries(m.summaries),
        dismissed: m.dismissedSuggestions,
        sort: isMap(m.sort) ? { title: m.sort.column, dir: m.sort.direction } : null,
        groups: list(m.groupBy).map((g) => (isMap(g) ? { title: g.column, dir: g.direction } : null)),
        groupsClosed: m.allGroupsCollapsed,
        toggled: m.toggledGroups,
      },
    },
    settings: { header: m.header, delimiter: m.delimiter, zoom: m.zoom, galleryZoom: m.galleryZoom, popupSize: m.popupSize, popupZoom: m.popupZoom, rowHeight: m.rowHeight },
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
