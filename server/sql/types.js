// Ported from csvmax src/types.js: typed columns (Number, Currency, Percent, Date, Date & time, Time,
// Duration), as far as queries and formulas need them: reading a cell's text into a value, writing a formula
// result in a column's format, and detecting a plain CSV column's type.
//
// A column's type is { type, ...settings }; fieldType() checks one and fills in what is missing. Values are
// numbers: Number, Currency and Percent their digits ("$1,234.50" is 1234.5, "12.5%" is 12.5); Date and
// Date & time milliseconds since 1970 of the wall-clock time read as UTC; Time seconds since midnight;
// Duration seconds; Rating its number of stars; Checkbox 1 or 0 (written in its style, yes and no read in any).

const DATE_PATTERNS = [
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
const THOUSANDS = [',', '.', ' ', "'", '']
const DECIMAL_MARKS = ['.', ',']
const POSITIONS = ['before', 'before-space', 'after', 'after-space']
// null is as many decimals as the value has.
const DECIMALS = [null, 0, 1, 2, 3, 4, 5, 6]
// How a Checkbox column writes checked and unchecked (csvmax types.js CHECK_STYLES).
const CHECK_STYLES = { true: ['true', 'false'], TRUE: ['TRUE', 'FALSE'], yes: ['yes', 'no'], Yes: ['Yes', 'No'], 1: ['1', '0'], x: ['x', ''], '✓': ['✓', ''], checked: ['checked', ''] }
const RATING_MAX = 10

const DEFAULTS = {
  number: { decimals: null, thousands: ',', decimal: '.' },
  currency: { symbol: '$', position: 'before', decimals: 2, thousands: ',', decimal: '.' },
  percent: { decimals: null },
  date: { pattern: 'YYYY-MM-DD' },
  datetime: { pattern: 'YYYY-MM-DD', clock: '24', seconds: false },
  time: { clock: '24', seconds: false },
  duration: { seconds: false },
  checkbox: { style: 'true' },
  rating: { max: 5 },
}

const VALID = {
  decimals: (v) => DECIMALS.includes(v),
  thousands: (v) => THOUSANDS.includes(v),
  decimal: (v) => DECIMAL_MARKS.includes(v),
  // No digits, signs or separators: they would make amounts unreadable.
  symbol: (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 8 && !/[\d\s.,'+\-()%:]/.test(v),
  position: (v) => POSITIONS.includes(v),
  pattern: (v) => DATE_PATTERNS.includes(v),
  clock: (v) => v === '12' || v === '24',
  seconds: (v) => typeof v === 'boolean',
  style: (v) => typeof v === 'string' && Object.hasOwn(CHECK_STYLES, v),
  max: (v) => Number.isInteger(v) && v >= 1 && v <= RATING_MAX,
}

/** A column type with its settings checked and the missing ones filled in; null for Text or anything unknown. */
export function fieldType(x) {
  const defaults = DEFAULTS[x?.type]
  if (!defaults) return null
  const out = { type: x.type }
  for (const [key, value] of Object.entries(defaults)) out[key] = VALID[key](x[key]) ? x[key] : value
  if ('decimal' in out && out.decimal === out.thousands) out.thousands = out.decimal === ',' ? '.' : ','
  return out
}

const defaultsOf = (type) => fieldType({ type })

const strings = (x) => (Array.isArray(x) ? [...new Set(x.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim()))] : [])

/** A column's type entry, as a view keeps it per column, checked; null for Text (no entry) and anything unknown. */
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
      if (x.open === false && Array.isArray(x.dictionary)) return { type: 'chips', multi, open: false, dictionary: strings(x.dictionary) }
      return { type: 'chips', multi, open: true, extra: strings(x.extra) }
    }
    case 'formula':
      return typeof x.formula === 'string'
        ? { type: 'formula', formula: x.formula, format: fieldType(x.format), after: typeof x.after === 'string' ? x.after : null }
        : null
    default:
      return fieldType(x)
  }
}

