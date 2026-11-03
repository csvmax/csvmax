// Editors for typed values (types.js), with date and time pickers.
//
// typedField() is a whole editor: a text box that takes a column's format, or
// another it can read for sure, and saves the text in the column's format
// (1234.5 → $1,234.50). Under it hangs a popup: for Date a calendar, for Time
// a list of times every half hour, for Date & time both side by side; for the
// other types just the format to type. Typing stays primary: typed text moves
// the calendar along ("sep 3 2026", "03.09.2026"), and picking writes the
// column's format into the box. Enter on text it can't read keeps it open and
// says why; leaving it then keeps the value as it was.
//
// Plain DOM, no Vue and no Tabulator: the table's cell editor is a thin
// wrapper (CsvTable typedEditor), and any other view with a value to edit —
// a card in a gallery, say — can mount the same editor under its own box.
// The popup lives on <body> so it escapes scrolling containers, follows its
// anchor on every scroll and resize, flips above it when there is no room
// below, and hides while the anchor is scrolled out of bounds.

import * as types from './types.js'
import { icon } from './icons.js'

const DAY = 86400000
const SLOTS = Array.from({ length: 48 }, (_, i) => i * 1800)

/**
 * Attributes that keep browsers and password managers (1Password, LastPass, Bitwarden, Dashlane) from offering
 * to fill or save a box that only ever holds a cell's value or a file name. v-bind them in Vue, or noFill(input).
 */
export const NO_FILL = {
  autocomplete: 'off',
  'data-1p-ignore': '',
  'data-lpignore': 'true',
  'data-bwignore': '',
  'data-form-type': 'other',
}
export const noFill = (input) => {
  for (const [k, v] of Object.entries(NO_FILL)) input.setAttribute(k, v)
  return input
}

/** Whether a type gets a picker (Duration keeps the plain box). */
export const hasPicker = (type) => ['date', 'datetime', 'time'].includes(type?.type)

/** A day as a types.js date value (UTC midnight), years before 100 included. */
function dayValue(y, m, d) {
  const date = new Date(0)
  date.setUTCFullYear(y, m - 1, d)
  return date.getTime()
}
const partsOf = (v) => {
  const d = new Date(v)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }
}
const sameDay = (a, b) => !!a && !!b && a.y === b.y && a.m === b.m && a.d === b.d
const today = () => {
  const n = new Date()
  return { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() }
}
const shift = (p, days) => partsOf(dayValue(p.y, p.m, p.d) + days * DAY)
/** The same day months later, or the month's last when it has fewer days. */
function shiftMonth(p, months) {
  const i = p.y * 12 + p.m - 1 + months
  const y = Math.floor(i / 12)
  const m = (i % 12) + 1
  const last = partsOf(dayValue(y, m + 1, 0)).d
  return { y, m, d: Math.min(p.d, last) }
}

/** 0 for Sunday … 6 for Saturday: the browser locale's first day of the week, Monday when it doesn't say. */
function weekStart() {
  try {
    const locale = new Intl.Locale(navigator.language)
    const info = locale.getWeekInfo?.() ?? locale.weekInfo
    if (info?.firstDay) return info.firstDay % 7
  } catch {}
  return 1
}

const el = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}
const button = (className, text, label) => {
  const b = el('button', className, text)
  b.type = 'button'
  b.tabIndex = -1
  if (label) b.setAttribute('aria-label', label)
  return b
}

/**
 * A body-level popup under anchor. bounds, when given, is the scrolling box the
 * anchor shows through: while the anchor is outside it, the popup hides.
 */
