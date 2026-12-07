// Typed columns: Number, Currency, Percent, Date, Date & time, Time, Duration.
//
// The CSV text is what a cell holds and shows. A type only says how that text
// is written: a Currency column with { symbol: '$', decimals: 2 } holds
// "$1,234.50" in the file. This module reads such text into a plain value, for
// sorting, filtering and totals, and writes a value back in a column's format.
//
// A column's type is { type, ...settings } (see DEFAULTS); fieldType() checks
// one and fills in what is missing. Text is no type: null. Every type is in
// one of three families (FAMILIES), and its values are numbers:
//   Number       number, currency, percent: the digits as written, so "$1,234.50"
//                is 1234.5 and "12.5%" is 12.5 (not 0.125, as Excel has it)
//   Date & time  date, datetime: milliseconds since 1970 of the wall-clock time,
//                read as UTC (Date.UTC(y, m - 1, d, h, min, s)): no time zone is
//                involved; time: seconds since midnight
//   Duration     duration: seconds
// Auto-number (autonumber) is a Number whose cells are whole numbers written as plain digits (12, -3),
// each in one row only; csvmax writes them (the column's largest + 1 for a new row), never typing.
// so a sum, average, minimum or maximum is plain arithmetic, and formatValue()
// writes the result in the column's format. Within a family a value means the
// same in every format: switching a column from Percent to Number to Currency
// keeps 12.5 as 12.5, and from Date to Date & time keeps the moment.
// Two more stand on their own (family 'mark'): Rating (rating), whole numbers from 1 to its max written as digits,
// read as numbers like a Number's (a blank cell has no rating; 0 is written blank); and Checkbox (checkbox), 1 for
// checked and 0 for unchecked, written as its style's pair (CHECK_STYLES: true / false, yes / no, x / blank…), with
// a blank cell unchecked and the usual spellings of yes and no read in any style.
//
//   read(text, field)      the value text stands for: in the column's format, or
//                          another format whose meaning is clear; null if neither
//   formatValue(v, field)  a value as text in the column's format
//   normalize(text, field) what to save when text is typed into a cell: { text } or { error }
//   convert(text, to, from) a cell's text after its column changes type, or null to leave it
//   problem(text, field)   '' when text is in the column's format, else what was expected
import { chipKey, colorName, newOption } from './chips.js'

// Every field type a column can have, in the order the Field settings dialog lists them. Text types
// (text … chips) and Formula are column types too (see columnType), but only the value types (number …
// duration, see fieldType) say how a cell's text is a value.
export const TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'longtext', label: 'Long text' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'url', label: 'URL' },
  { value: 'email', label: 'Email' },
  { value: 'chips', label: 'Chips' },
  { value: 'serverpath', label: 'Server path' },
  { value: 'number', label: 'Number' },
  { value: 'currency', label: 'Currency' },
  { value: 'percent', label: 'Percent' },
  { value: 'autonumber', label: 'Auto-number' },
  { value: 'date', label: 'Date' },
  { value: 'datetime', label: 'Date & time' },
  { value: 'time', label: 'Time' },
  { value: 'duration', label: 'Duration' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'rating', label: 'Rating' },
  { value: 'formula', label: 'Formula' },
  { value: 'button', label: 'Button' },
  { value: 'link', label: 'Link' },
  { value: 'lookup', label: 'Lookup' },
  { value: 'rollup', label: 'Rollup' },
]
// Types only a CSVY table in a base has: links to another of its tables, and what is read through them.
export const LINK_TYPES = ['link', 'lookup', 'rollup']
// A rollup's functions over the linked rows.
export const ROLLUPS = [
  { value: 'count', label: 'Count' },
  { value: 'sum', label: 'Sum' },
  { value: 'average', label: 'Average' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'list', label: 'List' },
]
// The functions whose results are the rolled-up column's numbers, which Show decimals can round.
export const ROLLUP_NUMBERS = ['sum', 'average', 'min', 'max']

export const typeLabel = (type) => TYPES.find((t) => t.value === type)?.label ?? 'Text'

// The families types come in, in the order the Field settings dialog lists them; heading: whether the
// list shows the family's name above its types.
export const FAMILIES = [
  { value: 'text', label: 'Text', heading: true, types: ['text', 'longtext', 'markdown', 'url', 'email', 'chips', 'serverpath'] },
  { value: 'number', label: 'Number', heading: true, types: ['number', 'currency', 'percent', 'autonumber'] },
  { value: 'date', label: 'Date & time', heading: true, types: ['date', 'datetime', 'time'] },
  { value: 'duration', label: 'Duration', heading: false, types: ['duration'] },
  { value: 'mark', label: 'Checkbox and rating', heading: false, types: ['checkbox', 'rating'] },
  { value: 'formula', label: 'Computed', heading: true, types: ['formula', 'button'] },
  { value: 'link', label: 'Links', heading: true, types: LINK_TYPES },
]
/** The family of a type name ('number', 'date', 'duration'), or 'text'. */
export const familyOf = (type) => FAMILIES.find((f) => f.types.includes(type))?.value ?? 'text'

// YYYY year, MM / M month with or without a leading zero, MMM its short English name, MMMM its full one, DD / D day.
export const DATE_PATTERNS = [
  'YYYY-MM-DD',
  'DD.MM.YYYY',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'DD-MM-YYYY',
  'YYYY/MM/DD',
  'D.M.YYYY',
  'M/D/YYYY',
  'D MMM YYYY',
  'MMM D, YYYY',
  'D MMMM YYYY',
  'MMMM D, YYYY',
]
// Names the format settings give some patterns.
export const PATTERN_LABELS = { 'D MMMM YYYY': 'Friendly' }
export const THOUSANDS = [
  { value: ',', label: '1,000' },
  { value: '.', label: '1.000' },
  { value: ' ', label: '1 000' },
  { value: "'", label: "1'000" },
  { value: '', label: 'None' },
]
export const DECIMAL_MARKS = ['.', ',']
export const POSITIONS = ['before', 'before-space', 'after', 'after-space']
// null is as many decimals as the value has.
export const DECIMALS = [null, 0, 1, 2, 3, 4, 5, 6]
// Show decimals (showDecimals): how many decimals Number, Currency and Percent cells (and a formula's or rollup's
// numbers) show, rounded; the file keeps the cells as written. Only fewer than Decimals: with Decimals 2, 0 or 1;
// with Any, 0 to 6, each at most that many (a cell with fewer shows as it is).
// Kept only when set, so a file saved before it had the setting saves as it was.
export const showChoices = (decimals) => DECIMALS.filter((d) => d !== null && (decimals === null || decimals === undefined || d < decimals))
const ROUNDED = ['number', 'currency', 'percent']

// How a Checkbox column writes its cells: checked (on) and unchecked (off; '' writes a blank cell).
export const CHECK_STYLES = [
  { value: 'true', on: 'true', off: 'false' },
  { value: 'TRUE', on: 'TRUE', off: 'FALSE' },
  { value: 'yes', on: 'yes', off: 'no' },
  { value: 'Yes', on: 'Yes', off: 'No' },
  { value: '1', on: '1', off: '0' },
  { value: 'x', on: 'x', off: '' },
  { value: '✓', on: '✓', off: '' },
  // As Airtable's CSV exports write them.
  { value: 'checked', on: 'checked', off: '' },
]
export const checkStyle = (field) => CHECK_STYLES.find((s) => s.value === field.style) ?? CHECK_STYLES[0]
// A Rating column's most stars.
export const RATING_MAX = 10

