/**
 * Column filters. A rule is { id, field, op, value, join }: join ('and' | 'or')
 * ties it to the rule before it and is ignored on the first. AND binds tighter
 * than OR, so a AND b OR c is (a AND b) OR c.
 */

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** The conditions a rule can test, in menu order. `unary` ones take no value. */
export const OPS = [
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

export const opOf = (op) => OPS.find((o) => o.value === op) ?? OPS[0]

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
 * { cell: data → value, value: text → value }, null for what can't be read.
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
  switch (op) {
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

/**
 * One test for a row from a list of rules, or null when none of them filter
 * anything. typed(field) says how a typed column reads (see tester), or null.
 */
export function compile(rules, typed = () => null) {
  const groups = []
  for (const rule of rules.filter(isActive)) {
    const test = tester(rule, typed(rule.field))
    if (!groups.length || rule.join === 'or') groups.push([test])
    else groups.at(-1).push(test)
  }
  if (!groups.length) return null
  return (data) => groups.some((group) => group.every((test) => test(data)))
}
