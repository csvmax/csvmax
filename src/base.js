// A base: a *.base.yaml file on the server that lists CSVY files (its tables; a .csv one is listed but not opened), opened together in base mode
// (BaseApp.vue). docs/bases.md describes the file. Loaded with base mode, not with the app.
import { readYaml, toYaml } from './csvy.js'
import { DEFAULT_ICON, DEFAULT_ICON_COLOR, hexColor } from './base-icons.js'
import { connection, isBase, isTable, keptFiles, keptInPage, listBases, listFiles, pathKey, readFile, readHead } from './server.js'
import { isSealed, headerInfo } from './sealed.js'

// Keys this version reads and writes; any other key in the file is kept as it is when the base is saved.
const KNOWN = ['name', 'icon', 'iconColor', 'background', 'welcome', 'layout', 'tables', 'reports', 'apps', 'links']

/** The name a base file starts with: its file name without .base.yaml (or .base.enc). */
export const nameFromKey = (key) => key.split('/').at(-1).replace(/\.base\.(yaml|enc)$/i, '')
/** A table's name from its path: the file name without .csv or .csvy. */
export const nameFromPath = (path) => path.split('/').at(-1).replace(/\.csvy?$/i, '')
/** Whether key is an app's file (a base's apps:, docs/bases.md's Apps): <Name>.app.html. */
export const isApp = (key) => /\.app\.html$/i.test(key)
/** An app's name from its path: the file name without .app.html. */
export const nameFromApp = (path) => path.split('/').at(-1).replace(/\.app\.html$/i, '')