const DEFAULTS = {
  number: { decimals: null, thousands: ',', decimal: '.' },
  currency: { symbol: '$', position: 'before', decimals: 2, thousands: ',', decimal: '.' },
  percent: { decimals: null },
  autonumber: {},
  date: { pattern: 'YYYY-MM-DD' },
  datetime: { pattern: 'YYYY-MM-DD', clock: '24', seconds: false },
  time: { clock: '24', seconds: false },
  duration: { seconds: false },
  checkbox: { style: 'true' },
  rating: { max: 5 },
}

const VALID = {
  decimals: (v) => DECIMALS.includes(v),
  thousands: (v) => THOUSANDS.some((t) => t.value === v),
  decimal: (v) => DECIMAL_MARKS.includes(v),
  // No digits, signs or separators: they would make amounts unreadable.
  symbol: (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 8 && !/[\d\s.,'+\-()%:]/.test(v),
  position: (v) => POSITIONS.includes(v),
  pattern: (v) => DATE_PATTERNS.includes(v),
  clock: (v) => v === '12' || v === '24',
  seconds: (v) => typeof v === 'boolean',
  style: (v) => CHECK_STYLES.some((s) => s.value === v),
  max: (v) => Number.isInteger(v) && v >= 1 && v <= RATING_MAX,
}

/** A column type with its settings checked and the missing ones filled in; null for Text or anything unknown. */
export function fieldType(x) {
  const defaults = DEFAULTS[x?.type]
  if (!defaults) return null
  const out = { type: x.type }
  for (const [key, value] of Object.entries(defaults)) out[key] = VALID[key](x[key]) ? x[key] : value
  if ('decimal' in out && out.decimal === out.thousands) out.thousands = out.decimal === ',' ? '.' : ','
  if (ROUNDED.includes(x.type) && showChoices(out.decimals).includes(x.showDecimals)) out.showDecimals = x.showDecimals
  return out
}

/**
 * A cell's text as it shows with show decimals (field's Show decimals unless given): a number in field's format
 * rounded to them, in that format; any other text, or with none to show or no fewer than field's Decimals, as it is.
 */
export function shownText(text, field, show = field?.showDecimals) {
  const s = String(text ?? '')
  if (!Number.isInteger(show) || !ROUNDED.includes(field?.type) || !showChoices(field.decimals).includes(show)) return s
  const v = strict(s, field)
  if (v === null) return s
  // Decimals Any: at most show decimals (20.1 stays 20.1), never padded to more than the cell has.
  if (field.decimals === null) return formatValue(Number(v.toFixed(show)), field)
  return formatValue(v, { ...field, decimals: show })
}

/** A type's settings as they start out. */
export const defaultsOf = (type) => fieldType({ type })

// What a Server path column's picker offers: every file, images, Markdown files, or folders (from the keys' prefixes).
export const PATH_PICKS = [
  { value: 'all', label: 'All files' },
  { value: 'images', label: 'Images' },
  { value: 'markdown', label: 'Markdown files' },
  { value: 'folders', label: 'Folders only' },
]

const strings = (x) => (Array.isArray(x) ? [...new Set(x.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim()))] : [])

/** A chips column's saved options, checked: named once each (case aside), each with a color it knows. */
function optionList(list) {
  const out = []
  const seen = new Set()
  for (const x of list) {
    const name = typeof x === 'string' ? x.trim() : typeof x?.name === 'string' ? x.name.trim() : typeof x?.name === 'number' ? String(x.name) : ''
    if (!name || seen.has(chipKey(name))) continue
    seen.add(chipKey(name))
    out.push({ name, color: colorName(x?.color) ?? newOption(name, out).color })
  }
  return out
}

/**
 * A column's type entry, as the view keeps it per column, checked: { type, ...settings }, or null for
 * Text (no entry) and anything unknown.
 *   longtext, markdown, url, email   { type }
 *   chips     { type, multi, open, options: [{ name, color }], oneColor }: the column's options in the editor's order,
 *             each with a color name (chips.js COLORS); open is "Allow new values" (off: cells hold only options);
 *             oneColor: true when every chip in the column is one color (ONE_COLOR) rather than its option's. An option
 *             written as its name alone, or with a color csvmax doesn't know, gets one as a new option would.
 *             Saved before options: { type, multi, open: true, extra } or { type, multi, open: false, dictionary },
 *             read as they are; CsvTable gives such a column its options (chips.js legacyOptions) when it opens
 *   serverpath  { type, pick: 'all' | 'images' | 'markdown' | 'folders', multi, public, uploadFolder, uploadFirst }: a path from the server
 *             root; multi: several, one per line; public: picks are made public and cells keep their public URLs;
 *             uploadFolder: where the uploader (UploadDialog) opens ('' for the cell's or the column's folder); uploadFirst:
 *             editing a cell opens the uploader instead of the picker
 *   formula   { type, formula, format (a value type, { type: 'chips', options: [{ name, color }] }, or null for
 *             results as they are), after (the column left of it, null when first) }. Chips: each result is split
 *             at its commas into chips, painted in its option's color, gray (the no-color chip) when it isn't one
 *   button    { type, label, labelFormula, action: 'url' | 'app', url, app, param, after }: a button per row. label:
 *             its fixed text ('' for "Open"), or labelFormula (a formula, null for the fixed text) works it out per
 *             row; action url opens the URL formula url's result in a new tab; action app (bases only) opens the
 *             base's app named app for the row, giving it param's result (a formula; '' for the table's name and the
 *             row's first cell). Written with only what its action uses.
 *   link      { type, table, field }: links to rows of another table of the base (its name), whose column field
 *             links back; the base file's links say which columns are links, this only lets the table know alone
 *   lookup    { type, link, field, after }: the linked rows' cells in field, through the link column link
 *   rollup    { type, link, field, fn (ROLLUPS), after, showDecimals (when set; sum, average, min, max) }: fn over
 *             the linked rows' cells in field
 *   number …  a value type (fieldType); Number, Currency and Percent (and a formula's format) with showDecimals when set
 */
export function columnType(x) {
  if (!x || typeof x !== 'object') return null
  switch (x.type) {
    case 'longtext':
    case 'markdown':
    case 'url':
    case 'email':
      return { type: x.type }
    case 'chips': {
      const multi = x.multi === true
      // Kept only when on, so a file saved before it had the setting saves as it was.
      const oneColor = x.oneColor === true ? { oneColor: true } : {}
      if (Array.isArray(x.options)) return { type: 'chips', multi, open: x.open !== false, options: optionList(x.options), ...oneColor }
      if (x.open === false && Array.isArray(x.dictionary)) return { type: 'chips', multi, open: false, dictionary: strings(x.dictionary), ...oneColor }
      return { type: 'chips', multi, open: true, extra: strings(x.extra), ...oneColor }
    }
    case 'serverpath':
      return {
        type: 'serverpath',
        pick: PATH_PICKS.some((p) => p.value === x.pick) ? x.pick : 'all',
        multi: x.multi === true,
        public: x.public === true,
        uploadFolder: typeof x.uploadFolder === 'string' ? x.uploadFolder.trim().replace(/^\/+|\/+$/g, '') : '',
        uploadFirst: x.uploadFirst === true,
      }
    case 'link':
      return typeof x.table === 'string' && typeof x.field === 'string' ? { type: 'link', table: x.table, field: x.field } : null
    case 'lookup':
    case 'rollup': {
      const fn = ROLLUPS.some((r) => r.value === x.fn) ? x.fn : 'count'
      if (typeof x.link !== 'string' || (typeof x.field !== 'string' && !(x.type === 'rollup' && fn === 'count'))) return null
      const after = typeof x.after === 'string' ? x.after : null
      const show = ROLLUP_NUMBERS.includes(fn) && showChoices(null).includes(x.showDecimals) ? { showDecimals: x.showDecimals } : {}
      return x.type === 'lookup'
        ? { type: 'lookup', link: x.link, field: x.field, after }
        : { type: 'rollup', link: x.link, field: typeof x.field === 'string' ? x.field : '', fn, after, ...show }
    }
    case 'button': {
      const str = (v) => (typeof v === 'string' ? v : '')
      const app = x.action === 'app'
      return {
        type: 'button',
        label: str(x.label),
        labelFormula: typeof x.labelFormula === 'string' && x.labelFormula.trim() ? x.labelFormula : null,
        action: app ? 'app' : 'url',
        url: str(x.url),
        app: str(x.app),
        param: str(x.param),
        after: typeof x.after === 'string' ? x.after : null,
      }
    }
    case 'formula':
      return typeof x.formula === 'string'
        ? { type: 'formula', formula: x.formula, format: formulaFormat(x.format), after: typeof x.after === 'string' ? x.after : null }
        : null
    default:
      return fieldType(x)
  }
}

/** A formula's result format, checked: a value type, Chips with its list of values ({ type: 'chips', options }), or null. */
const formulaFormat = (x) => (x?.type === 'chips' ? { type: 'chips', options: optionList(Array.isArray(x.options) ? x.options : []) } : fieldType(x))

/** A new column's entry for a type: its default format, chips open and single-select; null for Text. */
export function defaultEntry(type) {
  if (type === 'chips') return { type, multi: false, open: true, options: [] }
  if (type === 'formula') return { type, formula: '', format: null, after: null }
  if (type === 'button') return columnType({ type, label: 'Open' })
  if (type === 'lookup' || type === 'rollup') return { type, link: '', field: '', fn: 'count', after: null }
  if (type === 'link') return { type, table: '', field: '' }
  return DEFAULTS[type] ? defaultsOf(type) : columnType({ type })
}

const KIND = { number: 'number', currency: 'number', percent: 'number', autonumber: 'number', rating: 'number', date: 'date', datetime: 'date', time: 'time', duration: 'duration', checkbox: 'checkbox' }
/** What a type's values are: 'number' (Number, Currency, Percent, Rating), 'date' (Date, Date & time), 'time', 'duration' or 'checkbox' (1 or 0). */
export const kindOf = (field) => (field ? KIND[field.type] : null)

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const pad = (n, w = 2) => String(n).padStart(w, '0')
// Two readings of one value agree: rounding to the decimals shown is the only error allowed.
const same = (a, b) => a !== null && b !== null && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a))

