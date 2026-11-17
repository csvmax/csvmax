// Link fields between a base's tables (base mode only, loaded with BaseApp). The base file lists link pairs
// (base.js links): a column in one CSVY table and a column in another, each holding the other table's rows as
// their first-column values, one per line. The two columns say the same thing from both sides: Dune's Authors
// cell holds "Frank Herbert" exactly when Frank Herbert's Books cell holds "Dune".
//
// The hub keeps that true. For each pair it knows the links last seen on both sides (known: pairs of ids), and
// whenever a table's cells change (an edit, a paste, an undo, a row deleted or put back, a first-column value
// renamed, the file read again) it compares that table's side with known and writes the difference into the other
// side, quietly: no step in the other table's history, which saves as it always does. An undo in the table where
// the edit was made changes its cells back, so the other side follows it too: one ⌘Z for both. Rows a link edit
// created in the other table (typing a name it doesn't have) are kept on that edit's history step, and its undo
// takes them out again (CsvTable).
//
// A row deleted takes the other side's values naming it with it (and its undo puts them back). A value that names
// no row of the other table otherwise (a hand edit, a row deleted while the base wasn't open) is an orphan: it stays
// in its cell, struck through, and links nothing. Duplicate first-column values are one id: a link to it goes to the
// first such row. When a pair is first seen with both tables open, the links either side has are united.

import { linkValues, joinLinks } from './chips.js'
import { kindOf, ROLLUP_NUMBERS } from './types.js'
import { summaryOf } from './summary.js'

const SEP = '\u0001'

/**
 * A base's link hub. base: { tables() → [{ name }], links() → [[{ table, field }, { table, field }]] (the base
 * file's), open(table name, row, onTop) }. Each table's App attaches its CsvTable's link API once its grid is built
 * and its file settled (see CsvTable linkApi), and BaseApp's contextOf gives each table what it needs of this.
 */
