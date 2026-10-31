// Formula columns: a per-row expression over the row's cells, in Jexl
// (https://github.com/TomFrost/Jexl) with Formula.js's spreadsheet functions.
// Loaded when the first formula column is created or loaded, so the main bundle
// carries neither.
//
// Syntax, as the formula dialog explains it:
//   Price * Qty               columns by name
//   {Unit price} * {Qty.}     names with spaces or other characters in braces; \} and \\ inside
//   ROUND(Price * 1.2, 2)     Formula.js functions (Excel's), any case
//   "a" & b, = and <>         Excel's text join, equal and not equal, beside Jexl's + == !=
// A leading = is ignored, as typed in a spreadsheet. Number-like cells are
// numbers, and so is a percentage as its digits (12.5% is 12.5, not 0.125 as in
// Excel: divide by 100 for a rate); empty cells are blank (null): 0 in math, ""
// in text. Other formula columns can be named too; they come as their results
// (CsvTable works formulas out in dependency order, and a cycle is an error).
// Cells of typed columns come as their values (see CsvTable's
// formulaInput): $1,234.50 is 1234.5, 12.5% 12.5, a date a Date, a time of day
// a fraction of a day as in Excel (18:00 is 0.75), a duration its seconds.
// Dates do Excel's arithmetic: a date plus or minus a number of days is a date
// (Day + 1 is the next day, Day + Time has that time), and one date minus
// another the days between them.
//
// Results are plain values: number, string, boolean, Date, null for blank, or a
// FormulaError. display() turns one into the text a cell shows; typeOf() and
// resultType() say what kind of value it is, for formats and totals later.

import { Jexl } from 'jexl'
import * as formulajs from '@formulajs/formulajs'
import { typed, cellValue as textValue } from './csv.js'

/** An error a formula gives: a spreadsheet code (#DIV/0!) and a sentence saying what went wrong. */
export class FormulaError extends Error {
  constructor(code, message) {
    super(message || MESSAGES[code] || 'The formula failed')
    this.code = code
  }
}

const MESSAGES = {
  '#DIV/0!': 'Division by zero',
  '#VALUE!': 'Wrong kind of value, e.g. text where a number is needed',
  '#NUM!': 'Number out of range',
  '#N/A': 'No value available',
  '#NAME?': 'Unknown name',
  '#NULL!': 'Empty intersection',
  '#REF!': 'Refers to a deleted column',
}

const jexl = new Jexl()

// --- Functions -----------------------------------------------------------

// NAME → function. Called with the evaluated arguments; returns a result as above.
const functions = new Map()

/**
 * Make a function callable in formulas, by name in any case. Formula.js's are
 * registered below; add custom ones the same way, e.g.
 * addFunction('SLUG', (text) => String(text ?? '').toLowerCase().replace(/\W+/g, '-')).
 */
export function addFunction(name, fn) {
  const key = name.toUpperCase()
  functions.set(key, fn)
  jexl.addFunction(key, fn)
}

// Dotted ones (BETA.DIST) are objects of functions; a formula can't call those.
for (const [name, fn] of Object.entries(formulajs)) {
  if (typeof fn === 'function' && /^[A-Z][A-Z0-9_]*$/.test(name)) addFunction(name, fn)
}

/** Every function name, sorted, for the dialog. */
export const functionNames = () => [...functions.keys()].sort()

// --- Operators -----------------------------------------------------------

const isBlank = (v) => v == null || v === ''

// Jexl's evalSync rethrows errors as new Errors with only their message; the
// one an operator raised is kept here so evaluate can return it as it was.
let raised = null
function raise(code, message) {
  raised = new FormulaError(code, message)
  throw raised
}

/** An error passed along: Formula.js returns its errors as values. */
function rethrow(v) {
  if (v instanceof Error) {
    const e = toFormulaError(v)
    raise(e.code, e.message)
  }
}

/** A value in arithmetic: blank is 0, TRUE 1, number-like text a number; NaN for anything else. */
function toNumber(v) {
  if (isBlank(v)) return 0
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return +v
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v)
  return NaN
}

/** toNumber, raising #VALUE! for what isn't a number. */
function num(v) {
  rethrow(v)
  const n = toNumber(v)
  if (Number.isNaN(n) && typeof v !== 'number') raise('#VALUE!', `Not a number: ${typeof v === 'string' ? `"${v}"` : display(v)}`)
  return n
}

const isNumeric = (v) => !(v instanceof Error) && !Number.isNaN(toNumber(v))

/** Keep an operator's precedence, change what it does. */
const redefine = (op, fn) => jexl.addBinaryOp(op, jexl._grammar.elements[op].precedence, fn)