// --- Numbers -------------------------------------------------------------

/** n with the column's decimals, decimal mark and thousands separator. */
function formatNumber(n, { decimals = null, thousands = '', decimal = '.' }) {
  const text = Math.abs(Number(n.toPrecision(15))).toLocaleString('en-US', {
    useGrouping: false,
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 20,
  })
  const [int, frac] = text.split('.')
  const grouped = thousands ? int.replace(/\B(?=(\d{3})+(?!\d))/g, thousands) : int
  const zero = !/[1-9]/.test(text)
  return `${n < 0 && !zero ? '-' : ''}${grouped}${frac ? decimal + frac : ''}`
}

/** The pattern of a number in the column's format, without sign, in a regex. */
function numberPattern({ decimals = null, thousands = '', decimal = '.' }) {
  const t = escape(thousands)
  const int = thousands ? `(?:0|[1-9]\\d{0,2}(?:${t}\\d{3})*)` : '(?:0|[1-9]\\d*)'
  const d = escape(decimal)
  const frac = decimals === null ? `(?:${d}\\d+)?` : decimals ? `${d}\\d{${decimals}}` : ''
  return int + frac
}

/** Digits in the column's format, as a number. */
const strictDigits = (s, f) => {
  if (!new RegExp(`^${numberPattern(f)}$`).test(s)) return null
  const plain = (f.thousands ? s.split(f.thousands).join('') : s).replace(f.decimal ?? '.', '.')
  return Number(plain)
}

/**
 * Digits with , and . as people write them, as a number; null when it isn't
 * clear which is the decimal mark. With both, the last is. One of them once,
 * followed by three digits (1,234 or 1.234), is a thousands separator or a
 * decimal mark: the column's settings decide, and a dot is a decimal mark when
 * they don't (CSV numbers are written that way).
 */