// What a table name can't hold or be: queries name tables in brackets ([TV Shows]), next to data (a file's own
// table) and file1, file2… (server files a query names); an object's own property names confuse AlaSQL.
const BAD_CHARS = /[[\]\\"'`\r\n]/
const reserved = (n) => /^(data|file\d+)$/i.test(n) || /\.csvy?$/i.test(n) || n in Object.prototype

/** Why a table name can't be used, or ''. others: the other tables' names. */
export function tableNameProblem(name, others = []) {
  const n = name.trim()
  if (!n) return 'A table needs a name.'
  if (BAD_CHARS.test(n)) return `“${n}”: a table name can’t hold [ ] \\ " ' or \`.`
  if (reserved(n)) return `“${n}” can’t be a table’s name: SQL reports use it for something else.`
  if (others.some((o) => o.trim().toLowerCase() === n.toLowerCase())) return `Two tables are called “${n}”.`
  return ''
}

/**
 * A base file's text as { name, icon, iconColor, background, welcome, layout, tables: [{ name, path }], reports: [{ title, query }],
 * apps: [{ name, path, icon?, viewOf?, onDemand?, edits? }], rest }: what isn't valid is left out or made valid (a missing name from the file's, a table given only as a path
 * named after its file, a repeated table name numbered), and rest holds the keys this version doesn't know. Throws
 * when the text isn't YAML or isn't a mapping.
 */
export async function readBase(text, key) {
  const raw = text.trim() ? await readYaml(text) : {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('it isn’t a YAML mapping (name:, tables:…)')
  return normalBase(raw, key)
}

/** readBase's answer for a base's fields already read (an encrypted base's, as its file holds them). */
export function normalBase(raw, key) {
  const str = (x) => (typeof x === 'string' ? x.trim() : '')
  const tables = []
  for (const t of Array.isArray(raw.tables) ? raw.tables : []) {
    const path = pathKey(typeof t === 'string' ? t : str(t?.path))
    if (!path || !isTable(path) || tables.some((x) => x.path === path)) continue
    let name = (str(t?.name) || nameFromPath(path)).replace(new RegExp(BAD_CHARS, 'g'), ' ').trim() || 'Table'
    if (reserved(name)) name = `${name} table`
    const start = name
    for (let i = 2; tables.some((x) => x.name.toLowerCase() === name.toLowerCase()); i++) name = `${start} ${i}`
    tables.push({ name, path })
  }
  return {
    name: str(raw.name) || nameFromKey(key),
    icon: /^[a-z0-9-]+$/.test(str(raw.icon)) ? str(raw.icon) : DEFAULT_ICON,
    iconColor: hexColor(raw.iconColor) ?? DEFAULT_ICON_COLOR,
    // null: the app's own background.
    background: hexColor(raw.background),
    // The demo's welcome popup shows it (Markdown) in place of its own intro; '' for none.
    welcome: typeof raw.welcome === 'string' ? raw.welcome : '',
    // How the base shows its tables: 'tabs' (the file has no layout:) or 'desktop' (icons, each table in a window).
    layout: raw.layout === 'desktop' ? 'desktop' : 'tabs',
    tables,
    reports: (Array.isArray(raw.reports) ? raw.reports : [])
      .filter((r) => r && typeof r.query === 'string')
      .map((r) => ({ title: typeof r.title === 'string' ? r.title : '', query: r.query })),
    apps: readApps(raw.apps),
    links: readLinks(raw.links, tables.map((t) => t.name)),
    rest: Object.fromEntries(Object.entries(raw).filter(([k]) => !KNOWN.includes(k))),
  }
}

// By key, size and time: a base file read once per change for the lists of bases (BaseList, DemoBases), where
// GET /?bases (basesInfo) doesn't have it.
const infos = new Map()
/**
 * What a list shows of a base file f ({ key, size, uploaded }): { name, icon, iconColor, welcome, tables } (a count), or
 * null when it can't be read. An encrypted base's is its readable header (its first line, all that is read), with
 * encrypted: true, no welcome and tables null.
 */
export function baseInfo(f) {
  const id = `${f.key}\n${f.size}\n${f.uploaded}`
  if (!infos.has(id))
    infos.set(
      id,
      isSealed(f.key)
        ? readHead(f.key).then((line) => listedInfo({ key: f.key, encrypted: true, ...headerInfo(`${line}\n`) }), () => null)
        : readFile(f.key)
            .then((text) => readBase(text, f.key))
            .then((b) => ({ name: b.name, icon: b.icon, iconColor: b.iconColor, welcome: b.welcome, tables: b.tables.length }), () => null)
    )
  return infos.get(id)
}

// What GET /?bases said of each base (server.js listBases), with its size and time: still good while the file list
// (GET /) gives the same. An entry that comes without them takes the ones the file list gave the file when ?bases was
// asked for it (basesInfo), and isn't kept otherwise. ?bases is asked again only when a listed base has none of its own
// (new, changed or renamed, here or elsewhere). Per connection; off for one whose server doesn't answer ?bases.
let fromSpace = { id: '', off: false, entries: new Map() }
const stamp = (f) => `${f.size}\n${f.uploaded}`
const stamped = (b) => Number.isInteger(b.size) && typeof b.uploaded === 'string'
const text = (x) => (typeof x === 'string' ? x.trim() : '')
/** baseInfo's answer from a ?bases entry: the same defaults readBase gives a file without the field. */
const listedInfo = (b) =>
  'error' in b
    ? null
    : {
        name: text(b.name) || nameFromKey(b.key),
        icon: /^[a-z0-9-]+$/.test(text(b.icon)) ? text(b.icon) : DEFAULT_ICON,
        iconColor: hexColor(b.iconColor) ?? DEFAULT_ICON_COLOR,
        welcome: typeof b.welcome === 'string' && !b.encrypted ? b.welcome : '',
        // An encrypted base's tables are inside it: how many isn't readable.
        tables: b.encrypted ? null : Number.isInteger(b.tables) && b.tables >= 0 ? b.tables : 0,
        ...(b.encrypted ? { encrypted: true } : {}),
      }
/** The cache of this connection's ?bases. */
function space() {
  const id = `${connection.value?.url}\n${connection.value?.token}`
  if (fromSpace.id !== id) fromSpace = { id, off: false, entries: new Map() }
  return fromSpace
}
/**
 * GET /?bases, its entries kept in sp (files: the file list's stamps, for entries without their own); null, with sp
 * off, where the server doesn't answer it.
 */
async function askBases(sp, files = []) {
  const listed = await listBases()
  if (!listed) return (sp.off = true), null
  for (const b of listed) {
    const f = stamped(b) ? b : files.find((x) => x.key === b.key)
    if (f) sp.entries.set(b.key, { stamp: stamp(f), info: listedInfo(b) })
  }
  return listed
}

/**
 * baseInfo of each base file in files ([{ key, size, uploaded }], from listFiles), as a Map by key, from one GET
 * /?bases where the server has it (none when an earlier one, allBasesInfo's included, already has them all); each file
 * is read on its own where it doesn't (a 404 or any other answer, offline), for a base ?bases leaves out, and for a
 * demo file saved in this page's memory.
 */
export async function basesInfo(files) {
  const sp = space()
  const known = (f) => !keptInPage(f.key) && sp.entries.get(f.key)?.stamp === stamp(f)
  if (!sp.off && files.some((f) => !keptInPage(f.key) && !known(f))) {
    try {
      await askBases(sp, files)
    } catch {}
  }
  return new Map(await Promise.all(files.map(async (f) => [f.key, known(f) ? sp.entries.get(f.key).info : await baseInfo(f)])))
}

/**
 * Every base in the space with its baseInfo, as a Map by key, without the file list: one GET /?bases (its entries kept
 * for basesInfo), and the demo's base files saved in this page's memory read from there. Where the server doesn't
 * answer ?bases (or it fails), the file list and basesInfo, as the Open file dialog does. Throws when that fails too.
 */
export async function allBasesInfo() {
  const sp = space()
  let listed = null
  if (!sp.off) {
    try {
      listed = await askBases(sp)
    } catch {}
  }
  if (!listed) return basesInfo((await listFiles()).filter((f) => isBase(f.key)))
  const kept = keptFiles().filter((f) => isBase(f.key))
  return new Map([
    ...listed.filter((b) => !keptInPage(b.key)).map((b) => [b.key, listedInfo(b)]),
    ...(await Promise.all(kept.map(async (f) => [f.key, await baseInfo(f)]))),
  ])
}

const json = (x) => JSON.stringify(x)
/** A copy of plain data (YAML's) that shares nothing with it, Vue's reactive objects included. */
export const copy = (x) => JSON.parse(json(x))
/** What a base's file holds (fields as readBase gives them, its tables as [{ name, path }]), as a copy. */
export const snapshot = (b, tables) =>
  copy({
    name: b.name,
    icon: b.icon,
    iconColor: b.iconColor,
    background: b.background ?? null,
    welcome: b.welcome ?? '',
    layout: b.layout === 'desktop' ? 'desktop' : 'tabs',
    tables: tables.map(({ name, path }) => ({ name, path })),
    reports: b.reports.map(({ title, query }) => ({ title, query })),
    apps: (b.apps ?? []).map(appEntry),
    links: b.links ?? [],
    rest: b.rest,
  })
export const same = (a, b) => json(a) === json(b)

/**
 * Two changes to one base file (snapshots) since base: each key takes the change made to it, mine where both changed
 * it. The keys are whole: two tables lists or two reports lists changed on both sides aren't combined.
 */
export function merge(base, mine, theirs) {
  return Object.fromEntries(Object.keys(mine).map((k) => [k, same(mine[k], base?.[k]) ? theirs[k] : mine[k]]))
}

/** The base as its file's text: the keys in a fixed order, then the ones kept from the file. */
export const writeBase = (base) => toYaml(baseObject(base))

/** What a base file holds as an object (writeBase's YAML, an encrypted base's base part): the keys in a fixed order, then the ones kept from the file. */
export function baseObject(base) {
  return {
    name: base.name,
    icon: base.icon,
    iconColor: base.iconColor,
    ...(base.background ? { background: base.background } : {}),
    ...(base.welcome ? { welcome: base.welcome } : {}),
    ...(base.layout === 'desktop' ? { layout: 'desktop' } : {}),
    tables: base.tables.map(({ name, path }) => ({ name, path })),
    ...(base.reports.length ? { reports: base.reports.map(({ title, query }) => ({ title, query })) } : {}),
    ...(base.apps?.length ? { apps: base.apps.map(appEntry) } : {}),
    ...(base.links?.length ? { links: base.links.map(([a, b]) => ({ [a.table]: a.field, [b.table]: b.field })) } : {}),
    ...base.rest,
  }
}

/**
 * A report's query with a table renamed: [from] anywhere (a table or a column's table, [Movies].Title) and a bare
 * from after FROM or JOIN become [to]. String literals and comments are left as they are.
 */
export function renameTable(query, from, to) {
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`'(?:[^']|'')*'|--[^\\n]*|/\\*[\\s\\S]*?\\*/|\\[${esc}\\]|\\b(FROM|JOIN)(\\s+)${esc}\\b`, 'gi')
  return query.replace(re, (m, word, gap) => (word ? `${word}${gap}[${to}]` : m.startsWith('[') ? `[${to}]` : m))
}

/**
 * The base file's links: each a mapping of two table names to a column of each, the pair of link columns
 * (Books: Authors, Authors: Books), or a list of two "Table.Column" names ([Books.Authors, Authors.Books]), as
 * [[{ table, field }, { table, field }]]. One that isn't two different tables with a column name each, or repeats a
 * column already linked, is left out. names: the base's table names, so a dotted name splits after the table's.
 */
function readLinks(list, names) {
  const dotted = (s) => {
    if (typeof s !== 'string') return null
    const t = names.filter((n) => s.startsWith(`${n}.`)).sort((a, b) => b.length - a.length)[0] ?? s.slice(0, Math.max(s.indexOf('.'), 0))
    return [t, t ? s.slice(t.length + 1) : '']
  }
  const out = []
  const used = new Set()
  for (const item of Array.isArray(list) ? list : []) {
    const sides = Array.isArray(item) ? item.map(dotted) : item && typeof item === 'object' ? Object.entries(item) : []
    if (sides.length !== 2 || sides.some((s) => !s || typeof s[0] !== 'string' || !s[0].trim() || typeof s[1] !== 'string' || !s[1].trim())) continue
    const pair = sides.map(([table, field]) => ({ table: table.trim(), field: field.trim() }))
    const ids = pair.map((s) => `${s.table.toLowerCase()}\u0001${s.field}`)
    if (pair[0].table.toLowerCase() === pair[1].table.toLowerCase() || ids.some((id) => used.has(id))) continue
    ids.forEach((id) => used.add(id))
    out.push(pair)
  }
  return out
}

/**
 * The base file's apps (docs/bases.md's Apps, public/apps-guide.md): each { name, path } of a <Name>.app.html file, with an
 * icon (a Lucide name), viewOf (the names of the tables it is a view of: it shows in their view switchers instead of
 * the header), onDemand (true: it shows nowhere on its own, only opened by a table's Button fields; viewOf is then
 * left out) and edits (true: the app may change the tables: cells, rows added and deleted, appbridge.js) only when set. A path alone
 * is named after its file; one that isn't an .app.html file, or is listed twice, is left out; a repeated name is
 * numbered. viewOf keeps the names as written (one string or a list): appViews says which tables of the base they name.
 */
function readApps(list) {
  const out = []
  for (const a of Array.isArray(list) ? list : []) {
    const path = pathKey(typeof a === 'string' ? a : typeof a?.path === 'string' ? a.path : '')
    if (!isApp(path) || out.some((x) => x.path === path)) continue
    const start = (typeof a?.name === 'string' && a.name.trim().replace(/\s+/g, ' ')) || nameFromApp(path) || 'App'
    let name = start
    for (let i = 2; out.some((x) => x.name.toLowerCase() === name.toLowerCase()); i++) name = `${start} ${i}`
    out.push(appEntry({ name, path, icon: a?.icon, viewOf: a?.viewOf, onDemand: a?.onDemand, edits: a?.edits }))
  }
  return out
}
/** An app's viewOf as a list of names: trimmed, blanks and repeats left out. */
const viewList = (v) => [...new Set((Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string').map((x) => x.trim()).filter(Boolean))]
/** An app's entry as the base file writes it: name and path; icon, viewOf (or onDemand) and edits only when set. */
export const appEntry = ({ name, path, icon, viewOf, onDemand, edits }) => ({
  name,
  path,
  ...(typeof icon === 'string' && /^[a-z0-9-]+$/.test(icon) ? { icon } : {}),
  ...(onDemand === true ? { onDemand: true } : viewList(viewOf).length ? { viewOf: viewList(viewOf) } : {}),
  ...(edits === true ? { edits: true } : {}),
})
/**
 * The tables an app is a view of, of those the base has (names): [] for a base-level app, which shows in the header
 * (or as a desktop icon), and for an on-demand one (onDemand), which shows nowhere until a Button field opens it. An
 * app whose viewOf names none of the base's tables is base-level too, so it never disappears.
 */
export const appViews = (app, names) => (app.onDemand ? [] : (app.viewOf ?? []).filter((n) => names.includes(n)))
/** Apps with a table renamed (Edit details): their viewOf follows. */
export const renameAppViews = (apps, from, to) => apps.map((a) => (a.viewOf?.includes(from) ? { ...a, viewOf: a.viewOf.map((n) => (n === from ? to : n)) } : a))

/** Links with a table renamed (Edit details). */
export const renameLinks = (links, from, to) => links.map((pair) => pair.map((s) => (s.table === from ? { ...s, table: to } : s)))