const KIND = { number: 'number', currency: 'number', percent: 'number', rating: 'number', date: 'date', datetime: 'date', time: 'time', duration: 'duration', checkbox: 'checkbox' }
/** What a type's values are: 'number' (Number, Currency, Percent, Rating), 'date' (Date, Date & time), 'time', 'duration' or 'checkbox'. */
export const kindOf = (field) => (field ? (KIND[field.type] ?? null) : null)

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Reading and writing values runs once per cell, so the regexes and number formats it needs are made once
// and kept (csvmax makes them on every call; the results are the same).
const memo = (make) => {
  const made = new Map()
  return (key) => {
    let v = made.get(key)
    if (v === undefined) made.set(key, (v = make(key)))
    return v
  }
}
/** Something made from a field object, once per object: a column's field is read for every cell. */
const perField = (make) => {
  const made = new WeakMap()
  return (f) => {
    let v = made.get(f)
    if (v === undefined) made.set(f, (v = make(f)))
    return v
  }
}
/** A regex for a source, made once. Only for sources without flags, which keep no state between uses. */
const regex = memo((source) => new RegExp(source))
const numberFormat = memo(
  (decimals) =>
    new Intl.NumberFormat('en-US', {
      useGrouping: false,
      minimumFractionDigits: decimals === 'null' ? 0 : Number(decimals),
      maximumFractionDigits: decimals === 'null' ? 20 : Number(decimals),
    }),
)
const pad = (n, w = 2) => String(n).padStart(w, '0')
// Two readings of one value agree: rounding to the decimals shown is the only error allowed.
const same = (a, b) => a !== null && b !== null && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a))

// --- Numbers -------------------------------------------------------------

/** n with the column's decimals, decimal mark and thousands separator. */
function formatNumber(n, { decimals = null, thousands = '', decimal = '.' }) {
  const text = numberFormat(String(decimals)).format(Math.abs(Number(n.toPrecision(15))))
  const [int, frac] = text.split('.')
  const grouped = thousands ? int.replace(/\B(?=(\d{3})+(?!\d))/g, thousands) : int
  const zero = !/[1-9]/.test(text)
  return `${n < 0 && !zero ? '-' : ''}${grouped}${frac ? decimal + frac : ''}`
}

/** The pattern of a number in the column's format, without sign, in a regex. */
const numberPattern = ({ decimals = null, thousands = '', decimal = '.' }) => numberPatternOf(`${decimals}\0${thousands}\0${decimal}`)
const numberPatternOf = memo((key) => {
  const [d0, thousands, decimal] = key.split('\0')
  return makeNumberPattern({ decimals: d0 === 'null' ? null : Number(d0), thousands, decimal })
})
function makeNumberPattern({ decimals, thousands, decimal }) {
  const t = escape(thousands)
  const int = thousands ? `(?:0|[1-9]\\d{0,2}(?:${t}\\d{3})*)` : '(?:0|[1-9]\\d*)'
  const d = escape(decimal)
  const frac = decimals === null ? `(?:${d}\\d+)?` : decimals ? `${d}\\d{${decimals}}` : ''
  return int + frac
}

/** Digits in the column's format, as a number. */
const digitsRegex = perField((f) => regex(`^${numberPattern(f)}$`))
const strictDigits = (s, f) => {
  if (!digitsRegex(f).test(s)) return null
  const plain = (f.thousands ? s.split(f.thousands).join('') : s).replace(f.decimal ?? '.', '.')
  return Number(plain)
}

/**
 * Digits with , and . as people write them, as a number; null when it isn't clear which is the decimal
 * mark. With both, the last is. One of them once, followed by three digits (1,234 or 1.234), is a thousands
 * separator or a decimal mark: the column's settings decide, and a dot is a decimal mark when they don't.
 */