function looseDigits(s, { thousands = '', decimal = '.' }) {
  s = s.replace(/[\s\u00a0\u202f']/g, (c, i) => (/\d/.test(s[i - 1] ?? '') && /\d/.test(s[i + 1] ?? '') ? '' : c))
  // A leading zero (007, a zip code) is a code, not an amount.
  if (!/^\d[\d.,]*$/.test(s) || /[.,]$/.test(s) || /^0\d/.test(s)) return null
  const groups = (int, sep) => new RegExp(`^\\d{1,3}(?:${escape(sep)}\\d{3})+$`).test(int)
  const dot = s.lastIndexOf('.')
  const comma = s.lastIndexOf(',')
  if (dot < 0 && comma < 0) return Number(s)
  if (dot >= 0 && comma >= 0) {
    const mark = dot > comma ? '.' : ','
    const sep = mark === '.' ? ',' : '.'
    const [int, frac] = [s.slice(0, Math.max(dot, comma)), s.slice(Math.max(dot, comma) + 1)]
    if (frac.includes(sep) || !groups(int, sep)) return null
    return Number(`${int.split(sep).join('')}.${frac}`)
  }
  const sep = dot >= 0 ? '.' : ','
  const parts = s.split(sep)
  if (parts.length > 2) return groups(s, sep) ? Number(parts.join('')) : null
  const [int, frac] = parts
  if (frac.length === 3 && int !== '0') {
    if (sep === thousands) return groups(s, sep) ? Number(int + frac) : null
    if (sep !== decimal && !(sep === '.' && decimal !== ',')) return null
  }
  return Number(`${int}.${frac}`)
}

/** A sign in front, a leading + or a trailing -, or parentheses as accountants write them. */
function signed(s, read) {
  let t = s.trim().replace(/\u2212/g, '-')
  let neg = false
  const bracketed = t.match(/^\((.*)\)$/)
  if (bracketed) [t, neg] = [bracketed[1].trim(), true]
  if (/^[-+]/.test(t)) [t, neg] = [t.slice(1).trim(), neg !== (t[0] === '-')]
  else if (/-$/.test(t)) [t, neg] = [t.slice(0, -1).trim(), !neg]
  const v = read(t)
  return v === null ? null : neg ? -v : v
}

// Currency: the symbol in its place, the sign before all of it: -$1,234.50, -1.234,50 €.
const space = (f) => (f.position.endsWith('space') ? ' ' : '')
const isBefore = (f) => f.position.startsWith('before')

function formatCurrency(n, f) {
  const text = formatNumber(n, f)
  const digits = text.replace(/^-/, '')
  const sign = text.startsWith('-') ? '-' : ''
  return isBefore(f) ? `${sign}${f.symbol}${space(f)}${digits}` : `${sign}${digits}${space(f)}${f.symbol}`
}

function strictCurrency(s, f) {
  const sym = escape(f.symbol)
  const sp = space(f)
  const m = s.match(new RegExp(isBefore(f) ? `^(-?)${sym}${sp}(.+)$` : `^(-?)(.+)${sp}${sym}$`))
  // Spaces only as the thousands separator (1 234,50 ₼), never around the sign or symbol.
  if (!m || m[2].startsWith('-') || /\s/.test(f.thousands === ' ' ? m[2].replaceAll(' ', '') : m[2]) || /^\s|\s$/.test(m[2])) return null
  const v = strictDigits(m[2], f)
  return v === null ? null : m[1] ? -v : v
}

/** An amount with the column's symbol on either side, or none; another currency's is no amount. */
function looseCurrency(s, f) {
  return signed(s, (t) => {
    const sym = f.symbol
    let rest = t
    if (rest.startsWith(sym)) rest = rest.slice(sym.length).trim()
    else if (rest.endsWith(sym)) rest = rest.slice(0, -sym.length).trim()
    if (/^[-+]/.test(rest)) return signed(rest, (r) => looseDigits(r, f))
    return looseDigits(rest, f)
  })
}

// Percent: always a dot and no thousands separator. The value is the digits, 12.5% is 12.5;
// a number typed without % is the percentage, 12.5 → 12.5%.
const PERCENT = { thousands: '', decimal: '.' }
const formatPercent = (n, f) => `${formatNumber(n, { ...PERCENT, decimals: f.decimals })}%`
function strictPercent(s, f) {
  const m = s.match(/^(-?)(.+)%$/)
  const v = m ? strictDigits(m[2], { ...PERCENT, decimals: f.decimals }) : null
  return v === null ? null : m[1] ? -v : v
}
const loosePercent = (s) => signed(s.trim().replace(/\s*%$/, ''), (t) => looseDigits(t, PERCENT))

// Auto-number: plain digits with a minus in front, no leading zeros, within what a number holds exactly.
// Other numbers are read as a Number's are (for filters and sorting), but only whole ones can be written.
const PLAIN = { decimals: null, thousands: '', decimal: '.' }
function strictWhole(s) {
  if (!/^-?(0|[1-9]\d*)$/.test(s) || s === '-0') return null
  const n = Number(s)
  return Number.isSafeInteger(n) ? n : null
}

// --- Dates ---------------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** A month's number from its English name or the start of it (Mar, Sept.); 0 if none. */
const monthOf = (name) => {
  const n = name.toLowerCase().replace(/\.$/, '')
  return n.length < 3 ? 0 : MONTHS.findIndex((m) => m.toLowerCase().startsWith(n)) + 1
}

/** A day as a value; null when there is no such day. */
function day(y, m, d) {
  if (!(y >= 1 && y <= 9999 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null
  const t = Date.UTC(y, m - 1, d)
  const date = new Date(t)
  // Date.UTC reads years 0–99 as 1900–1999.
  if (y < 100) date.setUTCFullYear(y)
  return date.getUTCDate() === d && date.getUTCMonth() === m - 1 ? date.getTime() : null
}

const TOKEN = /YYYY|MMMM|MMM|MM|M|DD|D/g

function formatDate(t, pattern) {
  const d = new Date(t)
  const parts = { YYYY: pad(d.getUTCFullYear(), 4), MMMM: MONTHS[d.getUTCMonth()], MMM: MONTHS[d.getUTCMonth()].slice(0, 3), MM: pad(d.getUTCMonth() + 1), M: d.getUTCMonth() + 1, DD: pad(d.getUTCDate()), D: d.getUTCDate() }
  return pattern.replace(TOKEN, (k) => parts[k])
}

function strictDate(s, pattern) {
  const keys = []
  const source = pattern.split(TOKEN).map(escape)
  const re = source[0] + [...pattern.matchAll(TOKEN)].map((m, i) => {
    keys.push(m[0])
    const group = { YYYY: '(\\d{4})', MMMM: '([A-Z][a-z]{2,8})', MMM: '([A-Z][a-z]{2})', MM: '(\\d{2})', M: '([1-9]|1[0-2])', DD: '(\\d{2})', D: '([1-9]|[12]\\d|3[01])' }[m[0]]
    return group + source[i + 1]
  }).join('')
  const m = s.match(new RegExp(`^${re}$`))
  if (!m) return null
  const v = {}
  const month = { MMM: (x) => MONTHS.findIndex((n) => n.startsWith(x)) + 1, MMMM: (x) => MONTHS.indexOf(x) + 1 }
  keys.forEach((k, i) => (v[k] = month[k] ? month[k](m[i + 1]) : Number(m[i + 1])))
  return day(v.YYYY, v.MMMM ?? v.MMM ?? v.MM ?? v.M, v.DD ?? v.D)
}

const dayFirst = (pattern) => /^D/.test(pattern)
const separatorOf = (pattern) => pattern.match(/[./\- ]/)?.[0]

/**
 * A date written some other way, when it can only mean one day: year first
 * (2024-03-05, 2024/3/5), a day over 12 (25/03/2024, 03/25/2024), a month's
 * name (5 March 2024, 5 mar 2024, Mar 5, 2024), dots (05.03.2024, always day
 * first), the same day and month (11/11/2024), or a day and month in the order
 * the column's own pattern has with the same separator. 03/05/2024 in a
 * YYYY-MM-DD column could be either: null.
 */
function looseDate(s, pattern) {
  const t = s.trim()
  const own = strictDate(t, pattern)
  if (own !== null) return own
  let m = t.match(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/)
  if (m) return day(+m[1], +m[3], +m[4])
  m = t.match(/^(\d{1,2})([-/. ])(\d{1,2})\2(\d{4})$/)
  if (m) {
    const [a, b, y, sep] = [+m[1], +m[3], +m[4], m[2]]
    if (a > 12 && b <= 12) return day(y, b, a)
    if (b > 12 && a <= 12) return day(y, a, b)
    if (a === b) return day(y, a, b)
    if (sep === '.') return day(y, b, a)
    if (sep === separatorOf(pattern) && !pattern.startsWith('Y') && !pattern.includes('MMM'))
      return dayFirst(pattern) ? day(y, b, a) : day(y, a, b)
    return null
  }
  m = t.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]+\.?)[\s,-]+(\d{4})$/)
  if (m) return monthOf(m[2]) ? day(+m[3], monthOf(m[2]), +m[1]) : null
  m = t.match(/^([A-Za-z]+\.?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/)
  if (m) return monthOf(m[1]) ? day(+m[3], monthOf(m[1]), +m[2]) : null
  return null
}

// --- Times and durations -------------------------------------------------

function formatTime(sec, { clock, seconds }) {
  const h = Math.floor(sec / 3600)
  const rest = `${pad(Math.floor(sec / 60) % 60)}${seconds ? `:${pad(sec % 60)}` : ''}`
  if (clock === '24') return `${pad(h)}:${rest}`
  return `${h % 12 || 12}:${rest} ${h < 12 ? 'AM' : 'PM'}`
}

function strictTime(s, { clock, seconds }) {
  const sec = seconds ? ':([0-5]\\d)' : ''
  if (clock === '24') {
    const m = s.match(new RegExp(`^([01]\\d|2[0-3]):([0-5]\\d)${sec}$`))
    return m ? m[1] * 3600 + m[2] * 60 + (seconds ? +m[3] : 0) : null
  }
  const m = s.match(new RegExp(`^([1-9]|1[0-2]):([0-5]\\d)${sec} (AM|PM)$`))
  if (!m) return null
  return ((m[1] % 12) + (m.at(-1) === 'PM' ? 12 : 0)) * 3600 + m[2] * 60 + (seconds ? +m[3] : 0)
}

/** 14:30, 9:05:10, 2:30 pm, 2pm, 14:30:00.000; an hour alone (14) could be anything: null. */
function looseTime(s) {
  const m = s.trim().match(/^(\d{1,2})(?::(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?\s*(?:([ap])\.?\s*m\.?)?$/i)
  if (!m || (m[2] === undefined && !m[5])) return null
  let h = +m[1]
  const [min, sec] = [+(m[2] ?? 0), +(m[3] ?? 0)]
  if (min > 59 || sec > 59 || (m[4] && /[1-9]/.test(m[4]))) return null
  if (m[5]) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (m[5].toLowerCase() === 'p' ? 12 : 0)
  } else if (h > 23) return null
  return h * 3600 + min * 60 + sec
}

function formatDateTime(t, f) {
  const sec = Math.floor(t / 1000) - Math.floor(t / 86400000) * 86400
  return `${formatDate(t - sec * 1000, f.pattern)} ${formatTime(sec, f)}`
}

function strictDateTime(s, f) {
  // The date is as many words as its pattern (D MMM YYYY is three), the time the rest.
  const n = f.pattern.split(' ').length
  const words = s.split(' ')
  const d = strictDate(words.slice(0, n).join(' '), f.pattern)
  const t = strictTime(words.slice(n).join(' '), f)
  return d === null || t === null ? null : d + t * 1000
}

// A time zone right after a 24-hour time, as ISO 8601 writes it: Z (or z), +02:00, +0200, +02.
const ZONE = '(z|[+-]\\d{2}(?::?\\d{2})?)'
const DATE_TIME = new RegExp(`^(.*?)(?:T|\\s+)(?:(\\d{1,2}:\\d{2}(?::\\d{2})?)(\\.\\d+)?${ZONE}?|(\\d{1,2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?\\s*[ap]\\.?\\s*m\\.?))$`, 'i')
const MINUTE = 60000
const DAY = 86400000
const floorTo = (v, unit) => v - (((v % unit) + unit) % unit)

/**
 * A date with a time after it (a space or ISO's T), or a date alone, at
 * midnight. A timestamp, a 24-hour time with fractional seconds or a time zone
 * (2026-11-02T00:16:20.534Z), is a moment a program wrote: it is read as its
 * wall-clock time in UTC, an offset taken off (02:16:20+02:00 is 00:16:20), the
 * same for every viewer, and cut to what the column holds: the second, the
 * minute without seconds, the UTC day in a Date column (f.type 'date'). Zone
 * names (UTC, CET), a space before the zone and a zone after a 12-hour time or
 * a date alone aren't read: null.
 */
function looseDateTime(s, f) {
  const t = s.trim()
  const own = strictDateTime(t, f)
  if (own !== null) return own
  const m = t.match(DATE_TIME)
  if (!m) return looseDate(t, f.pattern)
  const [, date, time, fraction, zone, time12] = m
  const d = looseDate(date, f.pattern)
  const sec = looseTime(time ?? time12)
  if (d === null || sec === null) return null
  if (!fraction && !zone) return d + sec * 1000
  // Z is +00:00.
  const [, sign = '+', hh = 0, mm = 0] = zone?.match(/^([+-])(\d{2}):?(\d{2})?$/) ?? []
  if (hh > 23 || mm > 59) return null
  const v = d + sec * 1000 - (sign === '-' ? -1 : 1) * (hh * 3600 + mm * 60) * 1000
  return f.type === 'date' ? floorTo(v, DAY) : f.seconds ? v : floorTo(v, MINUTE)
}

// Rounded to the last unit shown (an average's 90.5 seconds is 0:02 without seconds).
function formatDuration(sec, { seconds }) {
  const unit = seconds ? 1 : 60
  const a = Math.round(Math.abs(sec) / unit) * unit
  const neg = sec < 0 && a > 0
  const h = Math.floor(a / 3600)
  return `${neg ? '-' : ''}${h}:${pad(Math.floor(a / 60) % 60)}${seconds ? `:${pad(a % 60)}` : ''}`
}

function strictDuration(s, { seconds }) {
  const m = s.match(new RegExp(`^(-?)(0|[1-9]\\d*):([0-5]\\d)${seconds ? ':([0-5]\\d)' : ''}$`))
  if (!m) return null
  const v = m[2] * 3600 + m[3] * 60 + (seconds ? +m[4] : 0)
  return m[1] && v ? -v : v
}

/** 1:30, 01:30:15, 1h 30m, 90 min, 1.5h; a bare number could be hours, minutes or seconds: null. */
function looseDuration(s) {
  return signed(s, (t) => {
    let m = t.match(/^(\d+):(\d{2})(?::(\d{2}))?$/)
    if (m) return +m[2] > 59 || +(m[3] ?? 0) > 59 ? null : m[1] * 3600 + m[2] * 60 + +(m[3] ?? 0)
    m = t.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:utes?|s)?)?)?\s*(?:(\d+)\s*s(?:ec(?:onds?|s)?)?)?$/i)
    if (!m || (m[1] ?? m[2] ?? m[3]) === undefined) return null
    const v = +(m[1] ?? 0) * 3600 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0)
    return Number.isInteger(v) ? v : null
  })
}

