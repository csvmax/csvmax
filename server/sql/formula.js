// Ported from csvmax src/formula.js: formula columns, a per-row expression over the row's cells in Jexl
// with Formula.js's spreadsheet functions.
//
//   Price * Qty               columns by name
//   {Unit price} * {Qty.}     names with spaces or other characters in braces; \} and \\ inside
//   ROUND(Price * 1.2, 2)     Formula.js functions (Excel's), any case
//   "a" & b, = and <>         Excel's text join, equal and not equal, beside Jexl's + == !=
// A leading = is ignored. Number-like cells are numbers, a percentage its digits (12.5% is 12.5); empty
// cells are blank (null). Other formula columns come as their results. Typed cells come as their values: a
// date a Date, a time of day a fraction of a day, a duration its seconds. A date plus or minus days is a
// date, and one date minus another the days between.
//
// Results are plain values: number, string, boolean, Date, null for blank, or a FormulaError.

import { Jexl } from 'jexl'
import * as formulajs from '@formulajs/formulajs'
import { cellValue as textValue } from './csv.js'

/** An error a formula gives: a spreadsheet code (#DIV/0!) and a sentence saying what went wrong. */
export class FormulaError extends Error {
  code
  ref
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

const functions = new Map()

function addFunction(name, fn) {
  const key = name.toUpperCase()
  functions.set(key, fn)
  jexl.addFunction(key, fn)
}

// Dotted ones (BETA.DIST) are objects of functions; a formula can't call those.
for (const [name, fn] of Object.entries(formulajs)) {
  if (typeof fn === 'function' && /^[A-Z][A-Z0-9_]*$/.test(name)) addFunction(name, fn)
}

// --- Operators -----------------------------------------------------------

const isBlank = (v) => v == null || v === ''

// Jexl's evalSync rethrows errors as new Errors with only their message; the one an operator raised is
// kept here so evaluate can return it as it was.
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

// Dates as Excel does them: days are whole numbers, times fractions of one, by the wall clock.
const DAY = 86400000
const isDate = (v) => v instanceof Date
const wall = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds())
function fromWall(ms) {
  // Rounded to the second, so Day + 1/24 is on the hour rather than a hair off it.
  const u = new Date(Math.round(ms / 1000) * 1000)
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds())
}
const plusDays = (d, n) => fromWall(wall(d) + n * DAY)

// + adds numbers, and days to a date; with text that isn't a number on either side it joins them.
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
redefine(
  '/',
  divide((x, y) => x / y),
)
redefine(
  '//',
  divide((x, y) => Math.floor(x / y)),
)
redefine(
  '%',
  divide((x, y) => x % y),
)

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
// Jexl only negates number literals; a - with nothing to subtract from is read as this instead (see scan).
jexl.addUnaryOp('~', (a) => -num(a))
// Excel's text join, between comparison and + -.
jexl.addBinaryOp('&', (EQUALITY + jexl._grammar.elements['+'].precedence) / 2, (a, b) => {
  rethrow(a)
  rethrow(b)
  return display(a) + display(b)
})

// --- Column references ---------------------------------------------------

const WORD = /[\p{L}_$][\p{L}\p{N}_$]*/uy
// Words Jexl reads itself. TRUE and FALSE, in any case, are booleans.
const LITERALS = new Set(['true', 'false'])
const OPERATORS = new Set(['in'])

/** The column references, function calls, booleans and negating minuses in a formula, in order. */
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

/** A cell as a formula sees it: its text, a percentage as its digits, or a value a typed column read from it. */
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
 * Read a formula against the file's column names: { refs, evaluate }, refs the indexes of the columns it
 * uses in names, evaluate(inputs) the result for those columns' values in the same order; or { error }.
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
      evaluate(inputs) {
        const context = {}
        inputs.forEach((t, k) => (context[`$${k}`] = cellValue(t)))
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
