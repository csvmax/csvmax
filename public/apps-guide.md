# How to build a csvmax app

A csvmax **app** is one HTML file that shows the tables of a csvmax **base**:
a chart, a dashboard, a kanban board, a calendar, a map, a printable list.
csvmax runs it in a sandboxed frame and hands it the tables' data through a
small JavaScript object, `csvmax`, that is already defined when the app's own
scripts run.

An app has one of three places, set by its entry in the base file:

- **Base-level** (no `viewOf`): a button in the base's header, left of Full
  screen, that shows the app in place of the table (on the base's desktop, an
  icon before the tables' and a window). It isn't tied to one table: it names
  the tables it reads.
- **A view of tables** (`viewOf: [Orders]`, one table or several): a view in
  each of those tables' view switchers, next to Table, Gallery and Text, shown
  in place of the table's grid. csvmax tells it which table it is showing in
  `csvmax.context.table`, so one app can serve several tables (a kanban board
  for any table with a Status column).
- **On demand** (`onDemand: true`): shown nowhere on its own. A table's
  **Button** column with the action Open app opens it for one row, in a popup
  over the page (a window on the base's desktop). csvmax tells it the table,
  the button's parameter and the row: `csvmax.context.table`,
  `csvmax.context.param` and `csvmax.context.row`. Each row's button opens its
  own popup, so several can be open at once; pressing the same row's button
  again brings its popup back to the front. Typical uses: an order card, a
  printable label, a map of one address, a detail view of one record.

This guide is for people and for AI agents. It is the text csvmax copies
with **Copy prompt for AI** (the base's menu → Edit details… → Apps), and it is
published at
<https://csvmax.com/app/apps-guide.md>.

Apps are **read-only** for now (protocol version 3): an app can read the
tables, run SQL over them, follow their changes and open a row in csvmax, but
it can't change anything. Editing from apps comes later.

## The file and where it goes

- An app is a file named `<Name>.app.html` on the same file server as the base
  (any folder; next to the base file is usual), for example
  `sales/Sales chart.app.html`.
- It is a complete HTML page: `<!doctype html>`, `<html>`, `<head>`, `<body>`,
  inline `<style>` and `<script>`. Everything it needs is in the file, apart
  from libraries loaded from the CDNs listed below.
- The base file (`<Name>.base.yaml`) lists its apps under `apps:`, in the
  order their buttons, views and icons show:

  ```yaml
  name: Sales
  tables:
    - name: Orders
      path: sales/orders.csvy
    - name: Customers
      path: sales/customers.csvy
  apps:
    - name: Sales chart            # its button's tooltip and window's title
      path: sales/Sales chart.app.html
      icon: chart-pie              # optional: any Lucide icon name (lucide.dev/icons)
    - sales/Board.app.html         # a path alone is named after its file (Board)
    - name: Kanban                 # a view of tables: in their view switchers
      path: sales/Kanban.app.html
      icon: kanban
      viewOf: [Orders, Customers]  # table names as in tables:; one name alone works too
  - name: Order card             # on demand: opened only by Button columns
    path: sales/Order card.app.html
    onDemand: true               # viewOf is left out then
  ```

  Paths are full paths from the server's root and must end in `.app.html`.
  Without `viewOf` or `onDemand` (or when `viewOf` names none of the base's
  tables) an app is base-level. `onDemand: true` wins over `viewOf`. A view's name is its label in the view switcher, so it can't be
  Table, Gallery or Text. Renaming a table in csvmax renames it in `viewOf`.
  `edits: true` on an entry is reserved for the editing API to come; it
  changes nothing yet.
- **In csvmax**: the base's menu → **Edit details…** → **Apps**: each app's
  name, icon and place (In the header, View of tables with the tables
  picked, or On demand), its order (the arrows), **Edit HTML…**, **New app…** (a name and the
  HTML; its file is written next to the base file) and × to take it out of the
  base (the file stays on the server). Nothing is written until Save.
- **As an agent writing files directly** (Highland's MCP `write_file` /
  `edit_file`, or the file server's `POST`): write the `.app.html` file, then
  add its entry to the base file's `apps:` list (keep the rest of the base
  file as it is; csvmax keeps keys it doesn't know). Read the tables' columns
  first (`table_metadata`, `base_metadata` on Highland, or the CSVY front
  matter) so the app uses real table and column names. csvmax picks up the
  change when its tab gets the focus back.
- **Encrypted bases** (`<Name>.base.enc`) keep their apps inside the encrypted
  file, never as plain files on the server. An agent can't add one (the file
  is encrypted in the browser and any change to it breaks it): make the app in
  csvmax, Edit details… → Apps → New app…, and paste the HTML there.

## The sandbox

The app runs in a frame with `sandbox="allow-scripts"` (its own opaque origin)
and a Content Security Policy csvmax puts at the top of the page. It can't
reach csvmax's page, storage, server or passphrase, and it can't send data
anywhere.

- **No network**: `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`,
  `navigator.sendBeacon` and WebRTC fail. Images, video and audio only load
  from `data:` and `blob:` URLs the app makes itself (a `<canvas>`, an SVG, a
  `Blob`); an `<img src="https://…">` doesn't load.
- **Scripts, styles and fonts only from these CDNs**:
  `https://cdn.jsdelivr.net`, `https://unpkg.com`,
  `https://cdnjs.cloudflare.com`, plus Google Fonts for fonts
  (`https://fonts.googleapis.com` and `https://fonts.gstatic.com`). Inline
  `<script>` and `<style>` work; so does `eval` (template compilers). Pin
  versions: `https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js`.
- **No** forms that submit, links that navigate (the app's frame can't go
  anywhere), `window.open`, nested frames, workers, `alert` / `confirm` /
  `prompt`, cookies, `localStorage`, `sessionStorage` or IndexedDB (accessing
  them throws: wrap in `try` if a library touches them). Keep state in
  memory; it is gone when the base closes.
- The app fills its tab or window, which can be resized at any time: lay it
  out for `height: 100%` (or `100vh`) and any width, and redraw on resize when
  a library needs it.

## The `csvmax` object

Defined before the app's first script; every method returns a Promise.

```js
csvmax.version      // 3, the protocol version
csvmax.app          // { name }: this app's name
csvmax.base         // { name }: the base's name
csvmax.theme        // { mode: 'light' | 'dark', colors: { bg, surface, ink, … } }
csvmax.context      // { table, param, row }: see below
csvmax.canEdit      // false (read-only for now)

await csvmax.tables()                    // the base's tables and their columns
await csvmax.rows()                      // in a view: the rows of csvmax.context.table
await csvmax.rows('Orders')              // a table's rows as its view shows them
await csvmax.rows('Orders', { view: false })   // every row, in file order, every column
await csvmax.rows('Orders', { values: false }) // cells as their text instead of values
await csvmax.sql('SELECT [Region], SUM([Total]) AS amount FROM [Orders] GROUP BY [Region]')
await csvmax.openRow('Orders', row)      // open a row in csvmax (a row from rows(), or its $id)
await csvmax.openRow(row)                // in a view: a row of csvmax.context.table
csvmax.on('change', ({ table, data, view }) => redraw())   // a table changed
csvmax.on('theme', (theme) => restyle(theme))              // light / dark switched
csvmax.off('change', fn)                 // or call the function on() returned
```

### `csvmax.context`

`{ table, param, row }`.

- **`table`**: in a view of tables, the name of the table it is showing now (the
  same app shown for another table is another frame, with that table's name);
  in an app a Button opened, the table of that Button's row; `null` for a
  base-level app.
- **`param`**: in an app a Button opened, the Button's parameter, as text: the
  result of its parameter formula, or by default the table's name and the
  row's first cell (`"Orders: 1042"`). `null` otherwise.
- **`row`**: in an app a Button opened, that row as `csvmax.rows()` gives a row
  (`values: true`, every column, hidden ones and formula columns too: an
  object keyed by column name, with its `$id`), as it was when the button was
  pressed. `null` otherwise. Read it again with `csvmax.rows({ view: false })`
  and its `$id` after a `change` event if the app must follow edits; open it in
  csvmax with `csvmax.openRow(csvmax.context.row)`.

Without a table name, `rows()`, `rows({ view:
false })` and `openRow(row)` read this table (a base-level app gets an error:
it has to name one). Listen to `change` events for this table:
`csvmax.on('change', (e) => e.table === csvmax.context.table && draw())`.

Protocol 1 (before views) had no `context`, protocol 2 no `param` and `row`:
apps written for them still work.

A Button column's own cells (type `button`) hold its target as text: the URL
an Open URL button opens, or the parameter an Open app button gives.

### `csvmax.tables()`

`[{ name, columns: [{ name, type, settings, hidden }] }]`, one per table (CSVY
tables only), in the base's order. `type` is the column's csvmax type:
`text`, `longtext`, `markdown`, `url`, `email`, `chips`, `serverpath`,
`number`, `currency`, `percent`, `autonumber`, `date`, `datetime`, `time`,
`duration`, `formula`, `button`, `link`, `lookup` or `rollup`. `settings` is the type's
settings as the CSVY file has them (a date's `pattern`, a currency's `symbol`,
a Chips column's `multi` and `options` with their colors…), or `null` for
plain Text. `hidden`: the column is hidden in the table's view.

### `csvmax.rows(table, { view = true, values = true })`

`table` can be left out in a view of tables (`rows()`, `rows({ view: false })`):
it is `csvmax.context.table` then.

Resolves to `{ table, view, columns, rows }`.

- **`view: true`** (the default): the rows as the table's view shows them in
  csvmax now: its filters applied, in its sort order, only its visible
  columns, formula, lookup and rollup columns included. The answer's `view` is
  `false` when the table has no view to give (it is open in its Text tab):
  then it is every row, as with `view: false`.
- **`view: false`**: every row in file order and every column, hidden ones
  too.
- **`values: true`** (the default): typed cells are values, as csvmax's SQL
  reports read them: Number, Currency and Percent are numbers (`$1,234.50` is
  `1234.5`, `12.5%` is `12.5`), dates are text `'YYYY-MM-DD'` (date & time
  `'YYYY-MM-DD HH:mm:ss'`), times `'HH:mm:ss'`, durations a number of seconds;
  a blank or unreadable typed cell is `null`. Text columns (and Long text,
  Markdown, URL, Email, Chips, Server path, Link) are their text, number-like
  text as a number; a multi-select Chips cell is its values joined by commas
  (`'a, b'`).
- **`values: false`**: every cell is its text exactly as written in the file
  (formula cells as they show).
- `columns` is as in `tables()`, for the columns returned. `rows` is a list of
  objects keyed by column name (`row['Unit price']`). Names are trimmed; a blank one is
  `Column 3` (by its place), and a repeated one gets ` 2`, ` 3`… after it, as
  in SQL. Each row object also has a
  `$id` (not enumerable: `Object.keys` and `JSON.stringify` leave it out), its
  place in the file, for `openRow`; it changes when rows are added, deleted or
  moved, so read the rows again after a `change` event.

### `csvmax.sql(query)`

Runs a read-only query with the same engine as the base's SQL reports
(AlaSQL, <https://alasql.org>): `{ columns: [name…], rows: [{…}] }`. Name the
base's tables in square brackets by their names (`[Orders]`) and columns in
brackets too (`[Unit price]`); names are case-sensitive. Only `SELECT` runs
(with `WITH`, `JOIN`, `UNION`, subqueries, `GROUP BY`, `ORDER BY`, `LIMIT`);
no JavaScript in queries, variables, or server files. Each table is its whole
file (every row, unsaved edits and formula columns too), typed as with
`values: true` above; the view's filters don't apply. A bad query rejects with
the message an SQL report would show. A name that is also an AlaSQL keyword
(`Total`, `Value`, `Count`, `Date`…) has to be in brackets everywhere, an alias
too: `SUM([Total]) AS [total]`, or pick another alias (`AS amount`).

### `csvmax.openRow(table, row)`

Opens the row in csvmax's own row popup (a row window on a desktop), over the
app. `row` is a row object from `csvmax.rows` (or its `$id`). Rejects when the
row isn't there any more.

### Events

- **`change`** `{ table, data, view }`: the table named changed. `data` is
  `true` when its cells or rows changed, `view` when what its view shows may
  have (filters, sort, hidden columns, and edits too). Read what you show again
  and redraw. Events are throttled: a burst of changes to a table is one event,
  sent a quarter second after the last of them (and at least once a second
  while they go on); an app that isn't shown (another table or view, a minimized window) gets them once it shows
  again. A table that is still loading when the app starts sends a `change`
  when it has loaded, so an app that redraws on `change` needs no retries.
- **`theme`**: the user switched light / dark (or the base's background
  changed): the new `csvmax.theme`.

### Theme

`csvmax.theme.colors` has csvmax's colors now: `bg` (page), `surface`
(panels, cells), `ink` (text), `muted`, `muted2` (secondary text), `line`
(light rules), `edge` (strong borders), `hover`, `sel` (selection), `fill`,
`fillInk` (a filled button and its text), `red`, `blue`, `yellow`. The same
are CSS variables in the app's page, `--csvmax-bg`, `--csvmax-surface`,
`--csvmax-ink`, `--csvmax-muted`, `--csvmax-muted2`, `--csvmax-line`,
`--csvmax-edge`, `--csvmax-hover`, `--csvmax-sel`, `--csvmax-fill`,
`--csvmax-fillInk`, `--csvmax-red`, `--csvmax-blue`, `--csvmax-yellow`, kept up
to date, and `<html data-theme="light">` or `"dark"`. By default the page's
background and text are `--csvmax-bg` and `--csvmax-ink`. Use the variables
in CSS so the app follows the theme by itself; redraw canvas charts on the
`theme` event. csvmax's font is Jost (Google Fonts); `system-ui` is fine too.

## Example

A bar chart of a table's view with Chart.js, and the rows under it; a click on
a row opens it in csvmax.

```html
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
<style>
  body { margin: 0; padding: 16px; font: 14px system-ui, sans-serif; display: flex; flex-direction: column; gap: 12px; height: 100vh; box-sizing: border-box; }
  .chart { position: relative; flex: 1; min-height: 200px; }
  li { cursor: pointer; padding: 4px 6px; }
  li:hover { background: var(--csvmax-hover); }
  .muted { color: var(--csvmax-muted2); }
</style>
</head>
<body>
<div class="chart"><canvas id="chart"></canvas></div>
<ul id="list"></ul>
<script>
  const TABLE = 'Orders'
  let chart
  async function draw() {
    const { rows } = await csvmax.rows(TABLE)          // the view: filters and sort as shown in csvmax
    const c = csvmax.theme.colors
    chart?.destroy()
    chart = new Chart(document.getElementById('chart'), {
      type: 'bar',
      data: { labels: rows.map((r) => r['Customer']), datasets: [{ label: 'Total', data: rows.map((r) => r['Total']), backgroundColor: c.blue }] },
      options: { maintainAspectRatio: false, animation: false, color: c.ink, scales: { x: { ticks: { color: c.muted2 } }, y: { ticks: { color: c.muted2 } } } },
    })
    const list = document.getElementById('list')
    list.replaceChildren(...rows.map((r) => {
      const li = document.createElement('li')
      li.textContent = `${r['Customer']} — ${r['Total'] ?? ''}`
      li.onclick = () => csvmax.openRow(TABLE, r)
      return li
    }))
  }
  csvmax.on('change', (e) => e.table === TABLE && draw())
  csvmax.on('theme', draw)
  draw().catch((e) => (document.body.textContent = e.message))
</script>
</body>
</html>
```

A view of tables reads the table it shows instead of naming one: the same
file works as a view of Orders and of Customers.

```html
<script>
  async function draw() {
    const { columns, rows } = await csvmax.rows()       // csvmax.context.table's view
    document.getElementById('title').textContent = `${csvmax.context.table}: ${rows.length} rows`
    // … draw rows, keyed by columns[i].name
  }
  csvmax.on('change', (e) => e.table === csvmax.context.table && draw())
  draw()
</script>
```

An on-demand app starts from the row a Button gave it:

```html
<script>
  const { table, param, row } = csvmax.context
  if (!row) document.body.textContent = 'Open this app with a Button column (Open app).'
  else {
    document.getElementById('title').textContent = `${table} · ${param}`
    document.getElementById('total').textContent = row['Total'] ?? '—'
    document.getElementById('open').onclick = () => csvmax.openRow(row)
  }
</script>
```

To make one: Edit details… → Apps, place **On demand**; then in the table,
Field settings → **Button** (or Insert ▸ Button column…), action **Open app**,
pick the app, and optionally a parameter formula.

## Checklist for an agent

1. Find the base file and read its tables and their columns (names and types).
2. Write one self-contained `<Name>.app.html`: inline CSS and JS, libraries
   only from the CDNs above with pinned versions, no other URLs.
3. Read data only through `csvmax`: `rows()` for what the user sees, `sql()`
   for totals and joins. Use exact table and column names.
4. Redraw on `change` and `theme`; use the `--csvmax-*` colors.
5. Handle empty tables, blank (`null`) cells and errors (show the message).
6. Decide its place: base-level, a view of some tables (`viewOf`, then read
   `csvmax.context.table` rather than a fixed name), or on demand
   (`onDemand: true`, then start from `csvmax.context.row` and `param`, and
   tell the user to add a Button column with Open app to open it).
7. Add `{ name, path }` (and `icon`, `viewOf` or `onDemand`) to the base file's `apps:`
   (plain bases only; for an encrypted base, give the HTML to the user to paste
   in Edit details… → Apps → New app…).

When replying with an app for a user to paste, reply with only the complete
HTML file.
