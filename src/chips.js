/**
 * Chips columns: what a cell's chips are, and their colors. A Chips column keeps an ordered list of options,
 * { name, color }, in its type entry (types.js columnType): cells hold the names, and each option keeps its color
 * until the user changes it. A color is saved by name (COLORS); { hue, sat } is how it paints: a hue in degrees
 * and a saturation factor (1 for a full color, near 0 for gray), which table.css turns into a chip in either theme.
 */

// Names are saved in files (CSVY `types:`, the browser's views): add colors freely, but never rename or drop one
// (a name taken out of the palette stays readable in RENAMED).
export const COLORS = {
  blue: { hue: 225, sat: 1 },
  cyan: { hue: 200, sat: 1 },
  teal: { hue: 175, sat: 1 },
  green: { hue: 135, sat: 1 },
  lime: { hue: 80, sat: 1 },
  yellow: { hue: 55, sat: 1 },
  orange: { hue: 30, sat: 1 },
  red: { hue: 4, sat: 1 },
  pink: { hue: 300, sat: 1 },
  purple: { hue: 275, sat: 1 },
  indigo: { hue: 250, sat: 1 },
  slate: { hue: 215, sat: 0.35 },
  gray: { hue: 40, sat: 0.08 },
}
// Common words' own shades before slate joined the palette: still read, as the palette color next to each, which a
// save then writes.
const RENAMED = { tangerine: 'orange', amber: 'yellow', azure: 'blue', violet: 'purple', aqua: 'cyan' }

/** The colors Field settings offers for an option, in order. */
export const PALETTE = Object.keys(COLORS)
// What a new value gets, in this order: red and green are left out, so an arbitrary value never looks like yes/no,
// and slate, so it never looks like low.
const AUTO = PALETTE.filter((c) => c !== 'red' && c !== 'green' && c !== 'slate')

/** Every chip's color in a Chips column with "One color" on. */
export const ONE_COLOR = COLORS.slate

/** A color name as { hue, sat }; an unknown one is gray. */
export const colorOf = (name) => COLORS[colorName(name)] ?? COLORS.gray

/** A saved color name as the palette spells it (an old shade as its palette color), or null when it isn't one. */
export function colorName(x) {
  const name = typeof x === 'string' ? x.trim().toLowerCase() : ''
  return Object.hasOwn(RENAMED, name) ? RENAMED[name] : Object.hasOwn(COLORS, name) ? name : null
}

// Matched whole, ignoring case and surrounding spaces; comma-separated.
const groups = [
  [
    'green',
    'yes, y, true, on, enabled, active, ok, okay, pass, passed, success, successful, succeeded, approved, ' +
      'accepted, done, complete, completed, resolved, valid, verified, available, online, up, healthy, live, ' +
      'published, paid',
  ],
  [
    'red',
    'no, n, false, off, disabled, inactive, fail, failed, failure, error, rejected, declined, denied, ' +
      'cancelled, canceled, blocked, blocker, invalid, unavailable, offline, down, unhealthy, expired, ' +
      'overdue, unpaid, broken, fatal, critical, urgent, highest, p0, hot',
  ],
  ['orange', 'high, major, p1, warm, pending, on hold, waiting, paused, draft'],
  ['yellow', 'medium, normal, p2, warning, warn, maybe, partial'],
  ['slate', 'low, lowest, minor, trivial, p3'],
  ['blue', 'todo, to do, open, new, backlog, planned, scheduled, info, cold'],
  ['purple', 'in progress, doing, wip, review, in review'],
  ['cyan', 'cool'],
  ['gray', 'closed, archived, deprecated, obsolete, debug, trace, n/a, na, unknown, none, null, nil, tbd, ?, —, –, -'],
]
const WORDS = new Map(groups.flatMap(([color, list]) => list.split(', ').map((word) => [word, color])))

/** The color name a common word (yes, failed, high, in progress…) gets as a new option, or undefined. */
export function wordColor(value) {
  const key = value.trim().toLowerCase()
  // "In-Progress", "on_hold" and "in  progress" are the same words.
  return WORDS.get(key) ?? WORDS.get(key.replace(/[\s_-]+/g, ' '))
}

/** Options and cells match by name ignoring case and surrounding spaces, as the editor matches typed text. */
export const chipKey = (v) => String(v ?? '').trim().toLowerCase()

/**
 * The color a new option gets after options ([{ color }]): the first of the palette's (red and green aside) used
 * the fewest times, so a column's first ten values all differ and an eleventh starts round again.
 */
