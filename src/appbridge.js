// The csvmax side of a base's apps' bridge (apps.js has the app's side, public/apps-guide.md the API): each call an app
// makes, answered from the base's tables, and their changes sent to the apps as events, a few at a time. An app with
// edits: true (and a key that can write) also changes cells and adds and deletes rows (update, addRow, deleteRow), each
// one step in that table's history (CsvTable appEdit); ⌘Z pressed in its frame undoes in the table it last changed.
// The SQL engine (sql.js) loads with the first call that needs it.
import { columnNames } from './csv.js'
import { isCsvy } from './server.js'
import { PROTOCOL } from './apps.js'

const sqlLib = () => import('./sql.js')

// A table's changes reach the apps at most this often, the last one this long after it (a burst of edits is one event).
const WAIT = 250
const MAX_WAIT = 1000

/**
 * The bridge for a base. base: { tables: () → [{ id, name, path }], app: (id) → a table's App, grid: (table) →
 * resolves once its grid is built (or gives up), openRow: (table, row), readOnly: () → why no app may edit (a
 * read-only key, the demo) or '', undo: (table, redo) }.
 */
export function createBridge(base) {
  const frames = new Set()

  function tableNamed(name) {
    if (typeof name !== 'string') throw new Error('Name a table: this app is in the header, not a view of one (csvmax.context.table is null).')
    const t = base.tables().find((x) => x.name === name)
    if (!t) throw new Error(`There is no table ${JSON.stringify(name)} in this base. Tables: ${base.tables().map((x) => x.name).join(', ') || 'none'}.`)
    if (!isCsvy(t.path)) throw new Error(`${t.path} isn’t a CSVY file: bases hold CSVY files.`)
    const app = base.app(t.id)
    if (!app) throw new Error(`${name} is still opening.`)
    return { t, app }
  }

  /**
   * A table's rows: { table, view, columns, rows, ids, keys }, names made unique as queries have them, values typed or
   * text. keys (each row's, for edits) come from its grid: an app that edits waits for it, view or not.
   */
  async function rows({ table, view = true, values = true }, f = null) {
    const { t, app } = tableNamed(table)
    if (view || f?.editProblem() === '') await base.grid(t)
    const data = app.appRows(!!view)
    const names = columnNames(data.columns.map((c) => c.name))
    const columns = data.columns.map((c, i) => ({ ...c, name: names[i] }))
    const out = values ? (await sqlLib()).records(names, data.rows, data.types).map((r) => names.map((n) => r[n])) : data.rows
    return { table: t.name, view: data.view, columns, rows: out, ids: data.ids, keys: data.keys }
  }

  /** One row as rows({ view: false }) gives it: { columns: names, values, id, key }, or null. */
  async function rowOf(table, id) {
    const r = await rows({ table, view: false })
    const i = r.ids.indexOf(id)
    return i < 0 ? null : { columns: r.columns.map((c) => c.name), values: r.rows[i], id, key: r.keys?.[i] ?? null }
  }

  /** An app's edit to a table (op for its App's appEdit): the row afterwards (rowOf), or true for a delete. */
  async function edit(f, table, op) {
    const why = f.editProblem()
    if (why) throw new Error(why)
    const { t, app } = tableNamed(table)
    await base.grid(t)
    let id
    try {
      id = await app.appEdit(op)
    } catch (e) {
      throw new Error(`${t.name}: ${e.message}. Nothing was changed.`)
    }
    f.lastTable = t.name
    if (id === null) return true
    // Formula columns are worked out right after an edit (CsvTable recompute): the row as it is then.
    await new Promise((r) => setTimeout(r))
    return rowOf(t.name, id)
  }

  const METHODS = {
    /** The base's tables, each with its columns (as its view has them, hidden ones marked). */
    async tables() {
      const out = []
      for (const t of base.tables().filter((x) => isCsvy(x.path))) {
        try {
          const { columns } = base.app(t.id).appRows(false, false)
          const names = columnNames(columns.map((c) => c.name))
          out.push({ name: t.name, columns: columns.map((c, i) => ({ ...c, name: names[i] })) })
        } catch {
          out.push({ name: t.name, columns: [], error: true })
        }
      }
      return out
    },
    rows: (args, f) => rows(args, f),
    /** Write values ({ column: value }) into a row (id and key, from rows). */
    update: ({ table, id, key, values }, f) => edit(f, table, { kind: 'update', id, key, values }),
    /** A row at the end of the file, with values in it. */
    addRow: ({ table, values }, f) => edit(f, table, { kind: 'add', values }),
    /** Delete a row (id and key, from rows). */
    deleteRow: ({ table, id, key }, f) => edit(f, table, { kind: 'delete', id, key }),
    /** A query over the base's tables, by their names, as the base's SQL reports run it: no server files. */
    async sql({ query }) {
      if (typeof query !== 'string') throw new Error('csvmax.sql takes a query, as text.')
      const { records, run, tableNames } = await sqlLib()
      const named = tableNames(query)
      const all = base.tables().filter((t) => isCsvy(t.path))
      const tables = all
        .filter((t) => named.includes(t.name))
        .map((t) => {
          const { columns, rows: list, types } = base.app(t.id).sqlSource()
          const names = columnNames(columns)
          return { table: t.name, names, rows: records(names, list, types) }
        })
      const res = run(query, [], [...new Set(tables.flatMap((t) => t.names))], tables, { data: false, known: all.map((t) => t.name) })
      return { columns: res.columns, rows: res.rows }
    },
    /** Open a row (an id from rows) in csvmax's row popup, or its window on a desktop. */
    async openRow({ table, id }) {
      const { t, app } = tableNamed(table)
      if (!Number.isInteger(id)) throw new Error('csvmax.openRow takes a row from csvmax.rows (or its $id).')
      await base.grid(t)
      const row = app.rowAt(id)
      if (!row) throw new Error(`${table} has no row ${id} now: read its rows again.`)
      base.openRow(t, row)
      return true
    },
  }

  return {
    /**
     * A frame joins: send(message) posts to it, shown() says whether it is seen, table() is its context's table (''
     * for none), editProblem() why it may not edit, or ''. Events for it wait while it is hidden and go once it shows
     * (flush). Returns { call, undo, leave, flush }.
     */
    join(send, shown, { table = () => '', editProblem = () => 'This app can’t edit data.' } = {}) {
      const f = { send, shown, table, editProblem: () => base.readOnly() || editProblem(), lastTable: '', pending: new Map(), timer: null, first: 0 }
      frames.add(f)
      return {
        /** An app's call: its answer, or a throw with the message the app gets. */
        async call(method, args) {
          if (!Object.prototype.hasOwnProperty.call(METHODS, method))
            throw new Error(`csvmax has no ${JSON.stringify(method)} (protocol ${PROTOCOL}: tables, rows, sql, openRow, update, addRow, deleteRow).`)
          return METHODS[method](args ?? {}, f)
        },
        /** ⌘Z (or redo) pressed in the app: in the table it last changed, else the one it shows. */
        undo(redo) {
          const name = f.lastTable || f.table()
          const t = name && base.tables().find((x) => x.name === name)
          if (t) base.undo(t, redo)
        },
        leave() {
          clearTimeout(f.timer)
          frames.delete(f)
        },
        flush: () => flush(f),
      }
    },
    /** A table changed: kind 'data' (its rows) or 'view' (what its view shows). */
    touched(table, kind) {
      for (const f of frames) {
        const was = f.pending.get(table) ?? { table, data: false, view: false }
        f.pending.set(table, { ...was, [kind]: true })
        schedule(f)
      }
    },
    /**
     * One row of a table as rows() gives it, for an app a Button field opens (its csvmax.context.row): { columns: the
     * names, values: typed as rows() has them, id: its $id, key: for its edits }, or null when the table has no such row.
     */
    row: rowOf,
    /** Why no app may edit now ('' when one with edits: true may). */
    readOnly: () => base.readOnly(),
    /** Every frame hears ev (the theme) now. */
    broadcast(event, detail) {
      for (const f of frames) f.send({ type: 'event', event, detail })
    },
  }

  function schedule(f) {
    if (!f.shown()) return
    f.first ||= Date.now()
    clearTimeout(f.timer)
    f.timer = setTimeout(() => flush(f), Math.max(0, Math.min(WAIT, f.first + MAX_WAIT - Date.now())))
  }
  function flush(f) {
    clearTimeout(f.timer)
    f.first = 0
    if (!f.shown()) return
    for (const detail of f.pending.values()) f.send({ type: 'event', event: 'change', detail })
    f.pending.clear()
  }
}

