// The csvmax side of a base's apps' bridge (apps.js has the app's side, public/apps-guide.md the API): each call an app
// makes, answered from the base's tables, and their changes sent to the apps as events, a few at a time. Read-only:
// no call changes anything. The SQL engine (sql.js) loads with the first call that needs it.
import { columnNames } from './csv.js'
import { isCsvy } from './server.js'
import { PROTOCOL } from './apps.js'

const sqlLib = () => import('./sql.js')

// A table's changes reach the apps at most this often, the last one this long after it (a burst of edits is one event).
const WAIT = 250
const MAX_WAIT = 1000

/**
 * The bridge for a base. base: { tables: () → [{ id, name, path }], app: (id) → a table's App, grid: (table) →
 * resolves once its grid is built (or gives up), openRow: (table, row) }.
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

  /** A table's rows: { table, view, columns, rows, ids }, names made unique as queries have them, values typed or text. */
  async function rows({ table, view = true, values = true }) {
    const { t, app } = tableNamed(table)
    if (view) await base.grid(t)
    const data = app.appRows(!!view)
    const names = columnNames(data.columns.map((c) => c.name))
    const columns = data.columns.map((c, i) => ({ ...c, name: names[i] }))
    const out = values ? (await sqlLib()).records(names, data.rows, data.types).map((r) => names.map((n) => r[n])) : data.rows
    return { table: t.name, view: data.view, columns, rows: out, ids: data.ids }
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
    rows,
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
     * A frame joins: send(message) posts to it, shown() says whether it is seen. Events for it wait while it is
     * hidden and go once it shows (flush). Returns { call, leave, flush }.
     */
    join(send, shown) {
      const f = { send, shown, pending: new Map(), timer: null, first: 0 }
      frames.add(f)
      return {
        /** An app's call: its answer, or a throw with the message the app gets. */
        async call(method, args) {
          if (!Object.prototype.hasOwnProperty.call(METHODS, method)) throw new Error(`csvmax has no ${JSON.stringify(method)} (protocol ${PROTOCOL}: tables, rows, sql, openRow).`)
          return METHODS[method](args ?? {})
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
     * names, values: typed as rows() has them, id: its $id }, or null when the table has no such row.
     */
    async row(table, id) {
      const r = await rows({ table, view: false })
      const i = r.ids.indexOf(id)
      return i < 0 ? null : { columns: r.columns.map((c) => c.name), values: r.rows[i], id }
    },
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