export function nextColor(options) {
  const uses = new Map(AUTO.map((c) => [c, 0]))
  for (const o of options) if (uses.has(o.color)) uses.set(o.color, uses.get(o.color) + 1)
  const fewest = Math.min(...uses.values())
  return AUTO.find((c) => uses.get(c) === fewest)
}

/** A new option for a value after options: a common word's own color, else the next one. */
export const newOption = (name, options) => ({ name: name.trim(), color: wordColor(name) ?? nextColor(options) })

/** options with the values none of them has (by chipKey) added at the end, in order, each with its new color. */
export function withValues(options, values) {
  const out = [...options]
  const have = new Set(options.map((o) => chipKey(o.name)))
  for (const v of values) {
    const k = chipKey(v)
    if (!k || have.has(k)) continue
    have.add(k)
    out.push(newOption(v, out))
  }
  return out
}

// --- Columns saved before options -------------------------------------------
//
// Such a column ({ open, extra } or { open: false, dictionary }) had no colors saved: common words had theirs,
// and every other value one of these hues, from a hash of the value, moving on to a free one when it was taken,
// in this order: the dictionary or extras, then the cells' values in natural order. legacyOptions works that
// out once to give each value the color it showed, so nothing changes when the column gets its options.
const LEGACY = ['orange', 'yellow', 'lime', 'teal', 'cyan', 'blue', 'indigo', 'purple', 'pink']

function hashColor(value) {
  let h = 0
  for (let i = 0; i < value.length; i++) h = (Math.imul(h, 31) + value.charCodeAt(i)) | 0
  return (h >>> 0) % LEGACY.length
}

/**
 * Colors for values by the hash of each, in order, common words aside: a value whose color is taken (by an earlier
 * value, or one of taken) moves on to a free one while there is one.
 */
function hashColors(values, taken = []) {
  const colors = new Map()
  const used = new Set(taken.map((c) => LEGACY.indexOf(c)).filter((i) => i >= 0))
  for (const value of values) {
    if (colors.has(value) || wordColor(value)) continue
    let i = hashColor(value)
    // Steps of 4 visit every hue, landing far round the wheel rather than on a look-alike neighbor.
    if (used.size < LEGACY.length) while (used.has(i)) i = (i + 4) % LEGACY.length
    used.add(i)
    colors.set(value, LEGACY[i])
  }
  return colors
}

/**
 * The colors of values a column without new values holds that aren't options (they are marked in the table), worked
 * out as before options after the options' own: such a value keeps the color it had, and an arbitrary one is never
 * red or green. values in natural order.
 */
export const offListColors = (options, values) => hashColors(values, options.map((o) => o.color))

/**
 * The options for a column saved before options, from its entry and its cells' values with their counts
 * ([[value, count]], in natural order), each with the color it showed then: the dictionary in its order, or the
 * values most used first and then the extras (the picker's order then).
 */
export function legacyOptions({ open, dictionary = [], extra = [] }, used) {
  const colors = hashColors([...(open ? extra : dictionary), ...used.map(([v]) => v)])
  const names = open ? [...[...used].sort((a, b) => b[1] - a[1]).map(([v]) => v), ...extra] : dictionary
  const out = []
  const seen = new Set()
  for (const name of names) {
    const k = chipKey(name)
    if (!k || seen.has(k)) continue
    seen.add(k)
    out.push({ name: name.trim(), color: wordColor(name) ?? colors.get(name) })
  }
  return out
}

/** The chips a cell shows: its value, or in a multi-select column its comma-separated parts. */
export const chipParts = (value, multi) =>
  multi ? value.split(',').map((p) => p.trim()).filter(Boolean) : value ? [value] : []

/** Parts written back as cell text. */
export const joinParts = (parts) => parts.join(', ')

/** Whether a value looks like a list ("a, b") rather than one value; numbers like 1,250 are not. */
const isList = (value) => !/^[\d\s.,+-]*$/.test(value) && chipParts(value, true).length > 1

/** Multi-select fits a column when some of its values are comma-separated lists. */
export const looksMulti = (values) => values.some(isList)

/** A link cell's values (link fields, linkhub.js): one per line, trimmed, blank lines and repeats left out. */
export const linkValues = (text) => [...new Set(String(text ?? '').split(/\r?\n/).map((v) => v.trim()).filter(Boolean))]
/** Link values written back as a cell's text. */
export const joinLinks = (values) => values.join('\n')