// Dates as Excel does them: days are whole numbers, times fractions of one.
// They go by the wall clock, so a day is 24 hours even across a DST change.
const DAY = 86400000
const isDate = (v) => v instanceof Date
const wall = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds())
function fromWall(ms) {
  // Rounded to the second, so Day + 1/24 is on the hour rather than a hair off it.
  const u = new Date(Math.round(ms / 1000) * 1000)
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds())
}
const plusDays = (d, n) => fromWall(wall(d) + n * DAY)

// + adds numbers, and days to a date; with text that isn't a number on either side it joins them, like Airtable.
redefine('+', (a, b) => {
  rethrow(a)
  rethrow(b)
  if (isDate(a) && isDate(b)) raise('#VALUE!', 'Two dates can’t be added; subtract them for the days between')
  if (isDate(a) && isNumeric(b)) return plusDays(a, num(b))
  if (isDate(b) && isNumeric(a)) return plusDays(b, num(a))
  return isNumeric(a) && isNumeric(b) ? num(a) + num(b) : display(a) + display(b)
})
// A date minus days is a date; one date minus another the days between, with a fraction for hours.
redefine('-', (a, b) => {
  if (isDate(a) && isDate(b)) return (wall(a) - wall(b)) / DAY
  if (isDate(a)) return plusDays(a, -num(b))
  return num(a) - num(b)
})
redefine('*', (a, b) => num(a) * num(b))
redefine('^', (a, b) => num(a) ** num(b))
const divide = (fn) => (a, b) => {
  const x = num(a)
  const y = num(b)
  if (y === 0) raise('#DIV/0!')
  return fn(x, y)
}
redefine('/', divide((x, y) => x / y))
redefine('//', divide((x, y) => Math.floor(x / y)))
redefine('%', divide((x, y) => x % y))

/** Equal, with blank equal to "" (but not to 0), and a number equal to the same number as text. */
function equal(a, b) {
  rethrow(a)
  rethrow(b)
  if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b)
  if (typeof a === typeof b && !(a instanceof Date)) return a === b
  return display(a) === display(b)
}
const EQUALITY = jexl._grammar.elements['=='].precedence
for (const op of ['==', '=']) jexl.addBinaryOp(op, EQUALITY, equal)
for (const op of ['!=', '<>']) jexl.addBinaryOp(op, EQUALITY, (a, b) => !equal(a, b))
// Jexl only negates number literals; a - with nothing to subtract from is read
// as this instead (see scan). As in maths, -2 ^ 2 is -4.
jexl.addUnaryOp('~', (a) => -num(a))
// Excel's text join, between comparison and + -.
jexl.addBinaryOp('&', (EQUALITY + jexl._grammar.elements['+'].precedence) / 2, (a, b) => {
  rethrow(a)
  rethrow(b)
  return display(a) + display(b)
})

// --- Column references ---------------------------------------------------

const WORD = /[\p{L}_$][\p{L}\p{N}_$]*/uy
const BARE = /^[\p{L}_$][\p{L}\p{N}_$]*$/u
// Words Jexl reads itself. TRUE and FALSE, in any case, are booleans.
const LITERALS = new Set(['true', 'false'])
const OPERATORS = new Set(['in'])

/**
 * The column references, function calls, booleans and negating minuses in a
 * formula, in order: { start, end, kind: 'ref' | 'fn' | 'bool' | 'neg', name }.
 * Strings are skipped, and so are property names after a dot and transforms
 * after a |.
 */