function looseDigits(s, { thousands = '', decimal = '.' }) {
  s = s.replace(/[\s\u00a0\u202f']/g, (c, i) => (/\d/.test(s[i - 1] ?? '') && /\d/.test(s[i + 1] ?? '') ? '' : c))
  // A leading zero (007, a zip code) is a code, not an amount.
  if (!/^\d[\d.,]*$/.test(s) || /[.,]$/.test(s) || /^0\d/.test(s)) return null
  const groups = (int, sep) => regex(`^\\d{1,3}(?:${escape(sep)}\\d{3})+$`).test(int)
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

/** A sign in front, a leading + or a trailing -, or brackets as accountants write them. */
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

const currencyRegex = perField((f) => {
  const sym = escape(f.symbol)
  const sp = space(f)
  return regex(isBefore(f) ? `^(-?)${sym}${sp}(.+)$` : `^(-?)(.+)${sp}${sym}$`)
})

function strictCurrency(s, f) {
  const m = s.match(currencyRegex(f))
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

// Percent: always a dot and no thousands separator. The value is the digits, 12.5% is 12.5.
const PERCENT = { thousands: '', decimal: '.' }
const formatPercent = (n, f) => `${formatNumber(n, { ...PERCENT, decimals: f.decimals })}%`
const percentDigits = perField((f) => ({ ...PERCENT, decimals: f.decimals }))
function strictPercent(s, f) {
  const m = s.match(/^(-?)(.+)%$/)
  const v = m ? strictDigits(m[2], percentDigits(f)) : null
  return v === null ? null : m[1] ? -v : v
}
const loosePercent = (s) => signed(s.trim().replace(/\s*%$/, ''), (t) => looseDigits(t, PERCENT))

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
  const parts = {
    YYYY: pad(d.getUTCFullYear(), 4),
    MMMM: MONTHS[d.getUTCMonth()],
    MMM: MONTHS[d.getUTCMonth()].slice(0, 3),
    MM: pad(d.getUTCMonth() + 1),
    M: d.getUTCMonth() + 1,
    DD: pad(d.getUTCDate()),
    D: d.getUTCDate(),
  }
  return pattern.replace(TOKEN, (k) => String(parts[k]))
}

const GROUPS = {
  YYYY: '(\\d{4})',
  MMMM: '([A-Z][a-z]{2,8})',
  MMM: '([A-Z][a-z]{2})',
  MM: '(\\d{2})',
  M: '([1-9]|1[0-2])',
  DD: '(\\d{2})',
  D: '([1-9]|[12]\\d|3[01])',
}

/** A date pattern as a regex, and the tokens its groups hold. */
const datePattern = memo((pattern) => {
  const keys = []
  const source = pattern.split(TOKEN).map(escape)
  const re =
    source[0] +
    [...pattern.matchAll(TOKEN)]
      .map((m, i) => {
        keys.push(m[0])
        return GROUPS[m[0]] + source[i + 1]
      })
      .join('')
  return { keys, re: new RegExp(`^${re}$`) }
})

function strictDate(s, pattern) {
  const { keys, re } = datePattern(pattern)
  const m = s.match(re)
  if (!m) return null
  const v = {}
  const month = { MMM: (x) => MONTHS.findIndex((n) => n.startsWith(x)) + 1, MMMM: (x) => MONTHS.indexOf(x) + 1 }
  keys.forEach((k, i) => (v[k] = month[k] ? month[k](m[i + 1]) : Number(m[i + 1])))
  return day(v.YYYY, v.MMMM ?? v.MMM ?? v.MM ?? v.M, v.DD ?? v.D)
}

const dayFirst = (pattern) => /^D/.test(pattern)
const separatorOf = (pattern) => pattern.match(/[./\- ]/)?.[0]

/**
 * A date written some other way, when it can only mean one day: year first, a day over 12, a month's name,
 * dots (always day first), the same day and month, or a day and month in the order the column's own pattern
 * has with the same separator. 03/05/2024 in a YYYY-MM-DD column could be either: null.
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
    if (sep === separatorOf(pattern) && !pattern.startsWith('Y') && !pattern.includes('MMM')) return dayFirst(pattern) ? day(y, b, a) : day(y, a, b)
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
    const m = s.match(regex(`^([01]\\d|2[0-3]):([0-5]\\d)${sec}$`))
    return m ? +m[1] * 3600 + +m[2] * 60 + (seconds ? +m[3] : 0) : null
  }
  const m = s.match(regex(`^([1-9]|1[0-2]):([0-5]\\d)${sec} (AM|PM)$`))
  if (!m) return null
  return ((+m[1] % 12) + (m.at(-1) === 'PM' ? 12 : 0)) * 3600 + +m[2] * 60 + (seconds ? +m[3] : 0)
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

/** A date with a time after it (a space or ISO's T), or a date alone, at midnight. A time zone makes it unclear: null. */
function looseDateTime(s, f) {
  const t = s.trim()
  const own = strictDateTime(t, f)
  if (own !== null) return own
  const m = t.match(/^(.*?)(?:T|\s+)(\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:\s*[ap]\.?\s*m\.?)?)$/i)
  if (!m) return looseDate(t, f.pattern)
  const d = looseDate(m[1], f.pattern)
  const sec = looseTime(m[2])
  return d === null || sec === null ? null : d + sec * 1000
}

function formatDuration(sec, { seconds }) {
  const neg = sec < 0
  const a = Math.abs(sec)
  const h = Math.floor(a / 3600)
  return `${neg ? '-' : ''}${h}:${pad(Math.floor(a / 60) % 60)}${seconds ? `:${pad(a % 60)}` : ''}`
}

function strictDuration(s, { seconds }) {
  const m = s.match(regex(`^(-?)(0|[1-9]\\d*):([0-5]\\d)${seconds ? ':([0-5]\\d)' : ''}$`))
  if (!m) return null
  const v = +m[2] * 3600 + +m[3] * 60 + (seconds ? +m[4] : 0)
  return m[1] && v ? -v : v
}

/** 1:30, 01:30:15, 1h 30m, 90 min, 1.5h; a bare number could be hours, minutes or seconds: null. */
function looseDuration(s) {
  return signed(s, (t) => {
    let m = t.match(/^(\d+):(\d{2})(?::(\d{2}))?$/)
    if (m) return +m[2] > 59 || +(m[3] ?? 0) > 59 ? null : +m[1] * 3600 + +m[2] * 60 + +(m[3] ?? 0)
    m = t.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:utes?|s)?)?)?\s*(?:(\d+)\s*s(?:ec(?:onds?|s)?)?)?$/i)
    if (!m || (m[1] ?? m[2] ?? m[3]) === undefined) return null
    const v = +(m[1] ?? 0) * 3600 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0)
    return Number.isInteger(v) ? v : null
  })
}

