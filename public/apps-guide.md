# How to build a CSVmax app

A CSVmax **app** is one HTML file that shows the tables of a CSVmax **base**:
a chart, a dashboard, a kanban board, a calendar, a map, a printable list.
CSVmax runs it in a sandboxed frame and hands it the tables' data through a
small JavaScript object, `csvmax`, that is already defined when the app's own
scripts run.

An app has one of three places, set by its entry in the base file:

- **Base-level** (no `viewOf`): a button in the base's header, left of Full
  screen, that shows the app in place of the table (on the base's desktop, an
  icon before the tables' and a window). It isn't tied to one table: it names
  the tables it reads.
- **A view of tables** (`viewOf: [Orders]`, one table or several): a view in
  each of those tables' view switchers, next to Table, Gallery and Text, shown
  in place of the table's grid. CSVmax tells it which table it is showing in
  `csvmax.context.table`, so one app can serve several tables (a kanban board
  for any table with a Status column).
- **On demand** (`onDemand: true`): shown nowhere on its own. A table's
  **Button** column with the action Open app opens it for one row, in a popup
  over the page (a window on the base's desktop). CSVmax tells it the table,
  the button's parameter and the row: `csvmax.context.table`,
  `csvmax.context.param` and `csvmax.context.row`. Each row's button opens its
  own popup, so several can be open at once; pressing the same row's button
  again brings its popup back to the front. Typical uses: an order card, a
  printable label, a map of one address, a detail view of one record.

This guide is for people and for AI agents. It is the text CSVmax copies
with **Copy prompt for AI** (the base's menu → Edit details… → Apps), and it is
published at
<https://csvmax.com/app/apps-guide.md>.

An app reads the tables, runs SQL over them, follows their changes and opens
a row in CSVmax. An app the user allows to edit (**Can edit data**, `edits:
true` in the base file) also changes cells, adds rows and deletes rows, as the
user's own edits: they save the same way and ⌘Z undoes them. This guide
describes protocol version 4.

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
      edits: true                  # may change the tables' data (off when left out)
    - name: Order card             # on demand: opened only by Button columns
      path: sales/Order card.app.html
      onDemand: true               # viewOf is left out then
  ```

  Paths are full paths from the server's root and must end in `.app.html`.
  Without `viewOf` or `onDemand` (or when `viewOf` names none of the base's
  tables) an app is base-level. `onDemand: true` wins over `viewOf`. A view's name is its label in the view switcher, so it can't be
  Table, Gallery or Text. Renaming a table in CSVmax renames it in `viewOf`.
  `edits: true` lets the app change data (see [Editing](#editing-update-addrow-deleterow));
  without it the app only reads, whatever its code does.
- **In CSVmax**: the base's menu → **Edit details…** → **Apps**: each app's
  name, icon and place (In the header, View of tables with the tables
  picked, or On demand), **Can edit data** (`edits: true`), its order (the arrows), **Edit HTML…**, **New app…** (a name and the
  HTML; its file is written next to the base file) and × to take it out of the
  base (the file stays on the server). Nothing is written until Save.
- **As an agent writing files directly** (Highland's MCP `write_file` /
  `edit_file`, or the file server's `POST`): write the `.app.html` file, then
  add its entry to the base file's `apps:` list (keep the rest of the base
  file as it is; CSVmax keeps keys it doesn't know). Read the tables' columns
  first (`table_metadata`, `base_metadata` on Highland, or the CSVY front
  matter) so the app uses real table and column names. CSVmax picks up the
  change when its tab gets the focus back.
- **Encrypted bases** (`<Name>.base.enc`) keep their apps inside the encrypted
  file, never as plain files on the server. An agent can't add one (the file
  is encrypted in the browser and any change to it breaks it): make the app in
  CSVmax, Edit details… → Apps → New app…, and paste the HTML there.

## The sandbox

The app runs in a frame with `sandbox="allow-scripts"` (its own opaque origin)
and a Content Security Policy CSVmax puts at the top of the page. It can't
reach CSVmax's page, storage, server or passphrase, and it can't send data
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

Defined before the app's first script; every method but `on` and `off`
returns a Promise.

```js
csvmax.version      // 4, the protocol version
csvmax.app          // { name }: this app's name
csvmax.base         // { name }: the base's name
csvmax.theme        // { mode: 'light' | 'dark', colors: { bg, surface, ink, … } }
csvmax.context      // { table, param, row }: see below
csvmax.canEdit      // true when this app may change data (edits: true and a key that can write)

await csvmax.tables()                    // the base's tables and their columns
await csvmax.rows()                      // in a view: the rows of csvmax.context.table
await csvmax.rows('Orders')              // a table's rows as its view shows them
await csvmax.rows('Orders', { view: false })   // every row, in file order, every column
await csvmax.rows('Orders', { values: false }) // cells as their text instead of values
await csvmax.sql('SELECT [Region], SUM([Total]) AS amount FROM [Orders] GROUP BY [Region]')
await csvmax.openRow('Orders', row)      // open a row in csvmax (a row from rows(), or its $id)
await csvmax.openRow(row)                // in a view: a row of csvmax.context.table
await csvmax.update(row, { Status: 'Done', Hours: 3 })   // write cells of a row from rows()
await csvmax.addRow({ Task: 'New', Status: 'To do' })    // in a view: a row at the end of its table
await csvmax.addRow('Orders', { Customer: 'Ana' })       // a row at the end of a named table
await csvmax.deleteRow(row)              // delete a row from rows()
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
  CSVmax with `csvmax.openRow(csvmax.context.row)`.

Without a table name, `rows()`, `rows({ view:
false })` and `openRow(row)` read this table (a base-level app gets an error:
it has to name one). Listen to `change` events for this table:
`csvmax.on('change', (e) => e.table === csvmax.context.table && draw())`.

Protocol 1 (before views) had no `context`, protocol 2 no `param` and `row`,
protocol 3 no editing (`canEdit` was always `false`): apps written for them
still work.

A Button column's own cells (type `button`) hold its target as text: the URL
an Open URL button opens, or the parameter an Open app button gives.

### `csvmax.tables()`

`[{ name, columns: [{ name, type, settings, hidden }] }]`, one per table (CSVY
tables only), in the base's order. `type` is the column's CSVmax type:
`text`, `longtext`, `markdown`, `url`, `email`, `chips`, `serverpath`,
`number`, `currency`, `percent`, `autonumber`, `date`, `datetime`, `time`,
`duration`, `checkbox`, `rating`, `formula`, `button`, `link`, `lookup` or `rollup`. `settings` is the type's
settings as the CSVY file has them (a date's `pattern`, a currency's `symbol`, a
Checkbox's `style`, how it writes checked / unchecked, `'true'` for `true` / `false`; a Rating's `max` stars,
a Chips column's `multi` and `options` with their colors…), or `null` for
plain Text. `hidden`: the column is hidden in the table's view.

### `csvmax.rows(table, { view = true, values = true })`

`table` can be left out in a view of tables (`rows()`, `rows({ view: false })`):
it is `csvmax.context.table` then.

Resolves to `{ table, view, columns, rows }`.

- **`view: true`** (the default): the rows as the table's view shows them in
  CSVmax now: its filters applied, in its sort order, only its visible
  columns, formula, lookup and rollup columns included. The answer's `view` is
  `false` when the table has no view to give (it is open in its Text tab):
  then it is every row, as with `view: false`.
- **`view: false`**: every row in file order and every column, hidden ones
  too.
- **`values: true`** (the default): typed cells are values, as CSVmax's SQL
  reports read them: Number, Currency and Percent are numbers (`$1,234.50` is
  `1234.5`, `12.5%` is `12.5`), dates are text `'YYYY-MM-DD'` (date & time
  `'YYYY-MM-DD HH:mm:ss'`), times `'HH:mm:ss'`, durations a number of seconds,
  ratings their number of stars (`null` when unrated), checkboxes `1` (checked)
  or `0` (unchecked, a blank cell too), so `if (row.Done)` reads as it says;
  otherwise a blank or unreadable typed cell is `null`. Text columns (and Long text,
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

Opens the row in CSVmax's own row popup (a row window on a desktop), over the
app. `row` is a row object from `csvmax.rows` (or its `$id`). Rejects when the
row isn't there any more.

### Editing: `update`, `addRow`, `deleteRow`

Only when `csvmax.canEdit` is `true`: the app's entry has `edits: true` (Edit
details… → Apps → **Can edit data**) and the user's key can write. With a
read-only key, in CSVmax's demo, or without `edits: true`, every edit rejects
with an error that says so, and nothing changes. Check `csvmax.canEdit` to show
or hide the app's editing controls.

```js
const { rows } = await csvmax.rows()                 // read first: edits name rows by these objects
const row = rows.find((r) => r.Task === 'Ship it')
const now = await csvmax.update(row, { Status: 'Done', Hours: 4.5 })   // the row as it is now
const added = await csvmax.addRow({ Task: 'Plan', Status: 'To do' })  // in a view; or addRow('Tasks', {…})
await csvmax.deleteRow(added)                        // true
```

- **`update(row, values)`** (or `update(table, row, values)`): `values` is an
  object by column name; columns left out stay as they are. Resolves to the row
  as it is now (formula columns worked out again), and `row` itself names it
  for the next edit.
- **`addRow(values)`** (or `addRow(table, values)`): a row at the end of the
  table's file with those values (the rest blank, Auto-numbers filled in).
  Without a table name it is `csvmax.context.table`. Resolves to the new row.
- **`deleteRow(row)`** (or `deleteRow(table, row)`): resolves to `true`.
- **Rows** are the objects `csvmax.rows()` (or `csvmax.context.row`, or an
  edit) gave, not copies (`{ ...row }`) and not a `$id`: a row's `$id` is its
  place in the file, which changes when rows are added, deleted or moved.
  CSVmax remembers what the row's cells were when the app read it, and edits
  that row only: one that moved (a row above it deleted) is still found, but a
  row edited since (in CSVmax, or by another app) or gone is refused with
  "that row changed or is gone since the app read it". Read the rows again
  (on `change`) and edit the new object.
- **Values** are written as typing them into the cell would be: text, a number,
  `true`/`false` as text, `null` or `''` for a blank cell, a list
  (`['a', 'b']`) for a multi-select Chips or a Link column. Typed columns take
  the values `rows()` gives (`1234.5` for Currency, `'2026-12-05'` for a
  date, a number of seconds for a Duration, a whole number of stars for a
  Rating, `0` or `null` clearing it; `true` / `false` or `1` / `0` for a
  Checkbox, which also reads `'yes'`, `'no'`, `'x'`, `'✓'`…) or text in the
  column's format, and write it in the column's format (a Checkbox in its own
  style: `x` and blank, `TRUE` and `FALSE`…). Chips values match an option ignoring
  case; a Link value naming no row of the other table adds that row, as typing
  it in the cell would (one ⌘Z takes both out). A value that doesn't fit its column is **refused**,
  and the whole call with it: text in a Number column, a date that doesn't
  exist, `4.5` or `6` stars in a 5-star Rating, `'maybe'` in a Checkbox, a
  Chips value that isn't one of its options when the column doesn't
  allow new values, a URL that isn't a link, a column that doesn't exist, or a
  column CSVmax fills in itself (Formula, Lookup, Rollup, Auto-number, Button).
  The error names the table and column and says why (`Tasks: Hours is a Number column: “lots”
  doesn't fit (Expected number like 1,234.5). Nothing was changed.`).
- **Not here**: adding, deleting, renaming or retyping columns, a column's
  options, tables, or the base itself. Only cells and rows.
- **Like the user's own edits**: each call is one step in that table's undo
  history, saved the way CSVmax saves any edit, formulas, links, lookups,
  rollups, sort and groups following, and every app (this one too) gets a
  `change` event. **⌘Z** / **Ctrl+Z** undoes it and **⌘Y** / **⇧⌘Z** redoes,
  in the table and also while the keys are in the app: CSVmax undoes in the
  table the app last changed (or the table it shows). A key the app handles
  itself (calls `preventDefault()`), or pressed in its text boxes, stays the
  app's. A view that can edit also has Undo and Redo buttons next to its view
  switcher. Don't keep a history of your own: redraw from `rows()` on `change`.
- A table open in its Text tab can't be edited by apps (the call says so).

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

`csvmax.theme.colors` has CSVmax's colors now: `bg` (page), `surface`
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
`theme` event. CSVmax's font is Jost (Google Fonts); `system-ui` is fine too.

## Example: a Kanban board that edits

A view of tables that shows the table as a board: one column per option of a
single-select **Chips** field (Status when there is one; a picker when there
are several), a card per row of the table's view (filters and sort as in
CSVmax). Dragging a card to another column writes that column's value into the
row's field (`csvmax.update`); **+ Add card** adds a row with it
(`csvmax.addRow`), × deletes one (`csvmax.deleteRow`), and a click opens the
row in CSVmax. ⌘Z undoes a move like any edit. A refused edit (an option
removed meanwhile, a read-only key) shows its message. Without
`csvmax.canEdit` the board only shows.

Its entry in the base file:

```yaml
apps:
  - name: Kanban
    path: tasks/Kanban.app.html
    icon: kanban
    viewOf: [Tasks]        # any tables with a single-select Chips column
    edits: true            # Can edit data: without it, the board is read-only
```

```html
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Kanban</title>
<style>
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { display: flex; flex-direction: column; font: 14px/1.35 Jost, system-ui, sans-serif; }
  header { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid var(--csvmax-line); }
  header h1 { margin: 0; font-size: 15px; font-weight: 600; }
  header .muted { font-size: 12.5px; }
  header select { font: inherit; padding: 3px 6px; border: 1px solid var(--csvmax-edge); background: var(--csvmax-surface); color: var(--csvmax-ink); }
  .spacer { flex: 1; }
  .muted { color: var(--csvmax-muted2); }
  .board { flex: 1; display: flex; gap: 12px; padding: 12px 14px; overflow: auto; min-height: 0; }
  .col { flex: 0 0 250px; display: flex; flex-direction: column; min-height: 0; background: var(--csvmax-surface); border: 1px solid var(--csvmax-line); }
  .col.over { outline: 2px solid var(--csvmax-blue); outline-offset: -2px; }
  .col h2 { display: flex; align-items: center; gap: 8px; margin: 0; padding: 9px 10px; font-size: 13px; font-weight: 600; border-bottom: 1px solid var(--csvmax-line); }
  .col h2 .dot { width: 9px; height: 9px; border-radius: 50%; }
  .col h2 .n { margin-left: auto; font-weight: 400; color: var(--csvmax-muted2); }
  .cards { flex: 1; display: flex; flex-direction: column; gap: 8px; padding: 8px; overflow: auto; min-height: 40px; }
  .card { position: relative; padding: 8px 10px; background: var(--csvmax-bg); border: 1px solid var(--csvmax-line); cursor: pointer; user-select: none; touch-action: none; }
  .card:hover { border-color: var(--csvmax-edge); }
  .editable .card { cursor: grab; }
  .card .title { font-weight: 600; padding-right: 18px; }
  .card .meta { margin-top: 3px; font-size: 12px; color: var(--csvmax-muted2); }
  .card .del { position: absolute; top: 4px; right: 4px; width: 20px; height: 20px; padding: 0; border: 0; background: transparent; color: var(--csvmax-muted2); font-size: 15px; line-height: 1; cursor: pointer; visibility: hidden; }
  .card:hover .del { visibility: visible; }
  .card .del:hover { color: var(--csvmax-red); }
  .card.dragging { opacity: 0.35; }
  .ghost { position: fixed; z-index: 10; width: 230px; pointer-events: none; box-shadow: 0 8px 24px rgb(0 0 0 / 0.25); transform: rotate(2deg); }
  .add { margin: 0 8px 8px; padding: 6px; border: 1px dashed var(--csvmax-edge); background: transparent; color: var(--csvmax-muted2); font: inherit; text-align: left; cursor: pointer; }
  .add:hover { color: var(--csvmax-ink); background: var(--csvmax-hover); }
  .new { margin: 0 8px 8px; padding: 6px 8px; width: calc(100% - 16px); border: 1px solid var(--csvmax-edge); background: var(--csvmax-bg); color: var(--csvmax-ink); font: inherit; }
  .note { padding: 24px; }
  .toast { position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); max-width: min(560px, 90vw); padding: 8px 12px; background: var(--csvmax-red); color: #fff; font-size: 13px; }
  .toast[hidden] { display: none; }
</style>
</head>
<body>
<header>
  <h1 id="title">Kanban</h1>
  <span class="muted" id="sub"></span>
  <span class="spacer"></span>
  <label class="muted" id="pick" hidden>Columns by <select id="field"></select></label>
</header>
<div class="board" id="board"></div>
<div class="toast" id="toast" role="alert" hidden></div>
<script>
  // A board of the table this app is a view of: one column per option of a single-select Chips field (Status by
  // default), a card per row. Dragging a card to another column writes that column's value into the row; with
  // csvmax.canEdit off (the app's Can edit data, or a read-only key) the board only shows.
  const $ = (id) => document.getElementById(id)
  let field = null       // the Chips column the board is grouped by
  let data = null        // csvmax.rows() answer
  let busy = false       // a drag or an edit in progress: redraws wait for it
  let again = false

  function fail(e) {
    const t = $('toast')
    t.textContent = e.message || String(e)
    t.hidden = false
    clearTimeout(fail.timer)
    fail.timer = setTimeout(() => (t.hidden = true), 5000)
  }

  async function load() {
    if (busy) return void (again = true)
    try {
      data = await csvmax.rows()
      draw()
    } catch (e) {
      document.body.innerHTML = ''
      const p = document.createElement('p')
      p.className = 'note'
      p.textContent = e.message
      document.body.append(p)
    }
  }

  function draw() {
    const table = csvmax.context.table
    const chips = data.columns.filter((c) => c.type === 'chips' && !c.settings?.multi)
    $('title').textContent = table
    if (!chips.length) {
      $('board').innerHTML = '<p class="note muted">This board needs a single-select Chips column (Field settings → Chips) to make its columns.</p>'
      return
    }
    if (!chips.some((c) => c.name === field)) field = (chips.find((c) => c.name === 'Status') ?? chips[0]).name
    const sel = $('field')
    sel.replaceChildren(...chips.map((c) => new Option(c.name, c.name, false, c.name === field)))
    $('pick').hidden = chips.length < 2
    $('sub').textContent = `${data.rows.length} ${data.rows.length === 1 ? 'card' : 'cards'}${csvmax.canEdit ? '' : ' · read-only'}`

    const col = data.columns.find((c) => c.name === field)
    const title = data.columns.find((c) => c.name !== field)?.name
    const shown = data.columns.filter((c) => c.name !== field && c.name !== title && !['button', 'longtext', 'markdown'].includes(c.type)).slice(0, 3)
    // The field's options in their order, values not in them (an open column) after, then (Empty).
    const lanes = (col.settings?.options ?? []).map((o) => ({ value: o.name, color: o.color }))
    for (const r of data.rows) {
      const v = r[field] ?? ''
      if (v && !lanes.some((l) => l.value === v)) lanes.push({ value: v, color: 'gray' })
    }
    if (data.rows.some((r) => !r[field])) lanes.push({ value: '', color: null })

    const board = $('board')
    board.classList.toggle('editable', csvmax.canEdit)
    board.replaceChildren(...lanes.map((lane) => {
      const el = document.createElement('section')
      el.className = 'col'
      el.dataset.value = lane.value
      const rows = data.rows.filter((r) => (r[field] ?? '') === lane.value)
      const h = document.createElement('h2')
      const dot = document.createElement('span')
      dot.className = 'dot'
      dot.style.background = lane.color ? chipColor(lane.color) : 'transparent'
      const n = document.createElement('span')
      n.className = 'n'
      n.textContent = rows.length
      h.append(dot, lane.value || `No ${field}`, n)
      const cards = document.createElement('div')
      cards.className = 'cards'
      cards.append(...rows.map((r) => card(r, title, shown)))
      el.append(h, cards)
      if (csvmax.canEdit) el.append(addButton(el, lane.value, title))
      return el
    }))
  }

  const HUES = { blue: 225, cyan: 200, teal: 175, green: 135, lime: 80, yellow: 55, orange: 30, red: 4, pink: 300, purple: 275, indigo: 250, slate: 215, gray: 40 }
  const chipColor = (c) => `hsl(${HUES[c] ?? 40} ${c === 'gray' ? 8 : c === 'slate' ? 25 : 70}% 55%)`

  function card(r, title, shown) {
    const el = document.createElement('div')
    el.className = 'card'
    el.row = r
    const t = document.createElement('div')
    t.className = 'title'
    t.textContent = r[title] ?? '(untitled)'
    const meta = document.createElement('div')
    meta.className = 'meta'
    meta.textContent = shown.map((c) => r[c.name]).filter((v) => v !== null && v !== '').join(' · ')
    el.append(t, meta)
    if (csvmax.canEdit) {
      const del = document.createElement('button')
      del.className = 'del'
      del.title = 'Delete this row (⌘Z puts it back)'
      del.textContent = '×'
      del.onclick = (e) => {
        e.stopPropagation()
        edit(() => csvmax.deleteRow(r))
      }
      el.append(del)
      el.addEventListener('pointerdown', (e) => startDrag(e, el))
    } else el.onclick = () => csvmax.openRow(r)
    return el
  }

  function addButton(col, value, title) {
    const b = document.createElement('button')
    b.className = 'add'
    b.textContent = '+ Add card'
    b.onclick = () => {
      const input = document.createElement('input')
      input.className = 'new'
      input.placeholder = `${title}…  (Enter to add)`
      b.replaceWith(input)
      input.focus()
      // Taking the box out blurs it: its blur handler goes first, so it doesn't take it out twice.
      const done = () => {
        input.onblur = null
        input.replaceWith(b)
      }
      input.onblur = done
      input.onkeydown = (e) => {
        if (e.key === 'Escape') done()
        if (e.key !== 'Enter' || !input.value.trim()) return
        const values = { [title]: input.value.trim() }
        if (value) values[field] = value
        done()
        edit(() => csvmax.addRow(values))
      }
    }
    return b
  }

  async function edit(fn) {
    busy = true
    try {
      await fn()
    } catch (e) {
      fail(e)
      again = true
    } finally {
      busy = false
      if (again) {
        again = false
        load()
      }
    }
  }

  // Cards move with the pointer (mouse, pen or touch); a press that doesn't move opens the row in CSVmax.
  function startDrag(e, el) {
    if (e.button !== 0 || e.target.closest('button')) return
    const x0 = e.clientX
    const y0 = e.clientY
    let ghost = null
    let over = null
    const move = (ev) => {
      if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return
      if (!ghost) {
        busy = true
        ghost = el.cloneNode(true)
        ghost.classList.add('ghost')
        document.body.append(ghost)
        el.classList.add('dragging')
      }
      ghost.style.left = `${ev.clientX - 20}px`
      ghost.style.top = `${ev.clientY - 14}px`
      const col = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.col') ?? null
      if (col !== over) {
        over?.classList.remove('over')
        over = col
        over?.classList.add('over')
      }
    }
    const up = () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      if (!ghost) return csvmax.openRow(el.row)
      ghost.remove()
      el.classList.remove('dragging')
      over?.classList.remove('over')
      busy = false
      const from = el.closest('.col')
      if (!over || over === from) return
      // At once on the board; csvmax's change event redraws it as the table has it.
      over.querySelector('.cards').append(el)
      edit(() => csvmax.update(el.row, { [field]: over.dataset.value || null }))
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
  }

  $('field').onchange = (e) => {
    field = e.target.value
    draw()
  }
  csvmax.on('change', (e) => e.table === csvmax.context.table && load())
  csvmax.on('theme', () => data && draw())
  if (!csvmax.context.table) document.body.innerHTML = '<p class="note">Kanban is a view of tables: in Edit details → Apps, set it to View of tables.</p>'
  else load()
</script>
</body>
</html>
```

## Example: a chart

A bar chart of a table's view with Chart.js, and the rows under it; a click on
a row opens it in CSVmax.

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
   An app that changes data: write with `update`, `addRow` and `deleteRow` on
   row objects from `rows()` (read them again after each `change`), show a
   rejected edit's message, hide editing controls when `csvmax.canEdit` is
   `false`, and keep no undo of its own (⌘Z is CSVmax's).
6. Decide its place: base-level, a view of some tables (`viewOf`, then read
   `csvmax.context.table` rather than a fixed name), or on demand
   (`onDemand: true`, then start from `csvmax.context.row` and `param`, and
   tell the user to add a Button column with Open app to open it).
7. Add `{ name, path }` (and `icon`, `viewOf` or `onDemand`) to the base file's `apps:`
   (plain bases only; for an encrypted base, give the HTML to the user to paste
   in Edit details… → Apps → New app…). An app that changes data needs
   `edits: true` on its entry too (for a pasted app, tell the user to turn on
   **Can edit data**): without it every edit is refused.

When replying with an app for a user to paste, reply with only the complete
HTML file.