export function createHub(base) {
  // Table name → its CsvTable's link API.
  const apis = new Map()
  // Pair key → { known: Set of `${aId}${SEP}${bId}` | null } across re-renders.
  const states = new Map()
  // Table name → WeakMap(row → its id when last synced): a first-column value renamed in place.
  const lastIds = new Map()
  let syncing = 0
  // Table name → its ids as a Set, for chips asking whether their row exists; dropped when the table changes.
  const idSets = new Map()
  // Table name → its ids as last synced, joined: rows added, deleted or renamed change what other tables' cells name.
  const sigs = new Map()

  const pairKey = ([a, b]) => [a.table, a.field, b.table, b.field].join(SEP)
  const stateOf = (pair) => {
    const k = pairKey(pair)
    if (!states.has(k)) states.set(k, { known: null })
    return states.get(k)
  }
  const ready = (name) => !!apis.get(name)?.ready()

  /** The base's pairs whose two tables are open, CSVY and have both columns. */
  function active() {
    const names = new Set(base.tables().map((t) => t.name))
    return base.links().filter(([a, b]) => names.has(a.table) && names.has(b.table) && [a, b].every((s) => apis.get(s.table)?.has(s.field)))
  }
  /** This table's link columns: [{ field (its column), table, other (column there) }]. */
  function linksOf(name) {
    const out = []
    for (const [a, b] of base.links()) {
      if (a.table === name) out.push({ field: a.field, table: b.table, other: b.field })
      if (b.table === name) out.push({ field: b.field, table: a.table, other: a.field })
    }
    return out
  }

  /** id → [rows] of a table, in file order. */
  function index(api) {
    const map = new Map()
    for (const row of api.rows()) {
      const id = api.idOf(row)
      if (!id) continue
      if (!map.has(id)) map.set(id, [])
      map.get(id).push(row)
    }
    return map
  }
  /** One side's links as `${thisId}${SEP}${otherId}` for its rows' values that name a row there. */
  function sideOf(api, field, otherIds) {
    const out = new Set()
    for (const row of api.rows()) {
      const id = api.idOf(row)
      if (!id) continue
      for (const v of linkValues(api.text(row, field))) if (otherIds.has(v)) out.add(id + SEP + v)
    }
    return out
  }
  const flip = (set) => new Set([...set].map((p) => p.split(SEP).reverse().join(SEP)))

  /** Add (or take out) the value v in the cells of rows. Returns whether anything was written. */
  function put(api, rows, field, v, add) {
    let wrote = false
    for (const row of rows) {
      const values = linkValues(api.text(row, field))
      const has = values.includes(v)
      if (add === has) continue
      api.write(row, field, joinLinks(add ? [...values, v] : values.filter((x) => x !== v)))
      wrote = true
      // A link goes to the first row with that id.
      if (add) break
    }
    return wrote
  }
  /** Make side's cells say pairs (oriented this side → other): what it lacks is added, what it has more goes. */
  function writeSide(api, field, ids, have, want) {
    let wrote = false
    for (const p of want) if (!have.has(p)) {
      const [s, v] = p.split(SEP)
      wrote = put(api, ids.get(s) ?? [], field, v, true) || wrote
    }
    for (const p of have) if (!want.has(p)) {
      const [s, v] = p.split(SEP)
      wrote = put(api, ids.get(s) ?? [], field, v, false) || wrote
    }
    return wrote
  }

  /** A table's first-column values that changed in place since its last sync: [[from, to]]. */
  function renames(name, api) {
    let seen = lastIds.get(name)
    if (!seen) lastIds.set(name, (seen = new WeakMap()))
    const out = []
    const now = new Set()
    for (const row of api.rows()) {
      const id = api.idOf(row)
      now.add(id)
      const was = seen.get(row)
      if (was !== undefined && was !== id && was && id) out.push([was, id])
      seen.set(row, id)
    }
    // A value another row still has isn't renamed: that row keeps its links.
    return out.filter(([from]) => !now.has(from))
  }

  /**
   * After a table's cells changed: every pair it is in brings the other side up to it. Returns the tables written
   * to, which then save and refresh (done()).
   */
  function sync(name) {
    const api = apis.get(name)
    idSets.clear()
    if (!api?.ready() || syncing > 4) return
    syncing++
    const touched = new Set()
    try {
      const moved = renames(name, api)
      for (const pair of active()) {
        const here = pair.findIndex((s) => s.table === name)
        if (here < 0) continue
        const mine = pair[here]
        const theirs = pair[1 - here]
        const other = apis.get(theirs.table)
        const state = stateOf(pair)
        const orient = (set) => (here === 0 ? set : flip(set))
        // The other table isn't built yet: known stays, and this side's changes go over when it attaches.
        if (!other.ready()) continue
        const otherIds = index(other)
        const myIds = index(api)
        // A first-column value renamed here: the other side's cells name it anew, in place.
        if (state.known && moved.length) {
          const known = orient(state.known)
          for (const [from, to] of moved) {
            for (const row of other.rows()) {
              const values = linkValues(other.text(row, theirs.field))
              if (!values.includes(from)) continue
              other.write(row, theirs.field, joinLinks([...new Set(values.map((v) => (v === from ? to : v)))]))
              touched.add(theirs.table)
            }
            for (const p of [...known]) {
              const [s, v] = p.split(SEP)
              if (s === from) known.delete(p), known.add(to + SEP + v)
            }
          }
          state.known = orient(known)
        }
        const mineNow = sideOf(api, mine.field, otherIds)
        // Rows deleted here since: the other side's values naming them go too (they'd be orphans otherwise).
        const gone = new Set()
        if (state.known) for (const p of orient(state.known)) {
          const id = p.split(SEP)[0]
          if (!myIds.has(id)) gone.add(id)
        }
        const theirsNow = flip(sideOf(other, theirs.field, gone.size ? new Set([...myIds.keys(), ...gone]) : myIds))
        if (!state.known) {
          // First seen with both tables open: the links either side has, on both sides.
          const want = new Set([...mineNow, ...theirsNow])
          if (writeSide(api, mine.field, myIds, mineNow, want)) touched.add(name)
          if (writeSide(other, theirs.field, otherIds, flip(theirsNow), flip(want))) touched.add(theirs.table)
          state.known = orient(want)
          continue
        }
        // What changed here since known goes to the other side.
        const known = orient(state.known)
        const want = new Set(theirsNow)
        for (const p of mineNow) if (!known.has(p)) want.add(p)
        for (const p of known) if (!mineNow.has(p)) want.delete(p)
        if (writeSide(other, theirs.field, otherIds, flip(theirsNow), flip(want))) touched.add(theirs.table)
        state.known = orient(mineNow)
      }
    } finally {
      syncing--
    }
    // Rows added, deleted or renamed here: a value elsewhere that was an orphan may name one now (or the other way
    // round), so tables linking here show their chips again and bring this side up to theirs.
    const sig = [...index(api).keys()].join(SEP)
    const idsChanged = sigs.has(name) && sigs.get(name) !== sig
    sigs.set(name, sig)
    if (idsChanged)
      for (const l of linksOf(name)) {
        const o = apis.get(l.table)
        if (!o?.ready()) continue
        o.setLinks(linksOf(l.table))
        if (!touched.has(l.table)) sync(l.table)
      }
    idSets.clear()
    for (const t of touched) if (t !== name) apis.get(t)?.done()
    if (touched.has(name)) api.done()
    // Lookups and rollups through a link to a table that changed are worked out again.
    for (const [n, a] of apis) if (n === name || touched.has(n) || linksOf(n).some((l) => l.table === name || touched.has(l.table))) a.recompute()
    return touched
  }

  return {
    linksOf,
    /** A table's App: its grid is built and its file settled (or read again). */
    attach(name, api) {
      apis.set(name, api)
      idSets.delete(name)
      api.setLinks(linksOf(name))
      sync(name)
      // Pairs waiting for this table, now both open: their chips can tell orphans now too.
      for (const [n, a] of apis)
        if (n !== name && linksOf(n).some((l) => l.table === name)) {
          if (a.ready()) a.setLinks(linksOf(n))
          sync(n)
        }
    },
    detach(name, api) {
      if (apis.get(name) === api) apis.delete(name)
    },
    /** A table's cells changed. */
    changed: (name) => sync(name),
    /** The table name's API, while it is attached. */
    api: (name) => apis.get(name) ?? null,
    ready,
    /** The other table's ids, in file order, each once: what a link cell can name. */
    ids(name) {
      const api = apis.get(name)
      return api?.ready() ? [...index(api).keys()] : []
    },
    /** Whether the table has a row named id. */
    exists(name, id) {
      const api = apis.get(name)
      if (!api?.ready()) return false
      if (!idSets.has(name)) idSets.set(name, new Set(index(api).keys()))
      return idSets.get(name).has(id)
    },
    /** A table's cells changed and its sync waits (a burst of edits): what exists there is read again. */
    forget: (name) => idSets.delete(name),
    /**
     * Rows for values the table doesn't have yet, created at its end (first column the value), quietly: what a link
     * edit about to name them created, for its history step. [{ table, id, row }]
     */
    ensure(name, values) {
      const api = apis.get(name)
      if (!api?.ready()) return []
      const have = new Set(index(api).keys())
      const out = []
      for (const v of values) {
        if (have.has(v)) continue
        have.add(v)
        out.push({ table: name, id: v, row: api.add(v) })
      }
      if (out.length) {
        api.done()
        sync(name)
      }
      return out
    },
    /** Created rows taken out again (an undo): those still there, unless something else was written in them. */
    unmake(created) {
      const byTable = new Map()
      for (const c of created) {
        const api = apis.get(c.table)
        if (!api?.ready() || !api.rows().includes(c.row)) continue
        api.remove(c.row)
        byTable.set(c.table, api)
      }
      for (const [n, api] of byTable) {
        api.done()
        sync(n)
      }
    },
    /** Created rows made again (a redo): the ones gone get new rows, which created then holds. */
    remake(created) {
      const byTable = new Map()
      for (const c of created) {
        const api = apis.get(c.table)
        if (!api?.ready() || api.rows().includes(c.row) || api.rows().some((r) => api.idOf(r) === c.id)) continue
        c.row = api.add(c.id)
        byTable.set(c.table, api)
      }
      for (const [n, api] of byTable) {
        api.done()
        sync(n)
      }
    },
    /**
     * A lookup's or rollup's result for a row whose link cell (def.link, a column of table name) is text: def is
     * { kind: 'lookup' | 'rollup', link, field, fn }. A lookup is the linked rows' cells in field as they show, joined
     * with commas; a rollup is fn over them: count, sum, average, min, max (numbers, read as the column reads them) or
     * list (the cells joined with commas). { error, message } when it can't be worked out.
     */
    compute(name, def, text) {
      const link = linksOf(name).find((l) => l.field === def.link)
      if (!link) return { error: '#REF!', message: `“${def.link}” isn’t a link column` }
      const api = apis.get(link.table)
      if (!api?.ready()) return { error: '#LINK!', message: `${link.table} isn’t open yet` }
      const map = index(api)
      const rows = linkValues(text).map((id) => map.get(id)?.[0]).filter(Boolean)
      if (def.kind === 'rollup' && def.fn === 'count') return rows.length
      if (!api.has(def.field)) return { error: '#REF!', message: `${link.table} has no column “${def.field}”` }
      const texts = () => rows.map((r) => api.text(r, def.field)).filter((t) => t.trim())
      if (def.kind === 'lookup' || def.fn === 'list') return texts().join(', ')
      const values = rows.map((r) => api.value(r, def.field)).filter((v) => typeof v === 'number' && Number.isFinite(v))
      if (def.fn === 'sum') return values.reduce((a, b) => a + b, 0)
      if (!values.length) return ''
      if (def.fn === 'average') return values.reduce((a, b) => a + b, 0) / values.length
      return def.fn === 'min' ? Math.min(...values) : Math.max(...values)
    },
    /**
     * The format a rollup's numbers show in: the rolled-up column's value type, for the functions the summary row
     * offers that column (summary.js): min and max of any, sum and average of amounts and durations. Its numbers are
     * that column's values (a date's time, a duration's seconds). Null for plain numbers.
     */
    formatOf(name, def) {
      if (def.kind !== 'rollup' || !ROLLUP_NUMBERS.includes(def.fn)) return null
      const link = linksOf(name).find((l) => l.field === def.link)
      const type = (link && apis.get(link.table)?.typeOf(def.field)) || null
      return type && summaryOf(def.fn).kinds.includes(kindOf(type)) ? type : null
    },
    /** Open a linked row's popup: on top of the stack from a popup, a fresh stack from a table cell. */
    open(name, id, onTop) {
      const api = apis.get(name)
      const row = api?.ready() && api.rows().find((r) => api.idOf(r) === id)
      if (row) base.open(name, row, onTop)
      return !!row
    },
    /**
     * The base's links changed (a pair made, taken out, put back; the base file read again): each table's link
     * columns follow them, and pairs new here start by uniting both sides.
     */
    relink() {
      const keys = new Set(base.links().map(pairKey))
      for (const k of [...states.keys()]) if (!keys.has(k)) states.delete(k)
      for (const [n, api] of apis) if (api.ready()) api.setLinks(linksOf(n))
      for (const n of [...apis.keys()]) sync(n)
    },
    /** A table renamed in Edit details: its App stays attached under the new name. */
    rename(from, to) {
      for (const map of [apis, lastIds]) if (map.has(from)) map.set(to, map.get(from)), map.delete(from)
      idSets.clear()
    },
  }
}