// --- By type -------------------------------------------------------------

function strictDigitsSigned(s, f) {
  const neg = s.startsWith('-')
  const v = strictDigits(neg ? s.slice(1) : s, f)
  return v === null ? null : neg ? -v : v
}

// Checked and unchecked as people and programs write them, in any case (csvmax types.js looseCheck).
const CHECKED = new Set(['true', 't', 'yes', 'y', '1', 'x', '✓', '✔', '✔️', '☑', '☑️', '✅', 'checked', 'on', '[x]'])
const UNCHECKED = new Set(['false', 'f', 'no', 'n', '0', 'unchecked', 'off', '☐', '✗', '✘', '❌', '[ ]', '[]'])
const looseCheck = (s) => {
  const t = s.trim().toLowerCase()
  return CHECKED.has(t) ? 1 : UNCHECKED.has(t) ? 0 : null
}
// A rating written some other way: 4.0, 4/5 (out of the column's max), ★★★★☆, "4 stars" (csvmax types.js looseRating).
function looseRating(s, f) {
  const t = s.trim()
  let n = null
  let m = t.match(/^(\d+)(?:\.0+)?(?:\s*stars?)?$/i)
  if (m) n = +m[1]
  else if ((m = t.match(/^(\d+)\s*\/\s*(\d+)$/))) n = +m[2] === f.max ? +m[1] : null
  else if (/^[★⭐☆✩*\s]+$/u.test(t)) n = [...t].filter((c) => c === '★' || c === '⭐' || c === '*').length
  return n !== null && n <= f.max ? n : null
}

