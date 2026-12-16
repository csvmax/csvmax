# Bases

A **base** is a `*.base.yaml` file on your server that lists several CSVY
files, its **tables**, to open together. Bases are for server files only, and
hold CSVY files only: a plain `.csv` listed in a base file shows as not
supported (as a missing table does), with a note that bases hold CSVY files;
save a CSVY copy of it and point the table there.

- **Opening one**: the Open file dialog shows every `*.base.yaml` on the server
  as a card with its icon, name and table count, and every
  [encrypted base](#encrypted-bases) (`*.base.enc`) with a lock. Which bases
  there are comes from the file list (`GET /`); their names, icons and table
  counts come from one `GET /?bases` where the server has it (Highland with its
  `csvmax` module), else from reading each base file. **New base…**
  there asks for a folder and name, writes the file and opens **Edit
  details** to fill it in; its **Encrypted** box makes an encrypted base
  instead. A link to a base opens it too.
- **Base mode** changes only the header and the toolbar. In place of the
  Table / Gallery / Text tabs the header has the base's icon and name, a menu
  (the base file's path, **Edit details…**, **SQL reports**, **Open another
  base…**, **Close this base**), and a tab per table; the tables that don't fit
  go into an "N more" menu, and the one shown always keeps a tab. In the
  toolbar (and the Text view's bar), **Table | Gallery | Text** takes the place
  of Open file; Gallery is there while that table has Gallery view on.
- **Reordering by dragging**: drag a table's tab left or right, or on a
  desktop an icon up or down (into another column too), to put it somewhere
  else; a blue bar shows where it lands, a copy of it follows the pointer, and
  Esc cancels. Mouse, pen and touch all work; a click (or tap) that doesn't
  move past a few pixels still picks or opens. Tables and apps each keep to
  their own list: the desktop's app icons stay before the tables', and a table
  dropped by them lands next to the nearest table. There is one order for
  each: the tables' is the base file's `tables:` list (the one Edit details →
  Tables orders), so the tabs and the desktop's table icons always match; the
  base-level apps' is their order in `apps:`, shown by the header's app
  buttons and the desktop's app icons (the header's buttons aren't dragged;
  a view or on-demand app keeps its place in the list). A drop saves the base
  file at once, merged with changes made elsewhere as any save of it is (an
  encrypted base too); the table shown and the open windows stay as they
  are. Off with a read-only key, in the demo, and while npx csvmax is stopped.
- **Every table stays open**, with its own view, undo history, unsaved edits
  and saving, as a single file has them: switch to another table and back and
  nothing is lost, and its Table tab is scrolled where you left it (as it is
  back from the Text tab, in a single file too). A table whose edits are on
  their way to the server has a ring on its tab (a red square when they
  couldn't be saved). Leaving the base
  saves what's waiting first, or asks. Each table's file is checked for changes
  made elsewhere as a single file is (when the page gets the focus back, every
  table, shown or not), and also each time its tab is picked: a newer version
  loads, or, with unsaved edits in it, the table asks which one stays when it
  shows.
- **The base file** is checked the same way: when the page gets the focus back
  and before each save of it. A change made elsewhere (another tab, device or
  person) shows here, and one made here meanwhile is kept with it: each part of
  the file (name, icon, icon color, background, welcome, layout, tables, SQL
  reports, apps, links, keys CSVmax doesn't know) takes the side that changed
  it, this page's where both did. Nothing asks.
- **Looks**: the base's background replaces the page's (`--bg`) while it is
  open, and the dark theme's is worked out from it (same hue, darkened and
  muted); its icon is drawn on a tile of the icon color (lifted off the page
  in the dark theme), and the browser tab's favicon becomes that tile. The
  browser's color around the page (`theme-color`, such as the installed app's
  title bar) is the base's background too, light or dark. Closing the base puts
  the app's own back.
- **Edit details…** edits everything in the file: name, icon (44 suggested, or
  search all of Lucide's), icon color and background (a palette, a color
  picker or any `#rrggbb`; the background can stay the app's own), and the
  tables: names, files (picked with the path picker), order, adding and taking
  out (the file stays on the server). Add tables… lists only `.csvy` files.
  **New table…** asks for a folder (the base's to start with) and a name,
  creates a CSVY file on the server right away with one column, `Name` (the
  server refuses empty files), and adds it to the list; Save keeps it in the
  base. Upload… in the path picker lets you upload files there, and adds
  only CSVY files: anything else is refused with a note. Renaming a table
  rewrites the base's SQL reports that name it.
- **SQL reports** in the base's menu are saved in the base file. A query names
  the tables in brackets by their names, as the tabs show them:
  `SELECT * FROM [Movies] m JOIN [TV Shows] t ON m.Year = t.Year`. Each table is
  its whole file as it is in the base, unsaved edits and formula columns too,
  typed as a file's own reports type it; there is no `data`. Server files in
  brackets (`[sales/2026.csv]`) work as in a file's reports. Each table's own
  SQL reports stay as they were, in its toolbar: they read `data`, not the
  base's tables by name, and a query there naming one (`[Authors]`) says so
  and gives its file's path (`[books/Authors.csvy]`, the saved file).
- **URL**: `/app/f/<base path>?table=<table name>&view=<view>`, the view
  being `table`, `gallery` or `text`, for example
  `/app/f/watch.base.yaml?table=TV+Shows&view=gallery`; a reload opens that
  table in that view, even when its file was saved on another. Without `view`
  the table opens on the tab its file was saved on; without `table` (or with
  one the base doesn't have) the first table shows.
- **Close this base** leaves an empty page with the Open file dialog.
- **Desktop mode**: **Show as Desktop** in the base's menu shows the base as
  a desktop on its background instead of tabs: an icon per table (a table on
  the base's icon color, and its name), in the base's table order, in columns
  that wrap. A click on an icon opens that table in a window: a title bar with
  its name (and the save ring or red square its tab would have), Minimize,
  Maximize and a ×, moved by the title bar, resized from its edges and
  corners, kept inside the desktop, brought to the front by a click anywhere
  in it. A table's window opens at most of the desktop past the icons (82%
  of it, at least 980 × 600 px where that fits), each one a step down and
  right of the one before, back at the first place once the next step would
  leave the desktop. A table has one window: its icon brings an open one to
  the front. **Maximize** (or a double click on the title bar) makes a
  table's window fill the desktop, over the icons, above the minimized
  windows' bars, as the page resizes too; it can't be moved or resized then,
  and **Restore** (or another double click) puts it back where it was.
  **Minimize**, on every window (rows' and reports' too), hides it as a bar
  with its icon and title at the desktop's bottom right, each one minimized
  after it to its left, more rows upward; a click on the bar (or on a
  minimized table's icon, or the row or report opened again) shows the window
  as it was, maximized too, in front and with the focus in it. Minimizing
  moves the focus to the window under it, or to the desktop. The window in
  front has a dark border in the light theme and a light one in the dark
  theme; the others a dim one. The window holds the
  table as its tab would, toolbar and status bar included (no header: the
  page has one, with the base's menu), and closing it only hides it, so its
  view, undo history and unsaved edits are there when it opens again; leaving
  the base saves or asks as with tabs. A row opened (from the table, a card,
  or a link in another row) opens in a window of its own, one per row (a
  row already open comes to the front), and so do the base's SQL report and a
  table's own (one window each, showing the report last picked); Edit details
  and other dialogs stay modal. Esc in a window closes it once nothing else
  in it takes Esc (a menu, a cell or field editor, the query editor); the
  focus moves into a window when it opens, back to the icon when it closes.
  The desktop starts empty each time the base opens: windows aren't saved.
  **Server files** (the connection box) opens as a window too, and a `.csv`
  or `.csvy` file clicked there that isn't one of the base's tables opens in
  a table window of its own, titled with the file's name: the same table,
  editable, saving to its file as on its own page, moved, resized, minimized
  and maximized as the others, one window per file (clicking the file again
  brings it to the front or restores it). It isn't part of the base: no links
  or lookups into the base's tables (a CSVY file whose columns name other
  tables shows them as it does on its own page), and adding it to the base is
  in Edit details, which closes its window and opens the table's. Closing its
  window, Show as Tabs and leaving the base save its edits first, then close
  it.
  **Show as Tabs** goes back; with windows open, minimized ones too, it asks
  first ("Close all windows and switch to tabs?"). The choice is saved in the base file
  (`layout: desktop`; tabs when absent, inside the encrypted content for an
  encrypted base), so everyone who opens the base sees it the same way, and a
  change made elsewhere follows as the base file's other parts do (switched
  to tabs elsewhere, the windows here close). In the demo it applies to the
  tab only, as the demo's other changes. A small screen (under 800 px wide or
  480 px tall, or a touch screen under 1024 px wide) shows tabs whatever the
  file says, without changing it, and the desktop again, windows as they
  were (minimized and maximized too), once the window is wide enough; Show as Desktop is off there.

The file, in YAML; keys CSVmax doesn't know are kept as they are when it saves
the file:

```yaml
name: Watch List          # shown in the header; defaults to the file's name
icon: film                # any Lucide icon name (lucide.dev/icons); defaults to database
iconColor: '#141414'      # the icon's tile, light theme; defaults to #141414
background: '#e2ecf5'     # the page's background, light theme; none: the app's own
welcome: |                # what this base is, for the demo's welcome popup (Markdown); none: CSVmax's own intro
  Two lists side by side: **Movies** and *TV Shows*.
  Read more on [csvmax.com](https://csvmax.com).
layout: desktop           # Show as Desktop: icons and windows; none: tabs
tables:                   # in tab order
  - name: Movies          # the tab, and the table's name in SQL reports
    path: watch/movies.csvy
  - name: TV Shows
    path: watch/tv-shows.csvy
  - watch/backlog.csvy    # a path alone is named after its file (backlog)
reports:                  # the base's SQL reports, in menu order
  - title: Same year
    query: SELECT m.Title, t.Title AS Series FROM [Movies] m JOIN [TV Shows] t ON m.Year = t.Year
```

Paths are full paths from the server's root, to `.csvy` files; one listed
twice, or not a CSV or CSVY file, is left out (a `.csv` one shows as not
supported). Colors are `#rrggbb`
(`#rgb` is read too). A table's name can't hold brackets, a backslash, quotes or a backtick, be `data` or
`file1`, `file2`… (SQL reports use those), end in `.csv` or `.csvy`, or repeat another's in any case;
a file with such names gets them changed when it is read.

`welcome` is short Markdown (paragraphs, bold, italics, links; a YAML `|`
block keeps its lines) that only [demo mode](demo-and-links.md) shows;
anywhere else it is kept in the file and does nothing. It describes only its
base: the popup puts one line on what CSVmax is above it, and the picker's
card shows its first paragraph.

## Encrypted bases

An **encrypted base** is one file, `<Name>.base.enc`, that holds a base and all
its tables, encrypted in the browser with a passphrase you choose. It works on
any server (Highland included) and in [local mode](local-mode.md).

- **Making one**: **New base…** in the Open file dialog with **Encrypted**
  checked asks for a folder and name, then the passphrase (twice), then opens
  Edit details, where **New table…** makes an empty table inside the file and
  **Copy tables in…** copies CSVY files from the server into it (the files on
  the server stay as they are). **Encrypt this base…** in a plain base's menu
  packs the base and its tables (as they are open, unsaved edits too) into a
  new `.base.enc` and opens it; then, as a separate question, it offers to
  delete the plain base file and its tables' files (Keep them is the default).
  A table that isn't open as one (missing, or a plain `.csv`) is left out, and
  the passphrase dialog names it.
- **The passphrase** is kept only in the tab's memory: a reload, another tab or
  another device asks for it again (closing the base and opening it again in the
  same tab doesn't). A wrong one says so and asks again. **A lost passphrase
  means the data is lost**: nobody can open the file without it, and creating
  one says so. There is no Change passphrase yet.
- **Readable without it**: the base's name, icon, icon color and background (the
  file's first line), so the Open file dialog, the demo's picker and the
  passphrase prompt show them, with a lock. Everything else is encrypted: the
  tables (their names, columns, rows and each table's view settings, its CSVY
  front matter), the welcome text, layout, SQL reports, links and apps.
- **Not encrypted**: files on the server that the tables point to (Server path
  images, Markdown and other files, which are read and saved as they are, and
  whose paths go to the server in requests), and server files a SQL report
  names in brackets. The base says so when it opens (Got it), and again in its
  menu.
- **Saving**: an edit in any table, or a change to the base (Edit details, SQL
  reports, links), rewrites the whole file, encrypted again with a fresh random
  IV: about 2 seconds after the last edit, and at least every 10 seconds while
  edits go on. The status bar says Saving… and Saved as for any file. Before
  each write the server's file is checked as any file is (its size and time);
  one saved elsewhere meanwhile is decrypted with this tab's passphrase and
  merged table by table: a table changed on one side only takes that side,
  added and removed tables follow, and a table changed on both sides asks:
  **Keep theirs**, **Keep mine** or **Keep both** (mine as a copy table, "Plants
  (my copy)"). The base's own settings merge per setting as a plain base file
  does. When the page gets the focus back, a version saved elsewhere loads the
  same way.
- **Offline** (or the server refusing): the edits stay in the tab ("Not saved:
  offline") and save once it is back. Leaving the page or closing the base with
  edits not saved saves first; when that fails the browser or CSVmax asks.
- **Decrypt…** in an encrypted base's menu writes a plain base file to a folder
  and name you pick, with a CSVY file per table beside it (named after the
  table, numbered when taken), and offers to open it. The encrypted base stays
  as it is.
- **Size**: the whole base is one file, so its size limit is the server's for
  one file: 25 MB on Highland (and on CSVmax's own server, in local mode and
  the mock server for `.base.enc` files), 10 MB on servers that follow the
  general limit.
- **Back up your encrypted bases.** On Highland, REST writes and its MCP tools
  (`write_file`, `edit_file`) can still overwrite a `.base.enc` file, and an
  overwritten or damaged one can't be repaired without the passphrase and an
  earlier copy.
- **Never sent anywhere**: the passphrase and the decrypted content stay in the
  tab. Requests carry only the encrypted file (and the readable header); the
  browser's storage gets no table text or views (they live
  in the encrypted file). The global settings an opened table's CSVY sets (text
  size, row height, header row, delimiter) are written to this browser's storage
  as for any CSVY file. SQL reports run in the browser. A tab's URL names the
  table by an id (`?table=K1BD4Gi7`), not its name.
- Opening `/app/f/<path>.base.enc` (Highland's **Open in csvmax**, or a reload)
  asks for the passphrase, then opens the base. Tables can't be renamed, moved,
  deleted or copied to the server as files (they aren't any); Download still
  saves one to this computer, readable.

The format (v1, shared with Highland) is in [SERVER-API.md](../SERVER-API.md).

## Links between tables

A base's tables can link to each other's rows, both ways, as Airtable
does: linking Dune to Frank Herbert in Books' **Authors** column also puts Dune
in Frank Herbert's **Books** column in Authors.

- **A row is named by its first column.** A link cell holds the other table's
  rows by their first-column values, one per line. The first column of a table
  in a link stays first (it can't be moved, or have a column put left of it).
- **Making a link**: Field settings → **Link** (in a base's table) asks
  for the other table (one of the base's CSVY tables: a listed `.csv` isn't
  offered) and the name of its column that links back (this
  table's name to start with). Saving adds that column there, fills it, and
  writes the pair to the base file. A text column becoming a link has its cells
  written one value per line (a multi-select Chips column's values too), and
  values naming no row of the other table are made there as new rows: Field
  settings says how many first. **+** at the end of the headers offers Link…,
  Lookup… and Rollup… too. Making a column stop being a link takes the pair out
  of the base file; both columns keep their text. Each is one ⌘Z, on both
  tables and the base file.
- **Editing**: a link cell edits in the chips picker, listing the other table's
  rows; typing a name it doesn't have offers **Add “X” to Authors**, which makes
  that row there when the edit saves. Pasting or filling a link cell works the
  same way. Every change (an edit, a paste, a × on a chip, a row deleted or put
  back, a first-column value renamed) shows on the other side at once, and both
  files save. One ⌘Z in the table where it was made undoes it on both sides,
  rows it made included.
- **Chips**: link chips are squarer than a Chips column's, a little bolder
  (weight 500), and all one quiet blue. A value that names no row (a hand
  edit, or a row deleted while the base wasn't open) is struck through on
  stripes and links nothing; deleting a row in the base takes its links out
  of the other table instead. Clicking a link chip opens that row's popup. In
  the row and Gallery popups and while a cell is edited, link chips and
  multi-select Chips chips have a × that takes the value out at once (one ⌘Z).
- **Stacked popups**: a link chip clicked in a popup opens the linked row's
  popup on top of it; the ones under it move up and shrink a little per layer,
  dimmed, and take no clicks or keys. Esc or × closes the top one; the one
  under it shows the change. A popup's title names its table ("Authors · Terry
  Pratchett"), and each uses its own table's popup settings. A link chip in a
  table cell starts a new stack.
- **Lookups and rollups** (Field settings, or **+**): a **Lookup** shows the
  linked rows' cells in a column of the other table, joined with commas
  ("Author's country"); a **Rollup** works out **Count**, **Sum**, **Average**,
  **Min** or **Max** over them, or lists them (**List**). Results are in the
  rolled-up column's format, as its summary row would show them: a Max of
  dates is a date (`20 Nov 2025`), a Sum of durations a duration (`25:15`), a
  Min of prices a price; the summary row, filters and sorting under a rollup
  go by those values too. A Sum or Average of dates or times (which the summary
  row doesn't offer) shows a plain number. They are worked out, like formula
  columns, and kept in the CSVY file's view.
- **The base file is the source of truth.** Each link column also gets a `link`
  entry in its CSVY file's `types`, so a table opened on its own shows its
  links as chips, read-only (an edit says to open the base); lookups and
  rollups show `#BASE!` there. When the two disagree, the base file wins: its
  links set the entries when the base opens. When the base opens, a pair's two
  sides are brought together: a link either side has (edited by hand, or saved
  from elsewhere) goes on both. A table read again from the server while the
  base is open (changed elsewhere) passes its changes to the other side.
- Only CSVY tables of the same base link (a plain CSV has no `types` to say
  so). A table in a link keeps its grid built while another one shows, so the
  other side can be written at once.

```yaml
links:                    # pairs of link columns: table name → its column
  - Books: Authors        # Books' Authors column holds rows of Authors…
    Authors: Books        # …and Authors' Books column holds rows of Books
  - [Authors.Country, Countries.Authors]   # read too: "Table.Column" pairs
```

CSVmax writes each pair as a mapping. A pair naming a table that isn't in
the base, the same table twice, or a column already in another pair is left
out. In each CSVY file, the paired column's entry (written by CSVmax):

```yaml
types:
  Authors: { type: link, table: Authors, field: Books }   # in books.csvy
  Author's country: { type: lookup, link: Authors, field: Country, after: Authors }
  Number of books: { type: rollup, link: Books, field: '', fn: count, after: Books }   # in authors.csvy
```

## Apps

An **app** is an HTML page that shows a base's tables: a chart, a dashboard, a
board, a calendar. It is a `<Name>.app.html` file on the server, listed in the
base file under `apps:`. An app reads; one the user lets edit (**Can edit
data**, `edits: true`) also changes cells, adds rows and deletes rows, as the
user's own edits. Each app has one of three places:

- **Base-level** (the default): a button in the header, left of Full screen,
  that shows the app in place of the table (no table tab looks picked, the
  button looks pressed; a table's tab goes back). One app is a button with its
  icon and name; two or three are icon buttons (the name as tooltip); more are
  the first two and a dropdown with the rest. An app picked from that dropdown
  moves to the first place (the first goes second, the second into the
  dropdown) for this page only: a reload brings the base's order back. On a
  small screen they all fold into one dropdown. On a desktop there are no
  buttons: the apps are icons before the tables', each opening a window as big
  as a table's (Minimize, Maximize, ×, moved and resized as a table's; a click
  anywhere in the app brings it to the front).
- **A view of tables** (`viewOf`): a view in each of those tables' view
  switchers, after Table and Gallery, Text always last, shown in place of the
  grid (also in a table's window on a desktop). With one such view a table
  keeps its buttons (Table | Gallery | Kanban | Text); with two or more the
  whole switcher is one dropdown showing the view now. The app is told which
  table it shows (`csvmax.context.table`), so one app can be a view of
  several tables. The view picked is remembered as any view is: in the URL
  (`?table=Orders&view=Kanban`) and in the table's CSVY (`tab: Kanban`).
- **On demand** (`onDemand: true`): shown nowhere on its own; a table's
  [Button column](features.md) with Open app opens it for a row, in a popup over
  the page (tabs) or a window on the desktop, with its title bar naming the app
  and the parameter. The page around a popup stays usable, so another row's
  button opens another popup beside it; the same row's same button brings its
  own popup back to the front instead. The app is told the table, the
  parameter and the row's values as `csvmax.rows()` gives them
  (`csvmax.context.table`, `.param`, `.row`). A button can open any app of the
  base, a header or view app too (in its own popup, with that context); On
  demand is for the ones only buttons open, and the Button's app list shows
  them first.

- **Managing them**: the base's menu → **Edit details…** → **Apps** (the
  dialog's tabs are Details, Tables and Apps): each app's name, icon and place
  (In the header, View of tables with the tables picked, or On demand), **Can
  edit data** (off by default: `edits: true` in the base file), its order (the
  arrows), **Edit HTML…**, **New app…** (a name and the HTML; its file goes next
  to the base file), **Copy prompt for AI** (the guide below with the base's
  tables and their column types: paste it into any AI assistant, describe the
  app, and paste the HTML it writes back) and × (takes it out of the base; its
  file stays on the server). Nothing is written until Save; a renamed app's
  file is renamed with it, and a table renamed in the same dialog is renamed in
  `viewOf`.
- **The guide**, [How to build a CSVmax app](https://csvmax.com/app/apps-guide.md)
  (`public/apps-guide.md`), is the single description of the file, the `apps:`
  entry, the bridge API and the sandbox, written for people and for AI agents
  that write the files to the server themselves (Highland's MCP).
- **The bridge**: each app gets a `csvmax` object (protocol version 4):
  `context` (`{ table, param, row }`: the table a view shows or the Button's
  table, `null` for a base-level app; `param` and `row`, the Button's parameter
  and its row's values with `$id`, `null` unless a Button opened it),
  `tables()` (columns with CSVmax's types), `rows(table, { view, values })` (as
  the table's view shows them, filters, sort and hidden columns applied, in
  the groups' order while grouped (collapsed groups' rows too, no headers), or
  every row; typed values as SQL reports read them, or the cells' text; the
  table can be left out in a view), `sql(query)` (the base's SQL engine and
  tables), `openRow(table, row)` (the row popup, or a row window on a desktop),
  `on('change' | 'theme', fn)` (a table's data or view changed: a burst of
  edits is one event, a quarter second after the last, at least once a second
  while it goes on, held while the app is hidden until it shows; light / dark
  switched, or the base's background changed) and
  `theme` (the mode and the main colors, also as `--csvmax-*` CSS variables).
  With `canEdit` (the app's `edits: true`, and a key that can write: never with
  a read-only key or in the demo), `update(row, values)`, `addRow(table,
  values)` and `deleteRow(row)`: rows are the objects `rows()` gave, checked
  against the cells they had when read, so an edit never lands on another row
  (one that moved is still found; one changed since is refused); values are
  checked as typing them would be, and one that doesn't fit its column (text
  in a Number column, a Chips value off its list, a bad date, a formula
  column) rejects the call with the reason and changes nothing. Only cells and
  rows: no columns, types or tables. Each call is one step in that table's
  undo history and saves like any edit (formulas, links, lookups, the other
  apps' `change` events follow); ⌘Z / ⌘Y undo and redo it in the table, on the
  page around a view app (which then has Undo and Redo next to its view
  switcher), and inside the app's frame, which sends the keys over the bridge.
  Encrypted bases' apps can edit too (their tables are editable).
  Each version only adds to the one before, so apps written for 1 to 3 keep working.
- **The sandbox**: an app runs in a frame with `sandbox="allow-scripts"` (its own
  opaque origin: no CSVmax storage, server token or passphrase) inside a second
  one that holds its Content Security Policy: no `fetch`, WebSockets, beacons,
  images from URLs, forms, navigation, pop-ups, nested frames or workers;
  scripts, styles and fonts only from jsDelivr, unpkg and cdnjs (fonts from
  Google Fonts too). The helper also takes out WebRTC and resource hints
  (`<link rel="preconnect">`…), which no CSP covers. Talk is by `postMessage`
  only, and CSVmax answers only the app's own frame.
- **Encrypted bases** keep their apps (and their places) inside the `.base.enc`
  file, never as plain files: New app… puts the HTML there, Encrypt this base…
  moves a plain base's apps in (and offers their files for deletion with the
  rest), and Decrypt… writes them out as `.app.html` files again.

```yaml
apps:                        # in the base file, in button, view and icon order
  - name: Sales chart        # the button's and window's title; defaults to the file's name
    path: sales/Sales chart.app.html
    icon: chart-pie          # optional: any Lucide icon name; defaults to app-window
  - sales/Board.app.html     # a path alone is named after its file
  - name: Kanban             # a view of tables (not Table, Gallery or Text)
    path: sales/Kanban.app.html
    viewOf: [Orders, Customers]  # or one name; none of the base's tables: base-level
    edits: true              # may change cells and rows (Can edit data); off when left out
  - name: Order card         # on demand: opened only by Button columns
    path: sales/Order card.app.html
    onDemand: true           # then viewOf is left out
```

`edits: true` on an entry lets the app change data (Edit details' Can edit
data); without it the app is read-only.

