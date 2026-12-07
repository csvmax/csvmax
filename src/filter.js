/**
 * Column filters. A rule is { id, field, op, value, join }: join ('and' | 'or')
 * ties it to the rule before it and is ignored on the first. AND binds tighter
 * than OR, so a AND b OR c is (a AND b) OR c. A join of 'all' ("All of the
 * above, and…") divides the rules instead: each part is read as above, and a
 * row has to pass every part, so a OR b, all c is (a OR b) AND c.
 */

import { chipParts } from './chips.js'
import { looseCheck } from './types.js'

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/**
 * The conditions a rule can test, in menu order. `unary` ones take no value; `chips` ones are for
 * multi-select Chips columns and match one whole chip of the cell's list, ignoring case; `check` ones for Checkbox
 * columns (a blank cell is unchecked).
 */
export const OPS = [
  { value: 'checked', label: 'is checked', unary: true, check: true },
  { value: 'unchecked', label: 'is not checked', unary: true, check: true },
  { value: 'has', label: 'has', chips: true },
  { value: 'has-not', label: "doesn't have", chips: true },
  { value: 'contains', label: 'contains' },
  { value: 'not-contains', label: 'does not contain' },
  { value: 'is', label: 'is' },
  { value: 'is-not', label: 'is not' },
  { value: 'starts', label: 'starts with' },
  { value: 'ends', label: 'ends with' },
  { value: 'gt', label: 'greater than' },
  { value: 'gte', label: 'at least' },
  { value: 'lt', label: 'less than' },
  { value: 'lte', label: 'at most' },
  { value: 'empty', label: 'is empty', unary: true },
  { value: 'not-empty', label: 'is not empty', unary: true },
]

const CONTAINS = OPS.find((o) => o.value === 'contains')
export const opOf = (op) => OPS.find((o) => o.value === op) ?? CONTAINS

/** A rule still waiting for its value filters nothing. */
export const isActive = (rule) => opOf(rule.op).unary || rule.value !== ''

/** As numbers when both are, otherwise in natural text order. */
function compare(a, b) {
  const x = Number(a)
  const y = Number(b)
  if (a.trim() && b.trim() && !Number.isNaN(x) && !Number.isNaN(y)) return x - y
  return collator.compare(a, b)
}

/**
 * by, when given, is how a typed column reads for greater than and the like:
 * { cell: data → value, value: text → value }, null for what can't be read; check: true for a Checkbox column,
 * whose cells read as 1 or 0.
 */
function tester({ field, op, value }, by) {
  const q = value.toLowerCase()
  const cell = (d) => String(d[field] ?? '')
  const text = (d) => cell(d).toLowerCase()
  const y = by?.value(value) ?? null
  // An empty cell is neither greater nor less than anything, nor is one its column's type can't read.
  const ordered = (ok) => (d) => {
    if (by) {
      const x = by.cell(d)
      return x !== null && y !== null && ok(x - y)
    }
    const v = cell(d)
    return v.trim() !== '' && ok(compare(v, value))
  }
  const has = (d) => chipParts(cell(d), true).some((p) => p.toLowerCase() === q.trim())
  // A Checkbox column's cells as 1, 0 or null (text it can't read); another column's yes and no as people write them.
  const check = (d) => (by?.check ? by.cell(d) : cell(d).trim() ? looseCheck(cell(d)) : 0)
  switch (op) {
    case 'checked': return (d) => check(d) === 1
    case 'unchecked': return (d) => check(d) === 0
    case 'has': return has
    case 'has-not': return (d) => !has(d)
    case 'not-contains': return (d) => !text(d).includes(q)
    case 'is': return (d) => text(d) === q
    case 'is-not': return (d) => text(d) !== q
    case 'starts': return (d) => text(d).startsWith(q)
    case 'ends': return (d) => text(d).endsWith(q)
    case 'gt': return ordered((c) => c > 0)
    case 'gte': return ordered((c) => c >= 0)
    case 'lt': return ordered((c) => c < 0)
    case 'lte': return ordered((c) => c <= 0)
    case 'empty': return (d) => cell(d).trim() === ''
    case 'not-empty': return (d) => cell(d).trim() !== ''
    default: return (d) => text(d).includes(q)
  }
}

/** The active rules in parts, split where a rule's join is 'all'. */
function parts(rules) {
  const out = []
  rules.forEach((rule, i) => {
    if (!i || rule.join === 'all') out.push([])
    if (isActive(rule)) out.at(-1).push(rule)
  })
  return out.filter((part) => part.length)
}

/** A part's rules as OR'ed groups of AND'ed rules. */
function groups(part) {
  const out = []
  part.forEach((rule, i) => (!i || rule.join === 'or' ? out.push([rule]) : out.at(-1).push(rule)))
  return out
}

/** Whether a rule added at the end with AND would only narrow the last OR group: an OR since the last divider. */
export const needsAll = (rules) => groups(parts(rules).at(-1) ?? []).length > 1

/** Whether a part mixes AND and OR, so that which binds tighter matters. */
export const mixed = (rules) => parts(rules).some((part) => groups(part).length > 1 && groups(part).some((g) => g.length > 1))

/** The active rules every row shown passes: those of parts without an OR. */
export const everywhere = (rules) => parts(rules).filter((part) => groups(part).length === 1).flat()

/**
 * One test for a row from a list of rules, or null when none of them filter
 * anything. typed(field) says how a typed column reads (see tester), or null.
 */
export function compile(rules, typed = () => null) {
  const tests = parts(rules).map((part) => groups(part).map((g) => g.map((rule) => tester(rule, typed(rule.field)))))
  if (!tests.length) return null
  return (data) => tests.every((part) => part.some((group) => group.every((test) => test(data))))
}