const FORMATS = {
  checkbox: {
    format: (v, f) => CHECK_STYLES[f.style][v ? 0 : 1],
    strict: (s, f) => (s === CHECK_STYLES[f.style][0] ? 1 : s === CHECK_STYLES[f.style][1] ? 0 : null),
    loose: looseCheck,
  },
  rating: { format: (n) => String(n), strict: (s, f) => (/^(?:[1-9]|10)$/.test(s) && +s <= f.max ? +s : null), loose: looseRating },
  number: { format: formatNumber, strict: strictDigitsSigned, loose: (s, f) => signed(s, (t) => looseDigits(t, f)) },
  currency: { format: formatCurrency, strict: strictCurrency, loose: looseCurrency },
  percent: { format: formatPercent, strict: strictPercent, loose: loosePercent },
  // A date with a time is read too: at midnight it is that day.
  date: {
    format: (v, f) => formatDate(v, f.pattern),
    strict: (s, f) => strictDate(s, f.pattern),
    loose: (s, f) => looseDateTime(s, { ...f, clock: '24', seconds: true }),
  },
  datetime: { format: formatDateTime, strict: strictDateTime, loose: looseDateTime },
  time: { format: formatTime, strict: strictTime, loose: looseTime },
  duration: { format: formatDuration, strict: strictDuration, loose: looseDuration },
}

/** The value of text written in the column's format exactly; null otherwise. */
const strict = (text, field) => FORMATS[field.type].strict(text, field)

/** The value text stands for in a column: in its format, or another whose meaning is clear; null if neither. */
export function read(text, field) {
  const s = String(text ?? '')
  if (!field || !s.trim()) return null
  return strict(s, field) ?? FORMATS[field.type].loose(s, field)
}

/** A value as text in the column's format. */
export const formatValue = (value, field) => FORMATS[field.type].format(value, field)

/**
 * A formula's result as a value of the format, when it is of the format's family: a number for Number,
 * Currency and Percent, a Date for Date, Date & time and Time (its time of day); else null.
 */
export function resultValue(v, field) {
  const kind = kindOf(field)
  if (typeof v === 'number' && kind === 'number') return v
  if (!(v instanceof Date) || Number.isNaN(v.getTime())) return null
  if (kind === 'date') return Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes(), v.getSeconds())
  if (kind === 'time') return v.getHours() * 3600 + v.getMinutes() * 60 + v.getSeconds()
  return null
}

// --- Suggestions ---------------------------------------------------------

// The currency symbols a suggestion looks for (csvmax types.js CURRENCIES, symbols only).
const SYMBOLS = [
  ...new Set([
    '$',
    '€',
    '£',
    '¥',
    'CN¥',
    '₹',
    '₼',
    '₺',
    '₽',
    'CHF',
    'kr',
    'US$',
    'C$',
    'A$',
    'NZ$',
    'HK$',
    'S$',
    'MX$',
    'R$',
    '₩',
    '₪',
    '₫',
    '₱',
    '₦',
    '₴',
    '₸',
    '₾',
    '฿',
    'zł',
    'Kč',
    'Ft',
    'lei',
    'R',
    'Rp',
    'RM',
    'AED',
    'SAR',
    'USD',
    'EUR',
    'GBP',
    'JPY',
    'CNY',
    'AZN',
    'TRY',
    'INR',
    'RUB',
    'SEK',
    'NOK',
    'DKK',
    'PLN',
    'CAD',
    'AUD',
    'BRL',
    'KZT',
    'UAH',
    'GEL',
  ]),
]
// Thousands separator and decimal mark pairs, most likely first.
const SEPARATORS = [
  [',', '.'],
  ['', '.'],
  ['.', ','],
  [' ', ','],
  ['', ','],
  [' ', '.'],
  ["'", '.'],
]

// The formats formatsOf tries, made once (csvmax makes them for every cell; they are the same).
const separatedFields = memo((base) => SEPARATORS.map(([thousands, decimal]) => fieldType({ ...JSON.parse(base), thousands, decimal })))
const PERCENT_FIELD = defaultsOf('percent')
const NUMBER_FIELDS = separatedFields(JSON.stringify({ type: 'number', decimals: null }))
const DATE_FIELDS = DATE_PATTERNS.map((pattern) => ({ type: 'date', pattern }))
const DATETIME_FIELDS = DATE_PATTERNS.flatMap((pattern) =>
  ['24', '12'].flatMap((clock) => [false, true].map((seconds) => ({ type: 'datetime', pattern, clock, seconds }))),
)
const TIME_FIELDS = ['24', '12'].flatMap((clock) => [false, true].map((seconds) => ({ type: 'time', clock, seconds })))
const DURATION_FIELDS = [false, true].map((seconds) => ({ type: 'duration', seconds }))
const fieldKey = perField((f) => JSON.stringify(f))

