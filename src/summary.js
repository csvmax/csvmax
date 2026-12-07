// The summary row under the table: one function per column, worked out over the
// rows shown. Counts look at the cells' text; the rest at their values, read
// the way the column reads them (types.js), with cells that can't be read
// skipped. Results are written in the column's format.

import { fieldType, formatValue, kindOf } from './types.js'

// What a column's values are, as types.js kindOf has them; text columns have none.
const VALUE_KINDS = ['number', 'date', 'time', 'duration']
// The ones that add up: durations too (a log's total time), in their format past 24 hours (27:30).
const AMOUNTS = ['number', 'duration']

// label is the menu's, short what the footer shows next to the result.
export const SUMMARIES = [
  { value: 'count', label: 'Count', short: 'Count' },
  { value: 'empty', label: 'Count empty', short: 'Empty' },
  { value: 'filled', label: 'Count filled', short: 'Filled' },
  { value: 'unique', label: 'Unique', short: 'Unique' },
  // A Checkbox column's (a blank cell is unchecked; text it can't read is neither).
  { value: 'checked', label: 'Count checked', short: 'Checked', kinds: ['checkbox'] },
  { value: 'unchecked', label: 'Count unchecked', short: 'Unchecked', kinds: ['checkbox'] },
  { value: 'sum', label: 'Sum', short: 'Sum', kinds: AMOUNTS },
  { value: 'average', label: 'Average', short: 'Average', kinds: AMOUNTS },
  { value: 'min', label: 'Min', short: 'Min', kinds: VALUE_KINDS },
  { value: 'max', label: 'Max', short: 'Max', kinds: VALUE_KINDS },
  { value: 'range', label: 'Range', short: 'Range', kinds: VALUE_KINDS },
]

export const isSummary = (fn) => SUMMARIES.some((s) => s.value === fn)
export const summaryOf = (fn) => SUMMARIES.find((s) => s.value === fn) ?? null

/** The functions a column offers, by its values' kind (null for text): counts always, the rest for values. */
export const summariesFor = (kind) => SUMMARIES.filter((s) => !s.kinds || s.kinds.includes(kind))

// Number-like text in a column without a type, and formula numbers without a format: as they are written.
const PLAIN = fieldType({ type: 'number', thousands: '' })

const count = (n) => n.toLocaleString('en-US')
const decimalsOf = (n) => {
  const s = String(Number(Math.abs(n).toPrecision(15)))
  return s.includes('e') ? 0 : (s.split('.')[1]?.length ?? 0)
}

/**
 * fn (a SUMMARIES value) over a column's shown cells, as text: texts are the
 * cells' text, valueAt(i) the value of cell i (a number, see types.js) or null
 * when it can't be read, format the column's (types.js), null for plain numbers.
 */
export function summarize(fn, texts, valueAt, format) {
  switch (fn) {
    case 'count':
      return count(texts.length)
    case 'empty':
      return count(texts.filter((t) => !t.trim()).length)
    case 'filled':
      return count(texts.filter((t) => t.trim()).length)
    case 'unique':
      return count(new Set(texts.filter((t) => t.trim())).size)
    case 'checked':
      return count(texts.filter((t, i) => valueAt(i) === 1).length)
    case 'unchecked':
      return count(texts.filter((t, i) => !t.trim() || valueAt(i) === 0).length)
  }
  const f = format ?? PLAIN
  let n = 0
  let sum = 0
  let min = Infinity
  let max = -Infinity
  let places = 0
  for (let i = 0; i < texts.length; i++) {
    const v = valueAt(i)
    if (v === null || !Number.isFinite(v)) continue
    n++
    sum += v
    if (v < min) min = v
    if (v > max) max = v
    if (fn === 'average') places = Math.max(places, decimalsOf(v))
  }
  if (fn === 'sum') return formatValue(sum, f)
  if (!n) return '—'
  if (fn === 'min') return formatValue(min, f)
  if (fn === 'max') return formatValue(max, f)
  if (fn === 'range') return span(max - min, f)
  return average(sum / n, places, f)
}

/**
 * An average with up to two more decimals than the column shows (or than its
 * cells have, when the format keeps theirs), and no trailing zeros past those.
 */
function average(v, places, f) {
  const shown = f.decimals ?? places
  const rounded = Number(v.toFixed(Math.min(shown + 2, 10)))
  if (f.decimals === null || f.decimals === undefined) return formatValue(rounded, f)
  return formatValue(rounded, { ...f, decimals: Math.max(f.decimals, decimalsOf(rounded)) })
}

/** The distance between the smallest and largest value: an amount, or for dates and times how long. */
function span(d, f) {
  const seconds = (s) => formatValue(s, { type: 'duration', seconds: !!f.seconds })
  switch (kindOf(f)) {
    case 'date': {
      const days = Math.floor(d / 86400000)
      const rest = Math.round((d - days * 86400000) / 1000)
      const whole = `${count(days)} ${days === 1 ? 'day' : 'days'}`
      if (!rest) return whole
      return days ? `${whole} ${seconds(rest)}` : seconds(rest)
    }
    case 'time':
      return seconds(d)
    default:
      return formatValue(d, f)
  }
}
