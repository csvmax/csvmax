/**
 * Chips columns: what a cell's chips are, and the colours that common words get.
 * A colour is { hue, sat }: a hue in degrees and a saturation factor (1 for a
 * full colour, near 0 for gray). table.css turns it into a chip in either theme.
 */

const GREEN = { hue: 135, sat: 1 }
const RED = { hue: 4, sat: 1 }
const ORANGE = { hue: 24, sat: 1 }
const AMBER = { hue: 44, sat: 1 }
const BLUE = { hue: 214, sat: 1 }
const PURPLE = { hue: 268, sat: 1 }
const CYAN = { hue: 188, sat: 1 }
const SLATE = { hue: 215, sat: 0.35 }
const GRAY = { hue: 40, sat: 0.08 }

/** Every chip's colour in a Chips column with "One colour" on. */
export const ONE_COLOR = SLATE

// Matched whole, ignoring case and surrounding spaces; comma-separated.
const groups = [
  [
    GREEN,
    'yes, y, true, on, enabled, active, ok, okay, pass, passed, success, successful, succeeded, approved, ' +
      'accepted, done, complete, completed, resolved, valid, verified, available, online, up, healthy, live, ' +
      'published, paid',
  ],
  [
    RED,
    'no, n, false, off, disabled, inactive, fail, failed, failure, error, rejected, declined, denied, ' +
      'cancelled, canceled, blocked, blocker, invalid, unavailable, offline, down, unhealthy, expired, ' +
      'overdue, unpaid, broken, fatal, critical, urgent, highest, p0, hot',
  ],
  [ORANGE, 'high, major, p1, warm, pending, on hold, waiting, paused, draft'],
  [AMBER, 'medium, normal, p2, warning, warn, maybe, partial'],
  [SLATE, 'low, lowest, minor, trivial, p3'],
  [BLUE, 'todo, to do, open, new, backlog, planned, scheduled, info, cold'],
  [PURPLE, 'in progress, doing, wip, review, in review'],
  [CYAN, 'cool'],
  [GRAY, 'closed, archived, deprecated, obsolete, debug, trace, n/a, na, unknown, none, null, nil, tbd, ?, —, –, -'],
]
const WORDS = new Map(groups.flatMap(([color, list]) => list.split(', ').map((word) => [word, color])))

/** The fixed colour of a common word (yes, failed, high, in progress…), or undefined. */
export function wordColor(value) {
  const key = value.trim().toLowerCase()
  // "In-Progress", "on_hold" and "in  progress" are the same words.
  return WORDS.get(key) ?? WORDS.get(key.replace(/[\s_-]+/g, ' '))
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