export function mountPopup(className, anchor, bounds) {
  const root = el('div', className)
  document.body.append(root)
  // A press inside never takes the focus from the text box.
  root.addEventListener('mousedown', (e) => e.preventDefault())

  function place() {
    if (!anchor.isConnected) return (root.style.visibility = 'hidden')
    const r = anchor.getBoundingClientRect()
    const b = bounds?.getBoundingClientRect()
    const out = b && (r.bottom <= b.top || r.top >= b.bottom || r.right <= b.left || r.left >= b.right)
    root.style.visibility = out ? 'hidden' : ''
    const width = root.offsetWidth
    const height = root.offsetHeight
    root.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`
    const below = window.innerHeight - r.bottom - 8
    const above = r.top - 8
    const up = below < height && above > below
    root.style.top = `${up ? Math.max(8, r.top - height) : r.bottom}px`
    root.classList.toggle('above', up)
  }
  window.addEventListener('scroll', place, true)
  window.addEventListener('resize', place)
  return {
    root,
    place,
    close() {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      root.remove()
    },
  }
}

/**
 * A month calendar. onPick({ y, m, d }) when a day is clicked or Today pressed.
 * set(parts) follows typed text; move(days | { months }) moves the keyboard's
 * day, which pickActive() picks.
 */
function calendar(onPick) {
  const root = el('div', 'picker-cal')
  const first = weekStart()
  const monthTitle = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const monthShort = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' })
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' })
  const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeZone: 'UTC' })
  let selected = null
  let active = null
  let view = today()
  // 'days', or 'months' to pick a month and year.
  let mode = 'days'

  function render() {
    root.replaceChildren()
    const head = el('div', 'picker-head')
    const prev = button('picker-nav', '', mode === 'days' ? 'Previous month' : 'Previous year')
    const next = button('picker-nav', '', mode === 'days' ? 'Next month' : 'Next year')
    prev.innerHTML = icon('chevron-left')
    next.innerHTML = icon('chevron-right')
    const title = button('picker-title', mode === 'days' ? monthTitle.format(dayValue(view.y, view.m, 1)) : String(view.y))
    title.title = mode === 'days' ? 'Pick a month and year' : 'Back to the days'
    const step = mode === 'days' ? 1 : 12
    prev.addEventListener('click', () => go(shiftMonth(view, -step)))
    next.addEventListener('click', () => go(shiftMonth(view, step)))
    title.addEventListener('click', () => {
      mode = mode === 'days' ? 'months' : 'days'
      render()
    })
    head.append(prev, title, next)
    root.append(head)

    if (mode === 'months') {
      const grid = el('div', 'picker-months')
      for (let m = 1; m <= 12; m++) {
        const b = button('picker-month', monthShort.format(dayValue(2000, m, 1)))
        b.classList.toggle('selected', !!selected && selected.y === view.y && selected.m === m)
        b.addEventListener('click', () => {
          mode = 'days'
          go({ y: view.y, m, d: 1 })
        })
        grid.append(b)
      }
      root.append(grid)
      return
    }

    const grid = el('div', 'picker-days')
    grid.setAttribute('role', 'grid')
    // 2024-01-07 is a Sunday.
    for (let i = 0; i < 7; i++) grid.append(el('span', 'picker-weekday', weekday.format(dayValue(2024, 1, 7 + ((first + i) % 7)))))
    const lead = (new Date(dayValue(view.y, view.m, 1)).getUTCDay() - first + 7) % 7
    const now = today()
    // Six weeks, so the popup is as tall in every month.
    for (let i = 0; i < 42; i++) {
      const p = shift({ y: view.y, m: view.m, d: 1 }, i - lead)
      const b = button('picker-day', String(p.d))
      b.setAttribute('aria-label', full.format(dayValue(p.y, p.m, p.d)))
      b.classList.toggle('other', p.m !== view.m)
      b.classList.toggle('today', sameDay(p, now))
      b.classList.toggle('selected', sameDay(p, selected))
      b.classList.toggle('active', sameDay(p, active))
      b.addEventListener('click', () => onPick(p))
      grid.append(b)
    }
    root.append(grid)
  }

  function go(parts) {
    view = { y: parts.y, m: parts.m, d: 1 }
    render()
  }

  render()
  return {
    root,
    /** Show a day as the one in the box (null for none), on its month. */
    set(parts) {
      selected = parts
      active = null
      mode = 'days'
      if (parts) view = { ...parts, d: 1 }
      render()
    },
    /** Move the keyboard's day by days, or { months }; the first move starts on the box's day or today. */
    move(by) {
      const from = active ?? selected ?? today()
      active = !active ? from : typeof by === 'number' ? shift(from, by) : shiftMonth(from, by.months)
      mode = 'days'
      view = { ...active, d: 1 }
      render()
    },
    active: () => active,
    stop() {
      if (!active) return
      active = null
      render()
    },
  }
}

/**
 * Times every half hour, labelled by label(seconds). onPick(seconds) when one is clicked.
 * set(seconds | null) marks the slot at or before it and scrolls it into view.
 */
function timeList(label, onPick) {
  const root = el('div', 'picker-times')
  root.setAttribute('role', 'listbox')
  const items = SLOTS.map((s) => {
    const b = button('picker-time', label(s))
    b.setAttribute('role', 'option')
    b.addEventListener('click', () => onPick(s))
    root.append(b)
    return b
  })
  let active = -1
  const scrollTo = (i) => {
    const item = items[i]
    // The list's own scroll: scrollIntoView would scroll the page under the anchor too.
    if (item && root.clientHeight) root.scrollTop = item.offsetTop - (root.clientHeight - item.offsetHeight) / 2
  }
  return {
    root,
    set(sec) {
      const at = sec === null ? -1 : Math.floor(sec / 1800)
      items.forEach((b, i) => {
        b.classList.toggle('selected', i === at && SLOTS[i] === sec)
        b.classList.toggle('near', i === at && SLOTS[i] !== sec)
        b.classList.remove('active')
      })
      active = -1
      scrollTo(at >= 0 ? at : 16)
    },
    /** Move the keyboard's slot by one; the first move starts on the box's time (sec), or 8:00. */
    move(by, sec) {
      items[active]?.classList.remove('active')
      active = active >= 0 ? Math.max(0, Math.min(items.length - 1, active + by)) : sec === null ? 16 : Math.floor(sec / 1800)
      items[active].classList.add('active')
      scrollTo(active)
    },
    active: () => (active >= 0 ? SLOTS[active] : null),
    stop() {
      items[active]?.classList.remove('active')
      active = -1
    },
  }
}

/**
 * The popup for a typed text box: the pickers its type has, and a line for the
 * format or a refusal. commit() is called when a pick should save the box.
 * Returns { say(text, bad), sync(), keydown(e) → whether it took the key, close() }.
 */
export function attachPicker(input, { anchor, bounds = null, type, commit }) {
  const kind = type.type
  const popup = mountPopup('picker', anchor, bounds)
  const body = el('div', 'picker-body')
  const foot = el('div', 'picker-foot')
  const hint = el('span', 'picker-hint')
  foot.append(hint)
  popup.root.append(body, foot)

  // What the box holds now, as a day and seconds after midnight (null where it can't be read).
  const typed = () => {
    const v = types.read(input.value, type)
    if (v === null) return { day: null, sec: null }
    if (kind === 'time') return { day: null, sec: v }
    const ms = v - Math.floor(v / DAY) * DAY
    return { day: partsOf(v), sec: kind === 'datetime' ? Math.round(ms / 1000) : null }
  }
  const write = (day, sec) => {
    input.value =
      kind === 'time' ? types.formatValue(sec, type)
      : kind === 'date' ? types.formatValue(dayValue(day.y, day.m, day.d), type)
      : types.formatValue(dayValue(day.y, day.m, day.d) + (sec ?? 0) * 1000, type)
    input.dispatchEvent(new Event('input'))
  }

  const pickDay = (day) => {
    write(day, typed().sec)
    // A date & time column still wants its time; the box saves on Enter or a time pick.
    if (kind === 'date') commit()
  }
  const pickTime = (sec) => {
    write(typed().day ?? today(), sec)
    commit()
  }

  const cal = kind === 'date' || kind === 'datetime' ? calendar(pickDay) : null
  const clock = { type: 'time', clock: type.clock ?? '24', seconds: !!type.seconds }
  const times = kind === 'time' || kind === 'datetime' ? timeList((s) => types.formatValue(s, clock), pickTime) : null
  if (cal) body.append(cal.root)
  if (times) body.append(times.root)
  if (cal) {
    const now = button('picker-today', 'Today')
    now.addEventListener('click', () => pickDay(today()))
    foot.append(now)
  }

  // Beside the calendar, the list is as tall as it.
  if (cal && times) times.root.style.height = `${cal.root.offsetHeight}px`

  function sync() {
    if (!cal && !times) return popup.place()
    const { day, sec } = typed()
    cal?.set(day)
    times?.set(sec)
    popup.place()
  }
  sync()

  return {
    say(text, bad = false) {
      hint.textContent = text
      popup.root.classList.toggle('bad', bad)
      popup.place()
    },
    sync,
    /**
     * Keys for the pickers: Up and Down step into the calendar (a week at a time)
     * or the time list; then Left and Right move a day, Page Up and Page Down a
     * month (with Shift a year), and Enter picks. Other keys go to the box.
     */
    keydown(e) {
      const nav = cal ? cal.active() : times?.active()
      const step = { ArrowDown: 7, ArrowUp: -7, ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (cal) {
        if (step && (nav || Math.abs(step) === 7)) return cal.move(step), true
        if (nav && (e.key === 'PageDown' || e.key === 'PageUp'))
          return cal.move({ months: (e.key === 'PageDown' ? 1 : -1) * (e.shiftKey ? 12 : 1) }), true
        if (nav && e.key === 'Enter') return cal.stop(), pickDay(nav), true
      } else if (times) {
        if (Math.abs(step) === 7) return times.move(step > 0 ? 1 : -1, typed().sec), true
        if (nav !== null && e.key === 'Enter') return times.stop(), pickTime(nav), true
      }
      // Anything else edits the text again.
      if (e.key !== 'Shift') (cal ?? times)?.stop()
      return false
    },
    close: popup.close,
  }
}

/**
 * A text box for a typed value; see the top of this file. value is the text
 * it starts with, type the column's (types.js). save(text) is called with the
 * text to keep (in the column's format) when it changed, cancel() otherwise.
 * anchor is what the popup hangs under (the box itself by default), bounds the
 * scrolling box it shows through. Returns { input, focus() }; it removes its
 * popup once it saves or cancels.
 */
export function typedField({ value, type, save, cancel, anchor = null, bounds = null }) {
  const start = String(value ?? '')
  const input = document.createElement('input')
  input.value = start
  input.spellcheck = false
  noFill(input)
  input.name = 'cell-value'
  const format = `${types.typeLabel(type.type)} · ${types.patternOf(type)}`
  let picker = null

  let done = false
  const finish = (keep, enter = false) => {
    if (done) return
    let next = input.value
    if (keep && next !== start) {
      const result = types.normalize(next, type)
      if (result.error && enter) {
        input.classList.add('cell-invalid')
        input.title = result.error
        return picker?.say(result.error, true)
      }
      if (result.error) keep = false
      else next = result.text
    }
    done = true
    picker?.close()
    keep && next !== start ? save(next) : cancel()
  }

  input.addEventListener('input', () => {
    picker?.sync()
    if (!input.classList.contains('cell-invalid')) return
    input.classList.remove('cell-invalid')
    input.removeAttribute('title')
    picker?.say(format)
  })
  input.addEventListener('blur', () => finish(true))
  input.addEventListener('keydown', (e) => {
    if (picker?.keydown(e)) {
      e.preventDefault()
      e.stopPropagation()
    } else if (e.key === 'Enter') {
      // Kept from the table, or the range module would reopen the editor.
      e.stopPropagation()
      e.preventDefault()
      finish(true, true)
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      finish(false)
    } else if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
      e.stopPropagation()
    }
  })

  return {
    input,
    /** Focus the box with the caret at the end, and open the popup under it. */
    focus() {
      input.focus({ preventScroll: true })
      input.setSelectionRange(input.value.length, input.value.length)
      if (done || picker) return
      picker = attachPicker(input, { anchor: anchor ?? input, bounds, type, commit: () => finish(true, true) })
      picker.say(format)
    },
  }
}