function scan(source) {
  const out = []
  const prev = (i) => {
    let j = i - 1
    while (j >= 0 && /\s/.test(source[j])) j--
    return j
  }
  let i = 0
  while (i < source.length) {
    const c = source[i]
    if (c === '"' || c === "'") {
      let j = i + 1
      while (j < source.length && source[j] !== c) j += source[j] === '\\' ? 2 : 1
      i = j + 1
    } else if (c === '{') {
      let name = ''
      let j = i + 1
      for (; j < source.length && source[j] !== '}'; j++) {
        if (source[j] === '\\' && j + 1 < source.length) j++
        name += source[j]
      }
      if (j >= source.length) throw new FormulaError('#ERROR!', `Missing } after {${name}`)
      out.push({ start: i, end: j + 1, kind: 'ref', name })
      i = j + 1
    } else if (c === '-') {
      // Nothing to subtract from: at the start, or after an operator, (, [, comma, ? or :.
      const p = prev(i)
      if (p < 0 || /[-+*/%^=<>!&|(,[?:~]/.test(source[p])) out.push({ start: i, end: i + 1, kind: 'neg', name: '-' })
      i++
    } else if (/\d/.test(c)) {
      while (i < source.length && /[\d.]/.test(source[i])) i++
    } else {
      WORD.lastIndex = i
      const m = WORD.exec(source)
      if (!m) {
        i++
        continue
      }
      const word = m[0]
      const end = i + word.length
      const p = prev(i)
      const after = source.slice(end).match(/^\s*(.?)/)[1]
      const property = source[p] === '.' || (source[p] === '|' && source[p - 1] !== '|')
      if (!property && !OPERATORS.has(word)) {
        const kind = after === '(' ? 'fn' : LITERALS.has(word.toLowerCase()) ? 'bool' : 'ref'
        out.push({ start: i, end, kind, name: word })
      }
      i = end
    }
  }
  return out
}

/** The column a reference names: its exact name, else the first one that matches ignoring case; -1 for none. */
function resolve(name, names) {
  const i = names.indexOf(name)
  if (i >= 0) return i
  const lower = name.toLowerCase()
  return names.findIndex((n) => n.toLowerCase() === lower)
}

/** A column name as a formula refers to it: bare when it can be, else in braces. */
export function ref(name) {
  if (BARE.test(name) && !LITERALS.has(name.toLowerCase()) && !OPERATORS.has(name)) return name
  return `{${name.replace(/[\\}]/g, '\\$&')}}`
}

/**
 * The formula with references to renamed columns following them. renames maps
 * old name → new name; names are the columns' names before the change. Text
 * the formula couldn't be read from is returned as it is.
 */
export function renameRefs(source, renames, names) {
  let tokens
  try {
    tokens = scan(source)
  } catch {
    return source
  }
  let out = ''
  let at = 0
  for (const t of tokens) {
    if (t.kind !== 'ref') continue
    const i = resolve(t.name, names)
    if (i < 0 || !renames.has(names[i])) continue
    out += source.slice(at, t.start) + ref(renames.get(names[i]))
    at = t.end
  }
  return out + source.slice(at)
}

// --- Compiling and evaluating --------------------------------------------

function toFormulaError(e) {
  if (e instanceof FormulaError) return e
  const message = String(e?.message ?? e).replace(/^Error: /, '')
  return /^#[A-Z0-9/]+[!?]?$|^#N\/A$/.test(message) ? new FormulaError(message) : new FormulaError('#ERROR!', message)
}

/** Jexl's parse errors, without the rewritten formula they quote. */
function syntaxMessage(e) {
  const message = String(e?.message ?? e)
  if (/^Unexpected end of expression/.test(message)) return 'The formula ends too soon'
  const token = message.match(/^Token (.+?) \(\w+\) unexpected/)
  if (token) return `Unexpected ${/^\$\d+$/.test(token[1]) ? 'column name' : `“${token[1]}”`}`
  return message.replace(/ in expression: .*$|: .*$/s, '')
}

/**
 * A cell as a formula sees it: its text, a percentage as its digits, or a value a typed column already
 * read from it (a number, a Date), or another formula column's result.
 */
function cellValue(cell) {
  if (isBlank(cell)) return null
  return typeof cell === 'string' ? textValue(cell) : cell
}

/** A result settled: Formula.js's errors, NaN and infinities become FormulaErrors. */
function settle(v) {
  if (v === undefined || v === null) return null
  if (v instanceof Error) return toFormulaError(v)
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return new FormulaError('#VALUE!', 'Not a number')
    if (!Number.isFinite(v)) return new FormulaError('#NUM!')
  }
  if (v instanceof Date && Number.isNaN(v.getTime())) return new FormulaError('#VALUE!', 'Not a valid date')
  return v
}

/**
 * Read a formula against the file's column names. Returns { refs, evaluate }:
 * refs are the indexes of the columns it uses, in names, and
 * evaluate(texts) — those columns' cell texts in the same order, or the values
 * of typed ones (a number, a Date) — gives the
 * result. A formula that can't be read gives { error } instead, a FormulaError.
 */
export function compile(source, names) {
  try {
    const text = String(source).replace(/^\s*=/, '')
    if (!text.trim()) throw new FormulaError('#ERROR!', 'The formula is empty')
    const refs = []
    let out = ''
    let at = 0
    for (const t of scan(text)) {
      let to
      if (t.kind === 'fn') {
        to = t.name.toUpperCase()
        if (!functions.has(to)) throw new FormulaError('#NAME?', `Unknown function ${t.name}`)
      } else if (t.kind === 'bool') {
        to = t.name.toLowerCase()
      } else if (t.kind === 'neg') {
        to = '~'
      } else {
        if (t.name === '#REF!') throw new FormulaError('#REF!', 'Refers to a deleted column')
        const i = resolve(t.name, names)
        // The name is kept for a caller that knows other columns, such as formula columns, by it.
        if (i < 0) throw Object.assign(new FormulaError('#NAME?', `No column named “${t.name}”`), { ref: t.name })
        if (!refs.includes(i)) refs.push(i)
        to = `$${refs.indexOf(i)}`
      }
      out += text.slice(at, t.start) + to
      at = t.end
    }
    out += text.slice(at)
    let expr
    try {
      expr = jexl.compile(out)
    } catch (e) {
      throw new FormulaError('#ERROR!', syntaxMessage(e))
    }
    return {
      refs,
      evaluate(texts) {
        const context = {}
        texts.forEach((t, k) => (context[`$${k}`] = cellValue(t)))
        raised = null
        try {
          return settle(expr.evalSync(context))
        } catch (e) {
          return raised ?? toFormulaError(e)
        }
      },
    }
  } catch (e) {
    return { error: toFormulaError(e) }
  }
}

// --- Results -------------------------------------------------------------

const pad = (n) => String(n).padStart(2, '0')

/** A date as a cell shows it: the day, and the time when there is one. */
function showDate(d) {
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  if (!d.getHours() && !d.getMinutes() && !d.getSeconds()) return day
  return `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}${d.getSeconds() ? `:${pad(d.getSeconds())}` : ''}`
}

/** A result as a cell shows it. Numbers lose float noise (0.1 + 0.2 shows 0.3); errors show their code. */
export function display(v) {
  if (v == null) return ''
  if (v instanceof FormulaError) return v.code
  if (v instanceof Error) return toFormulaError(v).code
  if (typeof v === 'number') return String(Number(v.toPrecision(15)))
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  if (v instanceof Date) return showDate(v)
  if (Array.isArray(v)) return v.flat(Infinity).map(display).join(', ')
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/** The kind of a result: 'number', 'date', 'boolean', 'text', 'empty' or 'error'. */
export function typeOf(v) {
  if (isBlank(v)) return 'empty'
  if (v instanceof Error) return 'error'
  if (typeof v === 'number') return 'number'
  if (typeof v === 'boolean') return 'boolean'
  if (v instanceof Date) return 'date'
  return 'text'
}

/** What a column of results mostly holds, blanks and errors aside: 'number', 'date', 'boolean' or 'text'. */
export function resultType(values) {
  const counts = new Map()
  for (const v of values) {
    const t = typeOf(v)
    if (t !== 'empty' && t !== 'error') counts.set(t, (counts.get(t) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'text'
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
// Excel's order: numbers (and dates), text, booleans, errors, then blanks.
const RANK = { number: 0, date: 0, text: 1, boolean: 2, error: 3, empty: 4 }

/**
 * Two results in sort order: numbers as numbers, dates by time, text in
 * natural order. dir is the way the caller sorts ('asc' or 'desc', which it
 * does by reversing this): errors and blanks stay last either way.
 */
export function compare(a, b, dir = 'asc') {
  const ta = typeOf(a)
  const tb = typeOf(b)
  if (RANK[ta] !== RANK[tb]) {
    const d = RANK[ta] - RANK[tb]
    return dir === 'desc' && Math.max(RANK[ta], RANK[tb]) >= RANK.error ? -d : d
  }
  switch (ta) {
    case 'number':
    case 'date':
      return +a - +b
    case 'boolean':
      return a - b
    case 'text':
      return collator.compare(a, b)
    case 'error':
      return collator.compare(a.code, b.code)
    default:
      return 0
  }
}

// --- Examples ------------------------------------------------------------

/** A few formulas that make sense for this file, from its column names and first rows of cell text. */
export function examples(names, rows) {
  const filled = (i) => rows.map((r) => r[i]).filter((v) => !isBlank(v))
  const numeric = names
    .map((_, i) => i)
    .filter((i) => {
      const vs = filled(i)
      return vs.length > 0 && vs.filter((v) => typeof typed(v) === 'number').length >= vs.length * 0.8
    })
  const text = names.map((_, i) => i).filter((i) => !numeric.includes(i) && filled(i).length > 0)
  const out = []
  const [a, b] = numeric
  if (a !== undefined && b !== undefined) out.push(`${ref(names[a])} * ${ref(names[b])}`)
  if (a !== undefined) {
    const vs = filled(a).map(Number).sort((x, y) => x - y)
    const median = Number(vs[Math.floor(vs.length / 2)].toPrecision(2))
    out.push(`ROUND(${ref(names[a])} * 1.2, 2)`)
    out.push(`IF(${ref(names[a])} > ${median}, "high", "low")`)
  }
  const [s, t] = text
  if (s !== undefined && t !== undefined) out.push(`CONCAT(${ref(names[s])}, " – ", ${ref(names[t])})`)
  else if (s !== undefined) out.push(`UPPER(${ref(names[s])})`)
  if (s !== undefined) out.push(`LEN(${ref(names[s])})`)
  return out.length ? out : ['1 + 1']
}