// --- Checkboxes and ratings ----------------------------------------------

// Checked and unchecked as people and programs write them, in any case: a Checkbox column reads these in every style.
const CHECKED = new Set(['true', 't', 'yes', 'y', '1', 'x', '✓', '✔', '✔️', '☑', '☑️', '✅', 'checked', 'on', '[x]'])
const UNCHECKED = new Set(['false', 'f', 'no', 'n', '0', 'unchecked', 'off', '☐', '✗', '✘', '❌', '[ ]', '[]'])

/** 1 for a way of writing checked, 0 for unchecked, null for anything else (blank too). */
export function looseCheck(s) {
  const t = String(s ?? '').trim().toLowerCase()
  return CHECKED.has(t) ? 1 : UNCHECKED.has(t) ? 0 : null
}

// The style's own pair; a blank cell is unchecked only to tell writeExactly that a blank off is exact.
function strictCheck(s, f) {
  const { on, off } = checkStyle(f)
  return s === on ? 1 : s === off ? 0 : null
}

/**
 * Whether a Checkbox cell is checked: true, false (a blank cell too), or null for text that says neither. Other
 * columns read the same spellings (a filter rule left on a column that stopped being a Checkbox).
 */
export function isChecked(text, field = null) {
  const s = String(text ?? '')
  if (!s.trim()) return false
  const v = field?.type === 'checkbox' ? read(s, field) : looseCheck(s)
  return v === null ? null : v === 1
}