/** The formats text is written in exactly, as types, most likely first. Cheap prechecks keep it quick. */
function formatsOf(s) {
  const out = []
  const t = s.trim()
  if (!t || t !== s || t.length > 40) return out
  const fits = (field) => strict(t, field) !== null && out.push(field)
  const separated = (base) => separatedFields(JSON.stringify(base)).forEach(fits)
  if (/^-?[\d.,' ]+%$/.test(t)) fits(PERCENT_FIELD)
  else if (/^-?\d[\d.,' ]*$/.test(t)) NUMBER_FIELDS.forEach(fits)
  for (const symbol of SYMBOLS) {
    if (!t.includes(symbol)) continue
    const bare = t.replace(/^-/, '')
    const position = bare.startsWith(symbol)
      ? bare[symbol.length] === ' '
        ? 'before-space'
        : 'before'
      : bare.endsWith(symbol)
        ? bare.at(-symbol.length - 1) === ' '
          ? 'after-space'
          : 'after'
        : null
    if (position) separated({ type: 'currency', symbol, position, decimals: null })
  }
  if (/\d{4}/.test(t) && !t.includes(':')) DATE_FIELDS.forEach(fits)
  if (/\s\d{1,2}:\d{2}/.test(t)) DATETIME_FIELDS.forEach(fits)
  if (/^\d{1,2}:\d{2}(:\d{2})?( [AP]M)?$/.test(t)) TIME_FIELDS.forEach(fits)
  if (/^-?\d+:\d{2}(:\d{2})?$/.test(t)) DURATION_FIELDS.forEach(fits)
  return out
}

const decimalsIn = (text, field) => {
  const digits = text.replace(/[^\d.,]/g, '')
  const i = digits.lastIndexOf(field.decimal)
  return i < 0 ? 0 : digits.length - i - 1
}

/**
 * The type a column's filled cells look like they are written in, when about 90% or more of them are in one
 * type and format: { field, matched, ambiguous }. Null when none does or there are too few to tell.
 */
export function suggest(texts, { share = 0.9, least = 3 } = {}) {
  if (texts.length < least) return null
  const counts = new Map()
  for (const text of texts) {
    formatsOf(String(text)).forEach((field, rank) => {
      const key = fieldKey(field)
      const c = counts.get(key) ?? { field, n: 0, rank }
      c.n++
      c.rank = Math.min(c.rank, rank)
      counts.set(key, c)
    })
  }
  const [best, ...rest] = [...counts.values()].sort((a, b) => b.n - a.n || a.rank - b.rank)
  // 1e-9: 10 × 0.9 is 9.000000000000002.
  if (!best || best.n < texts.length * share - 1e-9) return null
  // Another format fits as many cells but reads some differently: 03/04/2026 as DD/MM or MM/DD.
  const ambiguous = rest.some(
    (c) =>
      c.n === best.n &&
      texts.some((t) => {
        const a = strict(t, best.field)
        const b = strict(t, c.field)
        return a !== null && b !== null && !same(a, b)
      }),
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
 * A CSVY file's value types applied to its columns: types[i] is the type (fieldType) of columns[i], or of a
 * formula column's format; null for Text and the other text types. entries are [name, entry] pairs.
 */
export function columnTypes(columns, entries = []) {
  // A formula column's values are its results in its format.
  const valueType = (e) => (e?.type === 'formula' ? fieldType(e.format) : fieldType(e))
  const byName = new Map(entries.filter(Array.isArray).map(([name, type]) => [name, valueType(type)]))
  return columns.map((c) => byName.get(c) ?? null)
}