/** The style most of a column's cells are written in exactly (blank ones aside), to keep it when it becomes a Checkbox. */
export function checkStyleOf(texts) {
  const counts = new Map()
  for (const t of texts) {
    if (!String(t ?? '').trim()) continue
    for (const s of CHECK_STYLES) if (t === s.on || (s.off && t === s.off)) counts.set(s.value, (counts.get(s.value) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? DEFAULTS.checkbox.style
}

// A rating as stars: ★ (or ⭐, *) filled and ☆ empty, as text copied from a rating widget writes them.
const STARS = /^[★⭐☆✩*\s]+$/u

/** A rating written some other way: 4.0, 4/5 (out of the column's max), ★★★★☆, "4 stars"; 0 for none. */
function looseRating(s, f) {
  const t = s.trim()
  let n = null
  let m = t.match(/^(\d+)(?:\.0+)?(?:\s*stars?)?$/i)
  if (m) n = +m[1]
  else if ((m = t.match(/^(\d+)\s*\/\s*(\d+)$/))) n = +m[2] === f.max ? +m[1] : null
  else if (STARS.test(t)) n = [...t].filter((c) => c === '★' || c === '⭐' || c === '*').length
  return n !== null && n <= f.max ? n : null
}

/** The largest rating the cells of a column hold, at least the default (5), at most RATING_MAX: a Rating's max for them. */
export function ratingMaxOf(texts) {
  let max = DEFAULTS.rating.max
  for (const t of texts) {
    const n = looseRating(String(t ?? ''), { max: RATING_MAX })
    if (n !== null && n > max) max = n
  }
  return max
}

// --- By type -------------------------------------------------------------

const FORMATS = {
  number: { format: formatNumber, strict: strictDigitsSigned, loose: (s, f) => signed(s, (t) => looseDigits(t, f)) },
  currency: { format: formatCurrency, strict: strictCurrency, loose: looseCurrency },
  percent: { format: formatPercent, strict: strictPercent, loose: loosePercent },
  autonumber: { format: (n) => formatNumber(n, PLAIN), strict: strictWhole, loose: (s) => signed(s, (t) => looseDigits(t, PLAIN)) },
  // A date with a time is read too: at midnight (2024-03-05T00:00:00) it is that day, else writing it would drop the
  // time; a timestamp (a zone or fractional seconds, see looseDateTime) is its UTC day.
  date: { format: (v, f) => formatDate(v, f.pattern), strict: (s, f) => strictDate(s, f.pattern), loose: (s, f) => looseDateTime(s, { ...f, clock: '24', seconds: true }) },
  datetime: { format: formatDateTime, strict: strictDateTime, loose: looseDateTime },
  time: { format: formatTime, strict: strictTime, loose: looseTime },
  duration: { format: formatDuration, strict: strictDuration, loose: looseDuration },
  checkbox: { format: (v, f) => (v ? checkStyle(f).on : checkStyle(f).off), strict: strictCheck, loose: looseCheck },
  // An average of ratings has decimals: written as digits too.
  rating: {
    format: (n) => formatNumber(n, PLAIN),
    strict: (s, f) => (/^(?:[1-9]|10)$/.test(s) && +s <= f.max ? +s : null),
    loose: looseRating,
  },
}

function strictDigitsSigned(s, f) {
  const neg = s.startsWith('-')
  const v = strictDigits(neg ? s.slice(1) : s, f)
  return v === null ? null : neg ? -v : v
}

/** The value of text written in the column's format exactly; null otherwise. */
const strict = (text, field) => FORMATS[field.type].strict(text, field)

/** The value text stands for in a column: in its format, or another whose meaning is clear (see the loose readers); null if neither. */
export function read(text, field) {
  const s = String(text ?? '')
  if (!field || !s.trim()) return null
  return strict(s, field) ?? FORMATS[field.type].loose(s, field)
}

/** A value as text in the column's format. */
export const formatValue = (value, field) => FORMATS[field.type].format(value, field)

/**
 * A formula's result as a value of the format, when it is of the format's
 * family: a number for Number, Currency and Percent (12.5 shows as 12.5%), a
 * Date for Date, Date & time and Time (its time of day); else null.
 */
export function resultValue(v, field) {
  const kind = kindOf(field)
  if (typeof v === 'number' && kind === 'number') return v
  if (!(v instanceof Date) || Number.isNaN(v.getTime())) return null
  if (kind === 'date') return Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes(), v.getSeconds())
  if (kind === 'time') return v.getHours() * 3600 + v.getMinutes() * 60 + v.getSeconds()
  return null
}

/** How the column's format is written, for messages and hints: DD.MM.YYYY, HH:mm, h:mm, or an example amount. */
export function patternOf(field) {
  const time = (f) => (f.clock === '24' ? 'HH:mm' : 'h:mm') + (f.seconds ? ':ss' : '') + (f.clock === '12' ? ' AM' : '')
  switch (field.type) {
    case 'date': return field.pattern
    case 'datetime': return `${field.pattern} ${time(field)}`
    case 'time': return time(field)
    case 'duration': return field.seconds ? 'h:mm:ss' : 'h:mm'
    case 'autonumber': return 'a whole number'
    case 'rating': return `${field.max} stars`
    case 'checkbox': return `${checkStyle(field).on} or ${checkStyle(field).off || 'blank'}`
    default: return `like ${example(field)}`
  }
}

// 5 March 2024, 14:30:15; 1 h 30 min 15 s. The day is over 12, so day and month can't be mixed up.
const SAMPLES = { number: 1234.5, currency: 1234.5, percent: 12.5, autonumber: 42, date: Date.UTC(2024, 2, 25), datetime: Date.UTC(2024, 2, 25, 14, 30, 15), time: 52215, duration: 5415, checkbox: 1, rating: 4 }

/** A value in the column's format, to show what it looks like. */
export const example = (field) => formatValue(SAMPLES[field.type], field)

/** What a cell in the column should look like: "Expected date DD.MM.YYYY". */
export function expected(field) {
  if (field.type === 'autonumber') return 'Expected a whole number'
  if (field.type === 'rating') return `Expected a rating from 1 to ${field.max}`
  if (field.type === 'checkbox') return `Expected ${patternOf(field)}`
  return `Expected ${typeLabel(field.type).toLowerCase()} ${patternOf(field)}`
}

/** '' when text is empty or in the column's format, else what was expected. */
export function problem(text, field) {
  const s = String(text ?? '')
  if (!field || !s || strict(s, field) !== null) return ''
  return expected(field)
}

/** Why v can't be written in the column's format without losing part of it. */
function lossMessage(v, field) {
  switch (kindOf(field)) {
    case 'date':
      return field.type === 'date' ? 'This column holds dates without a time' : 'This column has no seconds'
    case 'time':
    case 'duration':
      return 'This column has no seconds'
    default:
      return `${field.decimals ? `Use at most ${field.decimals} decimal${field.decimals > 1 ? 's' : ''}` : 'Use a whole number'} (it would be ${formatValue(v, field)})`
  }
}

/** v in the column's format, or null when that would round or drop part of it. A rating of 0 is none: blank. */
function writeExactly(v, field) {
  if (field.type === 'rating' && v === 0) return ''
  const out = formatValue(v, field)
  return same(strict(out, field), v) ? out : null
}

/**
 * What to save when text is typed into a cell: { text } in the column's format
 * (text as it is when it already is), or { error } saying why it can't be.
 */
export function normalize(text, field) {
  const s = String(text ?? '')
  if (!field || !s.trim()) return { text: field ? '' : s }
  if (strict(s, field) !== null) return { text: s }
  const v = read(s, field)
  if (v === null) return { error: expected(field) }
  const out = writeExactly(v, field)
  return out === null ? { error: lossMessage(v, field) } : { text: out }
}

/**
 * A cell's text after its column becomes type to (from is the type it had, or
 * null for Text), or null to leave it as it is: it can't be read, or only by
 * losing part of it. Text in the old format is read in that format first, so
 * 05/03/2024 in a DD/MM/YYYY column stays 5 March when it becomes MM/DD/YYYY,
 * and within a family the value carries over: 12.5% becomes 12.5 as a Number
 * and $12.50 as Currency, and a bare 7 becomes 7% as a Percent. Text already in
 * the new format is left as it is.
 */
export function convert(text, to, from = null) {
  const s = String(text ?? '')
  if (!s.trim()) return null
  const old = from && kindOf(from) === kindOf(to) ? strict(s, from) : null
  const now = strict(s, to)
  if (now !== null && (old === null || same(old, now))) return s
  const v = old ?? read(s, to)
  return v === null ? null : writeExactly(v, to)
}

/** Two cells' text in sort order for a column: by value, with text that can't be read after, in natural order. dir as Tabulator sorts: unreadable cells stay last either way. */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
export function compare(a, b, field, dir = 'asc') {
  // A blank checkbox is unchecked, not empty.
  const value = (t) => (field.type === 'checkbox' && !String(t ?? '').trim() ? 0 : read(t, field))
  const x = value(a)
  const y = value(b)
  if (x !== null && y !== null) return x - y
  if (x === null && y === null) {
    // Blanks after text that can't be read.
    if (!a !== !b) return (!a ? 1 : -1) * (dir === 'desc' ? -1 : 1)
    return collator.compare(String(a ?? ''), String(b ?? ''))
  }
  return (x === null ? 1 : -1) * (dir === 'desc' ? -1 : 1)
}

// --- Suggestions ---------------------------------------------------------

// Currencies the Symbol box offers, found by symbol, name or ISO code. Picking one also sets how amounts in it
// are usually written, [position, thousands, decimal], where that is clear: $1,234.50, 1.234,50 €, 1 234,50 zł.
const US = ['before', ',', '.']
const EU = ['after-space', '.', ',']
const SPACED = ['after-space', ' ', ',']
export const CURRENCIES = [
  { symbol: '$', name: 'Dollar', codes: ['USD'], style: US },
  { symbol: '€', name: 'Euro', codes: ['EUR'], style: EU },
  { symbol: '£', name: 'Pound sterling', codes: ['GBP'], style: US },
  { symbol: '¥', name: 'Japanese yen', codes: ['JPY'], style: US },
  { symbol: 'CN¥', name: 'Chinese yuan', codes: ['CNY', 'RMB'], style: US },
  { symbol: '₹', name: 'Indian rupee', codes: ['INR'], style: US },
  { symbol: '₼', name: 'Azerbaijani manat', codes: ['AZN'], style: SPACED },
  { symbol: '₺', name: 'Turkish lira', codes: ['TRY'], style: ['before', '.', ','] },
  { symbol: '₽', name: 'Russian ruble', codes: ['RUB'], style: SPACED },
  { symbol: 'CHF', name: 'Swiss franc', codes: ['CHF'], style: ['before-space', "'", '.'] },
  { symbol: 'kr', name: 'Krona / krone', codes: ['SEK', 'NOK', 'DKK', 'ISK'], style: SPACED },
  { symbol: 'US$', name: 'US dollar', codes: ['USD'], style: US },
  { symbol: 'C$', name: 'Canadian dollar', codes: ['CAD'], style: US },
  { symbol: 'A$', name: 'Australian dollar', codes: ['AUD'], style: US },
  { symbol: 'NZ$', name: 'New Zealand dollar', codes: ['NZD'], style: US },
  { symbol: 'HK$', name: 'Hong Kong dollar', codes: ['HKD'], style: US },
  { symbol: 'S$', name: 'Singapore dollar', codes: ['SGD'], style: US },
  { symbol: 'MX$', name: 'Mexican peso', codes: ['MXN'], style: US },
  { symbol: 'R$', name: 'Brazilian real', codes: ['BRL'], style: ['before-space', '.', ','] },
  { symbol: '₩', name: 'South Korean won', codes: ['KRW'], style: US },
  { symbol: '₪', name: 'Israeli shekel', codes: ['ILS'], style: ['after-space', ',', '.'] },
  { symbol: '₫', name: 'Vietnamese dong', codes: ['VND'], style: EU },
  { symbol: '₱', name: 'Philippine peso', codes: ['PHP'], style: US },
  { symbol: '₦', name: 'Nigerian naira', codes: ['NGN'], style: US },
  { symbol: '₴', name: 'Ukrainian hryvnia', codes: ['UAH'], style: SPACED },
  { symbol: '₸', name: 'Kazakhstani tenge', codes: ['KZT'], style: SPACED },
  { symbol: '₾', name: 'Georgian lari', codes: ['GEL'], style: SPACED },
  { symbol: '฿', name: 'Thai baht', codes: ['THB'], style: US },
  { symbol: 'zł', name: 'Polish złoty', codes: ['PLN'], style: SPACED },
  { symbol: 'Kč', name: 'Czech koruna', codes: ['CZK'], style: SPACED },
  { symbol: 'Ft', name: 'Hungarian forint', codes: ['HUF'], style: SPACED },
  { symbol: 'lei', name: 'Romanian leu', codes: ['RON'], style: EU },
  { symbol: 'R', name: 'South African rand', codes: ['ZAR'], style: US },
  { symbol: 'Rp', name: 'Indonesian rupiah', codes: ['IDR'], style: ['before-space', '.', ','] },
  { symbol: 'RM', name: 'Malaysian ringgit', codes: ['MYR'], style: US },
  { symbol: 'AED', name: 'UAE dirham', codes: ['AED'], style: ['before-space', ',', '.'] },
  { symbol: 'SAR', name: 'Saudi riyal', codes: ['SAR'], style: ['before-space', ',', '.'] },
  // ISO codes as symbols (USD 1,234.50): written either way, so picking one keeps the position and separators.
  ...[
    ['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'Pound sterling'], ['JPY', 'Japanese yen'], ['CNY', 'Chinese yuan'],
    ['AZN', 'Azerbaijani manat'], ['TRY', 'Turkish lira'], ['INR', 'Indian rupee'], ['RUB', 'Russian ruble'],
    ['SEK', 'Swedish krona'], ['NOK', 'Norwegian krone'], ['DKK', 'Danish krone'], ['PLN', 'Polish złoty'],
    ['CAD', 'Canadian dollar'], ['AUD', 'Australian dollar'], ['BRL', 'Brazilian real'], ['KZT', 'Kazakhstani tenge'],
    ['UAH', 'Ukrainian hryvnia'], ['GEL', 'Georgian lari'],
  ].map(([code, name]) => ({ symbol: code, name, codes: [code], style: null })),
]
// The symbols a suggestion looks for.
export const SYMBOLS = [...new Set(CURRENCIES.map((c) => c.symbol))]

/** The settings picking a currency's symbol gives a Currency format: the symbol, and how amounts in it are usually written. */
export function currencySettings(symbol) {
  const style = CURRENCIES.find((c) => c.symbol === symbol)?.style
  return style ? { symbol, position: style[0], thousands: style[1], decimal: style[2] } : { symbol }
}
// Thousands separator and decimal mark pairs, most likely first.
const SEPARATORS = [[',', '.'], ['', '.'], ['.', ','], [' ', ','], ['', ','], [' ', '.'], ["'", '.']]

/** The formats text is written in exactly, as types, most likely first. Cheap prechecks keep it quick on big columns. */
function formatsOf(s) {
  const out = []
  const t = s.trim()
  if (!t || t !== s || t.length > 40) return out
  const fits = (field) => strict(t, field) !== null && out.push(field)
  const separated = (base) => SEPARATORS.forEach(([thousands, decimal]) => fits(fieldType({ ...base, thousands, decimal })))
  if (/^-?[\d.,' ]+%$/.test(t)) fits(defaultsOf('percent'))
  else if (/^-?\d[\d.,' ]*$/.test(t)) separated({ type: 'number', decimals: null })
  for (const symbol of SYMBOLS) {
    if (!t.includes(symbol)) continue
    const bare = t.replace(/^-/, '')
    const position = bare.startsWith(symbol)
      ? bare[symbol.length] === ' ' ? 'before-space' : 'before'
      : bare.endsWith(symbol)
        ? bare.at(-symbol.length - 1) === ' ' ? 'after-space' : 'after'
        : null
    if (position) separated({ type: 'currency', symbol, position, decimals: null })
  }
  if (/\d{4}/.test(t) && !t.includes(':')) for (const pattern of DATE_PATTERNS) fits({ type: 'date', pattern })
  if (/\s\d{1,2}:\d{2}/.test(t)) {
    for (const pattern of DATE_PATTERNS)
      for (const clock of ['24', '12']) for (const seconds of [false, true]) fits({ type: 'datetime', pattern, clock, seconds })
  }
  // An ISO 8601 timestamp no format writes as it is (a T, fractional seconds, a time zone) suggests the one it becomes.
  const iso = t.match(new RegExp(`^\\d{4}-\\d{2}-\\d{2}[T ]\\d{2}:\\d{2}(:\\d{2}(?:\\.\\d+)?)?${ZONE}?$`, 'i'))
  if (iso)
    for (const seconds of iso[1] ? [true] : [false, true]) {
      const field = { type: 'datetime', pattern: 'YYYY-MM-DD', clock: '24', seconds }
      if (strict(t, field) === null && looseDateTime(t, field) !== null) out.push(field)
    }
  if (/^\d{1,2}:\d{2}(:\d{2})?( [AP]M)?$/.test(t))
    for (const clock of ['24', '12']) for (const seconds of [false, true]) fits({ type: 'time', clock, seconds })
  if (/^-?\d+:\d{2}(:\d{2})?$/.test(t)) for (const seconds of [false, true]) fits({ type: 'duration', seconds })
  // Yes and no in a checkbox style's spelling; not 1 and 0, which are numbers first.
  if (t.length <= 7)
    for (const s of CHECK_STYLES) if (s.value !== '1' && (t === s.on || (s.off && t === s.off))) out.push(fieldType({ type: 'checkbox', style: s.value }))
  return out
}

const decimalsIn = (text, field) => {
  const digits = text.replace(/[^\d.,]/g, '')
  const i = digits.lastIndexOf(field.decimal)
  return i < 0 ? 0 : digits.length - i - 1
}

/**
 * The type a column's filled cells look like they are written in, when about
 * 90% or more of them are in one type and format: { field, matched, ambiguous } with how
 * many of texts read in it, and whether another format fits as many but reads some differently. Null when none does or there are too few to tell.
 * texts is a sample: this is meant to be cheap.
 */
export function suggest(texts, { share = 0.9, least = 3 } = {}) {
  if (texts.length < least) return null
  const counts = new Map()
  for (const text of texts) {
    formatsOf(String(text)).forEach((field, rank) => {
      const key = JSON.stringify(field)
      const c = counts.get(key) ?? { field, n: 0, rank }
      c.n++
      c.rank = Math.min(c.rank, rank)
      counts.set(key, c)
    })
  }
  const [best, ...rest] = [...counts.values()].sort((a, b) => b.n - a.n || a.rank - b.rank)
  // 1e-9: 10 × 0.9 is 9.000000000000002.
  if (!best || best.n < texts.length * share - 1e-9) return null
  // Another format fits as many cells but reads some differently: 03/04/2026 as DD/MM or MM/DD, 1,234 as 1234 or 1.234.
  const ambiguous = rest.some(
    (c) =>
      c.n === best.n &&
      texts.some((t) => {
        const a = strict(t, best.field)
        const b = strict(t, c.field)
        return a !== null && b !== null && !same(a, b)
      })
  )
  let field = best.field
  // Amounts that all show the same decimals keep to them: $1,234.50 suggests 2.
  if ('decimals' in field && field.type !== 'percent') {
    const places = new Set(texts.filter((t) => strict(t, field) !== null).map((t) => decimalsIn(t, field)))
    const [d] = places
    if (places.size === 1 && d > 0 && DECIMALS.includes(d)) field = fieldType({ ...field, decimals: d })
  }
  return { field, matched: best.n, ambiguous }
}

/**
 * The open file's or a CSVY file's value types applied to its columns: types[i] is the type (fieldType) of
 * columns[i], or of a formula column's format; null for Text and the other text types. entries are [name, entry]
 * pairs (columnType), as a stored view and CSVY front matter keep them.
 */
export function columnTypes(columns, entries = []) {
  // A formula column's values are its results in its format.
  const valueType = (e) => (e?.type === 'formula' ? fieldType(e.format) : fieldType(e))
  const byName = new Map(entries.filter(Array.isArray).map(([name, type]) => [name, valueType(type)]))
  return columns.map((c) => byName.get(c) ?? null)
}

/** A type in a few words, for lists: "Currency · like $1,234.50", "Date · DD.MM.YYYY", "Chips · multi-select". */
export function describe(field) {
  if (!field) return 'Text'
  if (field.type === 'autonumber') return 'Auto-number · whole numbers'
  if (DEFAULTS[field.type]) return `${typeLabel(field.type)} · ${patternOf(field)}`
  if (field.type === 'serverpath')
    return `Server path · ${[PATH_PICKS.find((p) => p.value === field.pick).label.toLowerCase(), field.multi && 'multiple', field.public && 'public URLs', field.uploadFirst && 'uploader first'].filter(Boolean).join(', ')}`
  if (field.type === 'chips') return `Chips · ${field.multi ? 'multi-select' : 'single select'}${field.open === false ? ', fixed list' : ''}`
  if (field.type === 'link') return `Link · rows of ${field.table}`
  if (field.type === 'button') return `Button · ${field.action === 'app' ? `opens ${field.app || 'an app'}` : 'opens a URL'}`
  if (field.type === 'lookup') return `Lookup · ${field.field} through ${field.link}`
  if (field.type === 'rollup') return `Rollup · ${ROLLUPS.find((r) => r.value === field.fn).label}${field.fn === 'count' ? '' : ` of ${field.field}`} through ${field.link}`
  return typeLabel(field.type)
}
