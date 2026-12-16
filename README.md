# CSVmax

A quick CSV viewer and editor in the browser. Open, drop or paste a file, browse
it as a table, fix a few cells, and download it again. Nothing is uploaded;
parsing happens in the page, and the file you were last working on is kept in
`localStorage` on your own machine. Or connect to your own simple file server
and work on files there, saved back as you edit.

It runs at [csvmax.com/app](https://csvmax.com/app).

Vue 3, Vite, [Tabulator](https://tabulator.info) for the table,
[CodeMirror](https://codemirror.net) for the text editor and
[Papa Parse](https://www.papaparse.com) for reading and writing CSV. The page
is about 120 KB gzipped, most of it Tabulator; the editor is another 100 KB,
fetched when the Text tab is first opened, [AlaSQL](https://alasql.org)
for SQL reports another 120 KB, fetched when that popup is first opened, and
[Jexl](https://github.com/TomFrost/Jexl) with [Formula.js](https://formulajs.info)
for formula columns another 54 KB, fetched with the first formula column.
[marked](https://marked.js.org) for Markdown columns is another 16 KB, fetched
with the first Markdown column, and [js-yaml](https://github.com/nodeca/js-yaml)
for CSVY another 15 KB, fetched when a CSVY file is opened or downloaded or its
YAML is shown. [Comark](https://comark.dev) for the rich reader (card popups
and the hover preview of Markdown cells) is another 100 KB, fetched the first
time one shows; then only what a document uses: [Shiki](https://shiki.style)
(about 60 KB, plus each language's grammar) for code with a language,
[KaTeX](https://katex.org) (78 KB) for math, [Pele](https://pele.run) (17 KB,
plus each diagram type's own chunk, the first time that type is drawn) for a
diagram. Base mode is about 17 KB, fetched when a base is first opened (or
listed in the Open file dialog); the full set of [Lucide](https://lucide.dev)
icons with their search tags (about 175 KB) only when Edit details' icon search
is used or a base names an icon that isn't one of the 44 suggested ones.

## Features

- **Table view** with row numbers. Columns size to their content, no
  narrower than 80 px and up to 320 px; longer text is cut off with an
  ellipsis and shown in full on hover. Both limits are only for the automatic
  size (on open, showing hidden columns, after a rename or type change): drag
  a column's edge to make it as wide as you like, or as narrow as 48 px. A
  new column (the **+**, Insert column, Formula column, a wider paste) starts
  at 160 px, wider if its name or cells need it; that start isn't kept as a
  width: once it has cells, or after a reload, it sizes to them. All of these
  widths grow and shrink with Zoom. Sort with the header arrow; a third click, or the "Sorted by"
  chip in the toolbar, goes back to file order. Edits, pastes, undo and redo
  and clean-ups sort again right away (so does a formula result changing a
  sorted formula column); the selected cell goes with its row and scrolls
  into view. The sort is remembered for the
  open file and resets when another is opened.
- **Gallery view**: check "Gallery view" in the "⋯ More" menu (per file, off
  to start with) and a Gallery tab appears next to Table and Text (you stay in
  the Table, the menu open). Each row the
  filters pass is a card, in the order shown, with a chosen column as its
  title (the first visible one to start with) and the fields under it as the
  table shows them: chips, typed formats, rendered Markdown, links, formula
  results and invalid values in red with the reason on hover. Every card is
  the same height: two lines for the title and, for each field shown, the
  lines its column needs, whatever one card's value holds: one for a single
  chip, a typed value, a URL, a formula or short text, two for multi-select
  chips, three for text that often runs past a line, four for Markdown (empty
  fields keep their space, longer values are cut off), and **+ New card** at
  the end is a card's size. Only the cards in view
  are drawn, so tens of thousands of rows scroll smoothly. The Gallery tab has
  its own toolbar: Open file, Undo / Redo, **+ New card** (adds a card at
  the end; Shift-click adds it at the top, and while Shift is held the button
  reads "+ New card at top"), **Customize cards** (the title, a column or
  **Row number**, which fields cards show and their order, by dragging the grips, one
  Markdown, Long text or Server path (to Markdown files) column as an opened
  card's main content, a **Main image** from a URL or Server path (to images)
  column, **Show main image on cards** and **Show only main image**), Filter and "⋯ More"
  (Gallery view) on the left;
  the Sorted by chip, the quick filter, **Card size** (S, M or L: Small,
  Medium or Large card width, per file and in CSVY) and Text size (the
  Gallery's own: card text, height and width follow it; the card popup has
  its own size and zoom, in Customize popup) on the right. Turn the
  Gallery off by unchecking "Gallery view" in "⋯ More" (the Table tab's or
  the Gallery tab's, which then goes back to the Table).
  Drag a card to move its row in the file (one ⌘Z
  puts it back); on a touch screen, hold a card for a moment to pick it up (a
  swipe scrolls, a tap opens it). Dragging is off while sorted, and with a
  filter on, rows it hides keep their places. Right-click a card for Open,
  **Duplicate card** (a copy just below it, opened) and **Delete card**.
  **+ New card**, in the toolbar or the tile after the last card, adds an
  empty row at the end of the file (or, Shift-clicked in the toolbar, at the top)
  and opens it; with a sort or filter on it shows last (or first) until its
  editing is done. One ⌘Z takes it out.
  A card whose title is empty shows "Row #N" (grayed) instead.
- **Image-only gallery**: with a Main image, **Show only main image** in
  Customize cards makes each card its image alone, whole (no title, fields
  or cover band; fields and cover are grayed in Customize cards, with a note,
  and Title stays as it is, marked "shown on hover": it is the card's hover
  tip and the popup's title), laid out
  in justified rows as on Google Photos or Flickr: a card is as wide as its
  image's proportions make it, and each row is scaled to fill the width, so
  row heights vary a little around a target height that Card size sets (S,
  M or L); the last row is never taller than the target. Only cards on
  screen load their image (Server path images are downloaded once per open
  file, as covers are). An image not loaded yet is a square, and its card
  takes the image's proportions once it loads, the rows reflowing; the
  proportions are kept while the file is open, so scrolling back shows the
  same layout. Hover a card for its title; click it to open the popup. A
  card with no image, or a broken one, is a gray square with the title (or
  the file's name). **+ New card** stays last, a square as tall as its row.
  Only the rows in view are drawn, so large files scroll as they do with
  other cards. On or off per file, in CSVY too.
- **Thumbnails**: on S and M cards, image-only cards and covers load a
  Server path image's thumbnail instead of the image when the server has
  one: Highland's thumbnails module and CSVmax's own server (Cloudflare)
  keep 320 px WebP thumbnails, `GET /` marks the images that have a current
  one with `"thumb": true`, and `GET <url>/<key>?thumb` sends it (a public
  link loads its own `?thumb`). CSVmax makes them in the browser (neither
  server decodes images): when Upload…, Server files or Add image sends an
  image, and, with a read-write key, the first time a card or Server files
  shows an image that has none (two at a time), then keeps them with
  `POST <url>/<key>?thumb&of=<uploaded>` (Highland takes WebP ones only, so
  not Safari's, which are JPEG).
  Which images have one is read from the list once per open file or base.
  An image without a thumbnail, or whose thumbnail can't be downloaded or
  read, loads whole, so a card never breaks over it. L cards always load
  the image itself (320 px looks soft at that size on a high-density
  screen), and so do the card popup and its side image. A thumbnail and
  its image are kept apart, each downloaded once per open file: going from
  S or M to L downloads the images, and back again shows the thumbnails
  already there.
- **Card popup**: click a card to see every field, larger; ← and → go to the
  previous and next card, Esc closes. Click a value to edit it with the
  table's own editors (date and time pickers, chips with their options,
  Markdown and URLs as their text; formula columns only show); edits change
  the CSV, undo with ⌘Z, and the table, summaries and formulas follow. With a
  main content column, the popup reads like a document: that column rendered
  on the left with an Edit button for its source (⌘Enter saves), the other
  fields in a sidebar. The main content and every Markdown field in the
  sidebar are rendered with Comark: GFM tables,
  task lists and strikethrough, alerts (`> [!NOTE]`, `[!TIP]`, `[!WARNING]`…),
  footnotes, math (`$…$` and `$$…$$`), ```` ```mermaid ```` diagrams (every
  diagram type Mermaid has, drawn by Pele; one with a mistake shows its source
  and the line and column of the error), images (scaled to the reader's width;
  one that fails to load shows its alt text) and code highlighted in its
  language, in the light or dark theme; wide tables and diagrams scroll
  sideways. Of raw HTML only these render (the rest is text): `<code>…</code>`
  as inline code, `<sup>…</sup>` and `<sub>…</sub>` as superscript and subscript
  (with Markdown inside them rendered; nested up to four deep), `<details><summary>…</summary> … </details>` as a section
  closed until its summary is clicked, with Markdown inside it rendered, and
  `<img>` with only `src`, `alt`, `width` and `height` (pixels or a
  percentage; never wider than the reader, keeping its proportions). Other
  attributes are dropped, other tags and ones not closed where they should be
  stay text. Links only go to http, https and mailto.
  Images in the popup and the hover preview load from their URLs (http, https
  or data:, sending no referrer). Edit turns the reader into a text box as tall as it, and
  Done goes back to where you were in both. The popup always fits the window:
  its header and **Delete card** stay in view, and the reader and the sidebar
  scroll each on their own (on a narrow window, as one page).
  A Server path main content shows the `.md` file the cell names, read from
  your server (only a path ending in `.md` is read; a missing file is flagged
  with **Write it**). Its path is above it: click it to pick another file.
  **Edit** edits the file itself: nothing is written while you type, and
  **Done** (⌘Enter) writes it to the server once. Before writing, the
  server's size and time for the file are compared with the ones it was read
  with, as for the open file; when they differ you pick **Reload theirs**,
  **Overwrite with mine** or **Save mine as a copy…** (a path to give it,
  `<name> copy.md` to start with; the cell then names the copy, one ⌘Z in
  the table). A save that fails keeps the editor open with your text and the
  reason ("Not saved: couldn't reach the server"). Esc gives up as in a
  Markdown field; going to another card or closing with unsaved changes asks
  first. ⌘Z in the table never undoes a file save.
  A **Main image** (Customize cards) sits at the top of the fields sidebar
  when there is main content, and without one gets a sidebar of its own on
  the left, the fields to its right; it scales to the sidebar's width,
  keeping its proportions, up to about half the popup's height. An empty
  cell shows a gray box, a broken image the same box with the file's name
  (and why, such as a missing file or a server that sent text). Click it to
  see it full size over the popup; Esc or a click closes that. With **Show
  main image on cards** (off to start with) every card shows it as a cover
  on top; only cards on screen load theirs. URL images load as Markdown
  images do (http, https or data:, lazily, sending no referrer); a Server path
  image is downloaded once with the token and reused while the file is open.
  **Customize popup**, at the bottom right of the popup (the Gallery's and
  the table's row popup), picks its **Title** (a column, or **Row number**:
  "Row #N"), **Main content** and **Main image**; it is the same setting as
  Customize cards' pickers, the open popup follows a change at once, and one
  ⌘Z undoes it (here or in the table). It also has the popup's **Size** (S:
  its usual width; M: wider, about 960 px; L: nearly the whole window, about
  92% of its width and height; each shrinks to fit a smaller window) and
  **Zoom** (− / + from 70% to 200%, click the percentage to reset), which
  scales everything in the popup: text, fields, the Markdown reader and
  images. Size and zoom are the same for the Gallery's popup and the table's
  row popup and for every file in this browser (and saved in CSVY); the
  table's and the Gallery's text sizes don't change them, nor they those. The table's row popup uses it whether
  the Gallery is on or off. With none chosen the title is the first visible
  column, and an empty title shows "Row #N". **Delete card**, at the bottom, deletes the row without
  asking (a note offers Undo, and ⌘Z works too) and goes on to the next card.
- **Open a row** from the table in the same popup: the expand icon after a
  row's number (it shows on hover; always on a touch screen), **Expand row**
  at the top of a cell's or a row number's right-click menu, or Shift+Space
  on the selected cell. It is titled, and shows main content and a main
  image, as Customize popup (or Customize cards) says, Gallery on or off,
  and shows every column. ← and → go through the rows as the table shows them (sorted and
  filtered), columns hidden in the table show marked "hidden in table", and
  edits are table edits (⌘Z undoes them, here or in the table). Esc closes
  it and the table scrolls to that row; **Delete row** deletes it.
- **Last tab**: each file opens on the tab (Table, Gallery or Text) last used
  on it, kept with its view, in CSVY and, for server files, per path. A file
  with none opens on the tab last used on any file; Gallery falls back to
  Table when the file's Gallery view is off.
- **Toolbar** on one line: on the left Open file, Download, Copy as, Undo /
  Redo, Hide columns, Filter, SQL reports, Formulas, Review suggestions and a
  "⋯ More" menu with Header row, Gallery view and Delimiter; on the right the
  Sorted by chip, the quick filter box (it widens while in use), Row height
  and Text size. A dot on "⋯ More" says the delimiter was set by hand or
  Header row differs from what the first row looks like ("first row looks
  like data / names" next to it). When your setting is right, ✕ beside that
  hint hides it and its dot for this file (kept with its view and in CSVY);
  it shows again when the first row changes or Header row is toggled. In a narrow window,
  items that don't fit move into "⋯ More" instead of wrapping: the left
  side's menus first, the rightmost first, and Row height (Card size) and
  Text size last. In the Gallery tab "⋯ More" only shows then.
- **Zoom** the text from 70% to 200% with − / + in the toolbar (click the
  percentage to reset). The Table and Gallery tabs each have their own level:
  the table's scales the grid, the Gallery's the cards (not the card popup,
  which has its own zoom in Customize popup); the rest of the page stays as
  it is. Both are remembered and saved in CSVY.
- **Editing** like a spreadsheet: click to select, then type, press Enter or
  double-click to edit. A table opens with nothing selected; the first arrow
  key selects its first cell. While editing, Enter saves and moves down a row
  (on the last row it stays), Shift+Enter saves and moves up, Tab and
  Shift+Tab save and move right and left; Escape cancels. In Long text and
  Markdown cells Shift+Enter (or Alt+Enter) adds a line break instead; other
  cells are one line. In a Chips cell, Enter picks the highlighted value
  (see Chips). When the edit sorts the row
  elsewhere, the selection goes to the row that was below it. ⌘Z / ⌘Y undo
  and redo.
- **Copy, cut and paste** work on the selected cells as tab-separated text,
  the way Excel and Google Sheets copy, so blocks go back and forth with
  them; right-click a cell for Copy, Cut, Paste and Clear cells too (Esc closes a
  cell's, row's or header's menu and leaves the keys with the table). Copy
  takes the cells as shown (sorted, filtered, formula columns as their
  results). A paste starts at the selection's top-left cell and lands on the
  visible columns, skipping formula and Auto-number columns; one wider than
  the columns to the right asks "Add N new text columns?", one taller than the rows below
  asks to add rows (declining leaves the extra cells out). One copied value
  pasted onto several selected cells fills them all. Pasted text is read as
  typed text is: a Number or Date column's in its format (text it can't read
  is kept and flagged), a chips option in its spelling, and a value that
  isn't an option is skipped when the column doesn't allow new values. ⌘X cuts (copy, then clear), and
  Delete or Backspace (the Mac's delete key) clears, whole columns selected by
  their headers too; while a cell is edited they delete text. Each paste,
  fill, cut or clear is one ⌘Z, with the rows and columns it added, and the
  status bar says what happened ("Pasted 12 cells").
- **Rows and columns**: right-click a row to insert, add (at the end) or delete rows (or every
  selected or checked row at once; one ⌘Z brings them all back). A header's
  right-click menu has Edit field…, Hide, Clean up, Freeze, Insert ▸ (Column
  left, Column right, Formula column…) and Delete; inserting and deleting are
  each one step ⌘Z undoes. Undoing a delete puts the column back in its place
  with its cells, name, field type and settings, width, summary, hidden and
  frozen state, and formulas that used it as they were; ⌘Y deletes it again. Double-click a header to open its Field settings with the name
  selected, so renaming is double-click, type, Enter. Adding, deleting,
  moving or renaming a column keeps the widths you dragged. The **+** right of the last header adds a column at the end: give it a
  name ("Column 5" to start with) and a field type from a grid with each
  type's icon (Formula… opens the formula settings); its header is
  then selected. **+ Add row**, always there under the rows and above the
  summary row, adds an empty row at the end of the file and starts editing its
  first visible cell. Hold
  Shift and it reads **+ Add row to top**: Shift-click (or Shift+Enter on it)
  adds the row as the file's first, scrolls up and edits it (on touch, use
  Insert above). With a sort or filter on, the new row opens in the row popup
  instead, to fill in all its fields there (an empty filter doesn't count: a
  rule still waiting for its value, or a quick filter of only spaces; "is
  empty" and "is not empty" need none and do): in the table it stays at the
  bottom (or top) until its first edit, then sorts and filters like any
  other, so it would move away or be hidden after one cell. Insert row above /
  below opens the new row in the popup too while sorted (a filter doesn't
  hide it there). Each is one step ⌘Z undoes.
- **Check rows** with the checkbox next to the row number (it shows on hover).
  Shift-click checks or unchecks every row in between, and the box above the row
  numbers checks all shown rows, or clears them. Right-click a checked row to
  delete all the checked ones. ⌘C right after checking rows, or with the
  selected cell in a checked row, copies the checked rows whole ("Copied 5
  rows"): every visible column in its order, the rows as shown (sorted,
  filtered), tab-separated like a cell copy, without the header row; the cell
  menu's Copy then reads "Copy 5 rows". A selection outside the checked rows
  copies just its cells, and ⌘X, Delete and Backspace always act on the
  selected cells, never on whole checked rows. Checked rows are only marked: the checks aren't
  saved, and are forgotten when the text is edited or another file is opened.
- **Move rows** by dragging the grip left of a row's checkbox, with a mouse or
  a finger (on a touch screen the grip and checkbox always show; swiping
  anywhere else scrolls); dragging a checked row takes every checked row along,
  in their order. As with columns, the file
  itself changes and ⌘Z undoes it. The header row always stays first. With a
  filter on, the rows it hides keep their places. Rows can't be dragged while
  the table is sorted (clear the sort to go back to file order first), except
  into another group while grouped (see Group).
- **Move columns** by dragging their headers: click a header to select the
  column, then drag it. The file itself changes: the Text tab, the download and
  the saved copy all follow the new order. ⌘Z undoes a move like any edit.
  Hidden columns stay where they are among the rest.
- **Freeze columns**: "Freeze up to here" in a header's right-click menu keeps
  that column and those left of it in place while the rest scroll sideways;
  click it again, or "Unfreeze columns", to let them go. Row numbers are always
  frozen. Columns can't be dragged across the freeze line. Like hidden columns,
  freezing is remembered for the open file and resets when another is opened.
- **Header row** toggle, in the "⋯" menu. Off, the first row becomes data and columns are named
  A, B, C… Toggling renames the columns by position and their settings go
  with them: field types, hidden, widths, freeze, sort, filters, summaries,
  the Gallery's title, fields and main content, and formulas' references.
  Saved SQL report queries are left as they are.
- **Delimiter**, in the "⋯" menu: detected automatically (comma, semicolon,
  tab, pipe), or set by hand. Downloads keep the delimiter and line endings the file came with.
- **Field types**: every column has one field type, set in its **Field
  settings** (double-click the header, "Edit field…" in its right-click menu,
  or the **+** column). A small muted icon before each header name shows it.
  The dialog has the name at the top (focused and selected), the types on the
  left by group, and the picked type's settings on the right:
  - Text: **Text** (the default; one line, Enter saves; line breaks a cell
    already has are kept and show as spaces), **Long text** (Shift+Enter for a
    new line; wraps in Medium and Tall rows), **Markdown**, **URL**, **Email**,
    **Chips** and **Server path**.
  - Number: **Number**, **Currency**, **Percent**, **Auto-number**.
  - Date & time: **Date**, **Date & time**, **Time**.
  - **Duration**.
  - **Checkbox** and **Rating**.
  - Computed: **Formula**, **Button**.
  - Links (a base's CSVY tables only): **Link**, **Lookup**, **Rollup** (see
    [Links between tables](#links-between-tables)).

  Changing the type is one step ⌘Z undoes (Field settings saves the name and
  the type together). Types are part of the view, follow a column when it is
  renamed or moved, are kept per file in this browser and in CSVY, and reset
  when another file is opened. The file only ever holds the cells' text.
- **Number, date and time formats**: each number, date and time type has its
  format: decimals, thousands separator and decimal
  mark; a currency symbol before or after the amount, picked from about 40
  currencies found by symbol, name or ISO code (picking one also sets its usual
  position and separators: $1,234.50, 1.234,50 €, 1 234,50 zł), or any symbol
  typed in; a date pattern (YYYY-MM-DD, DD.MM.YYYY, MM/DD/YYYY, DD/MM/YYYY,
  D MMM YYYY, Friendly D MMMM YYYY like 11 November 2026, MMMM D, YYYY and more;
  month names in English); a 12-
  or 24-hour clock with or without seconds; h:mm or h:mm:ss. The dialog shows
  an example and what applying it will do. The cells hold the text as it is
  shown: a Currency column has `$1,234.50` in the file. Applying a type rewrites
  the cells whose meaning is clear in the new format (2024-03-05 → 05.03.2024,
  1234.5 → $1,234.50) as one step that ⌘Z undoes; cells it can't read for sure
  (03/04/2024 could be March or April, `abc`, a value that would lose decimals)
  are left as they are and shaded red, with the format expected in the tooltip.
- **Show decimals** (Number, Currency, Percent, a formula's number format, and
  a rollup's Sum, Average, Min or Max) rounds what cells show, without touching
  the file: a Currency column with Decimals 2 and Show decimals 0 holds
  `$1,234.56` and shows `$1,235`. It can only show fewer decimals than Decimals
  (with Decimals Any, 0 to 6). Editing a cell shows the full value; the row
  popup and Gallery cards show the rounded one, except while editing. Copy as
  SVG and Markdown copy what's shown. The file, Download, ⌘C, SQL, filters,
  sorting and summaries all use the full value. It is kept with the column's
  type (`showDecimals`), only when set.
  Date columns' cells open a calendar under the cell (on the cell's date or
  today; it flips above the cell near the bottom of the window): ‹ › change the
  month, click the month's name to pick a month and year, Today picks today,
  and ↓ steps into the days, where the arrow keys move a day or a week, Page
  Up / Page Down a month and Enter picks. Time columns list the times every
  half hour, in the column's 12- or 24-hour clock, scrolled to the cell's; ↓ ↑
  step through them. Date & time columns show both side by side. Typing stays
  first: the calendar follows what you type ("sep 3 2026", "03.09.2026"), any
  time can be typed, and picking writes the column's format. Weeks start on
  the browser locale's first day (Monday when it doesn't say). Duration
  columns keep the plain text box.
  The cell editor takes any format it can read and saves the column's: type
  1234.5 in a currency column, 2024-03-05 in a date column, 2pm in a time
  column or 1h 30m in a duration column. ISO 8601 timestamps
  (`2026-11-02T00:16:20.534Z`, `2026-11-02T02:16:20+02:00`, also `+0200`,
  `+02` and `z`) are read as their moment's wall-clock time in UTC, the same
  for every viewer: both are 2 Nov 2026 00:16:20. Typed, pasted or converted
  into a Date & time column they are written in its format
  (`2026-11-02 00:16:20`, or `2026-11-02 00:16` without seconds): the time
  zone and the fractions of a second are dropped, and so are the seconds when
  the column has none. A Date column takes their UTC day. Plain text with
  seconds (`2026-11-02 00:16:20`) still isn't cut to fit a column without
  seconds, and zone names (`UTC`, `CET`) aren't read. Review suggestions
  offers Date & time (YYYY-MM-DD, 24-hour) for a column of such timestamps.
  Within a family a value keeps its
  meaning: a percent is its digits (`12.5%` is 12.5, not 0.125 as in Excel),
  so switching a column from Percent to Number to Currency goes 12.5% → 12.5
  → $12.50 and back, a bare 7 becomes 7% when a column turns Percent, and a
  date keeps its moment between Date and Date & time. Switching to another
  family converts what reads unambiguously and marks the rest. Text it can't read is refused, with the
  reason under the cell. Sorting goes by the values (amounts as numbers, dates
  and times in time order, cells that can't be read last), and so do greater
  than, less than and the like in the filter.
- **Auto-number** columns number the rows: whole numbers (`12`, written as
  plain digits) that CSVmax writes. Every new row gets the column's largest
  whole number + 1 (1 in an empty column), however it is added: + Add row
  (and Shift for the top), Insert row above / below, rows a paste adds,
  + New card (and Shift), Duplicate card; ⌘Z on the add takes the row and its
  number away. No counter is kept: deleting the row with the largest number,
  or undoing its add, hands that number out again. Its cells can't be edited:
  typing, the cell editor, paste (a block skips the column, as with formula
  columns), cut, Delete, fill and the card popup leave them as they are, and
  it has no Clean up menu. To change them, make it a Number column again in
  Field settings. Making a column Auto-number checks it first: every filled
  cell has to be a whole number (`1,234` becomes `1234`) and no number may
  repeat; otherwise Field settings says which ("Row 14: “abc” isn’t a whole
  number", "12 appears in rows 3 and 9", rows counted in file order) and won't
  save. Empty cells get the next numbers in file order, in the same ⌘Z step.
  An Auto-number column added with the **+** is numbered 1, 2, 3… down the
  file. A cell that later stops being a whole number, or repeats another
  row's (an edit in the Text tab), is shaded red, and new rows go on from the
  largest whole number. Filters, sorting, summaries, formulas and SQL see the
  cells as numbers; it is saved as `type: autonumber`.
- **Checkbox** columns show a box per cell. A click on the box, or Space or
  Enter on the selected cells, toggles it (several selected boxes: all checked,
  or all unchecked when they all are); a click elsewhere in the cell only
  selects it. Cells are written in the column's style, set in Field settings
  under **Written as**: `true` / `false` (the default), `TRUE` / `FALSE`,
  `yes` / `no`, `Yes` / `No`, `1` / `0`, or `x`, `✓` or `checked` with a
  blank cell for unchecked. A blank cell is always unchecked. Any style reads
  the usual spellings in any case (true / false, t / f, yes / no, y / n,
  1 / 0, x, ✓, ✔, ☑, ✅, checked / unchecked, on / off, `[x]` / `[ ]`) and a
  typed, pasted or app-written one is saved in the column's style; anything
  else (`maybe`) is left as it is and shaded red. Making a column a Checkbox
  picks the style most of its cells are already written in, so a file of
  `TRUE` / `FALSE` keeps that. Filters have **is checked** and **is not
  checked**, sorting puts unchecked before checked, Group by shows a box and
  "Checked" / "Unchecked" (blank cells in the unchecked group), and the
  summary row offers **Count checked** and **Count unchecked**. Formulas see
  TRUE or FALSE (a blank one FALSE), SQL and apps 1 or 0 (a blank one 0).
  Saved as `type: checkbox` with `style`.
- **Rating** columns show stars, 1 to the column's **Stars** (5 by default,
  up to 10). The file holds the number (`4`), a blank cell for no rating. A
  click on a star sets the rating, a click on the current one clears it;
  hovering lights the stars up to the pointer. With cells selected, 1–9 rate
  them and 0, Delete or Backspace clear them. Typing, paste and conversion
  read `4`, `4.0`, `4/5` (out of the column's stars), `★★★★☆` and `4 stars`;
  `0` becomes blank; `4.5`, or more stars than the column has, is left as it
  is and shaded red. Making a column a Rating picks enough stars for its
  largest whole rating (an 8 gives 8). Filters compare it as a number, it
  sorts by its number with unrated cells last, groups show its stars, and
  the summary row has Sum, Average, Min, Max and Range. Formulas, SQL and
  apps see the number (blank: nothing / NULL / `null`). Saved as `type:
  rating` with `max`.
  Both edit without an editor, also in the row popup and on a card's popup
  (click, or the keys with the field focused); Gallery cards show the box or
  the stars. Paste, fill, ⌘Z / ⌘Y and Clear cells work as for any column.
  Copy as SVG draws boxes and stars as the grid does; Copy as Markdown writes
  `✓` (or nothing) and `★★★☆☆`.
- **Chips** show a column's values as colored tags. Each Chips column has an
  ordered list of **options**, each a name and a color, kept with the column's
  settings; cells hold the names as plain text. An option keeps its color
  until you change it, so adding a value never recolors the others. Field
  settings lists the options as Airtable does: a swatch per option opens the
  palette (blue, cyan, teal, green, lime, yellow, orange, red, pink, purple,
  indigo, slate, gray; light chips in either theme), the name is edited in
  place, the grip drags it elsewhere in the list (the cell editor lists them in
  that order), × deletes it, and **+ Add option** (or Enter in a name) adds
  one. A new option gets the next color in palette order that is used least,
  any of the 13; once all are used they come round again.
  Common words get the color you'd expect as they become options (added,
  typed, pasted, or moved over from an older file), whatever their case: yes,
  true, done, approved in green; no, false, failed, blocked in red; critical
  → high → medium → low from red through orange and yellow to slate; todo /
  open in blue, in progress / review in purple, pending / on hold in orange,
  closed / archived in gray; hot, warm, cold, cool; n/a, unknown, none in
  gray. After that they can be recolored like any option. The settings switch
  between single and multi-select (a comma-separated list, "frontend, auth",
  is one chip per item; in Medium and Tall rows a cell's chips wrap onto as
  many lines as the row shows) and have **Allow new values**:
  - On (the default), a value typed or pasted into a cell that isn't an option
    joins the list at the end with the next color, and keeps it from then on.
    Turning it on adds the values cells already hold, in the colors they show.
  - Off, only the options can be picked, and cells holding other values are
    shaded red, with a tooltip saying which (they keep a color of their own
    meanwhile). **Add values from cells** adds them to the list.

  Deleting an option that cells use asks first ("Remove “Maybe” from 14
  cells?"): single-select cells holding it become empty, multi-select cells
  lose just that item. Renaming one cells use asks whether to rename it in the
  cells too ("Rename in cells") or leave them ("Keep cells": the old name is
  then a value that isn't an option). Either way the settings and the cells
  are one step ⌘Z undoes; so are a recolor, a reorder and an add.
  A column saved before options (`extra` or `dictionary` in its entry) gets
  its options when it is first opened, each in the color it showed until
  then, so nothing changes on screen; the next save writes `options`.
  A value written into a file outside CSVmax (another app, a text editor)
  that isn't an option yet shows the color it would get until CSVmax next
  saves the file and adds it.

  **One color for every chip** (off by default) paints all of the column's
  chips slate instead of their options' colors, in cells, cards, the
  popups, the editor's list and Copy as SVG; the options keep their colors for
  when it is off again. It is saved as `oneColor: true`.
  Editing a Chips cell (double-click, Enter or typing on it, in the table, the
  row popup or a Gallery card) keeps its chips showing and opens a list under
  it: a filter box (a key typed on the cell starts it), then a blank row that
  clears the cell, the column's options in their order with their counts and
  a check on the ones the cell holds, and, with new values allowed, an "Add
  option" row (showing the color it will get) when the typed text matches no
  option exactly. Single select saves and closes on
  the first pick (Enter or a click); Esc or a click outside leaves the cell as
  it was. Multi-select checks and unchecks, staying open, and saves when it
  closes: Esc, a click outside or Tab mean done. Up and Down move through the
  list; Enter on a pick (single select) moves down a row, Tab saves and moves
  right.
- **Server path**: a path to a file on your server from its root, as SQL
  reports name files (`personal/books/notes/dune.md`). Its settings have
  **Files to pick**: All files (the default), Images, Markdown files, or
  Folders only (folders are the ones files are in, from their paths). Cells
  and cards show a chip with the file's (or folder's) icon and name, the
  whole path in the tooltip; images never load in the table or on cards
  (only a card's cover, when asked for). Editing opens a file picker over
  the page with a tree of folders and a search, only the kind the
  column takes, and a **Path** box to type or change the path by hand. Not
  connected, it says "Connect to your server to browse files" with a
  **Connect** button (the URL and token right there); the Path box works
  either way. Hovering a cell shows its path, and for a path ending in `.md`
  the file itself, downloaded then and rendered as a Markdown cell's
  preview is. In the card popup a `.md` path shows the document, an image
  path the image (downloaded with the bearer token; the server has to keep
  binary files: Highland's `binary` module, else a clear message says it
  sent text or refused), and a path that isn't on the server is flagged
  "Missing". When files are renamed or moved, cells keep the old path. The
  file holds the path as text, and so do filters, sorting and SQL reports.
  - **Allow multiple**: a cell holds several paths, one per line (paths and
    URLs can contain commas). The picker checks and unchecks files with a
    click, and its **Paths** box holds one per line. Cells and cards show a
    chip with the name for one file and a paperclip with "3 files" for several (all of
    them in the tooltip); the card popup lists each with a thumbnail. Main
    image and main content use the first file.
  - **Upload…** (in the picker) opens CSVmax's uploader, on every server
    (Highland, CSVmax's own, a local folder from `npx csvmax`). What it
    uploads fills the cell (added to it with Allow multiple). It opens in the
    column's **Upload folder** when one is set (typed, or picked with
    **Pick…**, folders only), else the folder of the cell's first path, else
    the folder the column's paths are in most. Its code is fetched with the
    first Upload…. Pick the folder in the server's tree (or make one
    with **New folder…**; it exists once a file is in it), then drop files on
    the dialog or **Choose files…**. Only the column's kind is uploaded
    (images, Markdown, or `.csvy` for a base's tables; anything else is listed
    as refused), and a name already in the folder gets a number (`photo
    2.jpg`) unless **Replace files with the same name** is checked.
    **Optimize images** (on by default, remembered in this browser) makes
    PNG, JPEG, WebP, AVIF and BMP images smaller first, in the browser:
    at most 2560 px on the longest side, JPEG and WebP recompressed at 85%,
    AVIF and BMP turned into WebP (JPEG in Safari), PNG kept lossless, and
    EXIF (GPS location, camera details) left out, its orientation applied
    first; the list shows both sizes. SVG and GIF go as they are. Upload
    sends each file with `POST <url>/<key>` (up to 10 MB), and once
    all are there their paths fill the cell; when some fail, **Try again** or
    **Use the N uploaded**. With Store public URLs the paths are then made
    public as picked ones are. Where the server keeps thumbnails (whoami's
    `thumbnails` module: CSVmax's own and Highland), each image gets one, made
    in the browser. For images and All files, **Add image…** opens the
    **Add image** window (see Server files) on the folder picked, to set one
    image's format, quality and size by hand; the image it uploads is the
    cell's pick at once (with Allow multiple, once the list's other files are
    uploaded too). It isn't offered to a read-only key or a server whose whoami
    says it keeps text only. It has no Folders only: there, the picker has
    no Upload….
  - **Open uploader first** (off to start with): double-click, Enter, or a
    click on the field in the card or row popup opens the uploader straight
    away, in the Upload folder, so a file dropped on it (or uploaded with
    its buttons) fills the cell once Done is pressed. Its **Pick or type a
    path…** button goes back to the picker with its Path box; closing it
    leaves the cell as it was. With Files to pick set to Folders, the picker
    opens as before.
  - **Store public URLs**: a pick or upload makes the file public on the
    server (`POST /<path>?public`, or the link it already has, a public
    folder's included) and writes its public URL (`…/p/<id>/name`) instead of
    the path. Previews then load the public URL, and covers and thumbnails
    its `?thumb`, without the token; the link follows renames and moves in
    Highland. A public `.md` main content is read, not edited. Turning it on
    for a column that has paths asks first ("Make 6 files public? … Anyone
    with a link can open the file") and then makes them all public and
    writes their URLs, one step ⌘Z undoes (the links stay on). If the server
    refuses (a read-only key, the public module off), nothing is written and
    the picker, the frame or the status bar says why. Turning it off keeps
    the URLs.
- **URL** and **Email** show cells as links with a small open icon. Clicking
  the text or the icon opens it (a URL in a new tab, an email address as a
  `mailto:` link); clicking elsewhere in the cell selects it, and double-click
  or Enter edits the text. In URL columns `https://` and `http://` addresses go
  as written, a bare domain (`example.com/docs`) gets `https://`, and an email
  address becomes a `mailto:` link; anything else (`javascript:` links, plain
  words) shows as text, shaded red with "Not a link" in the tooltip. Email
  cells that aren't an address (`beta@example`) are shaded red with "Not an
  email address". The file keeps exactly
  what was typed: filters, sorting, summaries and SQL reports use the text,
  Copy as Markdown writes `[text](url)` and Copy as SVG draws links in the link
  color.
- **Markdown** shows a
  column's cells as Markdown: bold, italic, strikethrough, inline code, links,
  lists, headings and line breaks. Tables, diagrams, code blocks, block math,
  alerts, images and `<details>` sections show in cells and on cards as small
  chips (`[ Table: 3 rows ]`, `[ Diagram ]`, `[ Code: python ]`, `[ Math ]`,
  `[ Note ]`, `[ Image: alt ]`, `[ Details: summary ]`); `<code>…</code>` is
  inline code, `<sup>…</sup>` and `<sub>…</sub>` superscript and subscript (also in
  Copy as SVG), and an `<img>` is an image's chip; inline math and footnote markers show as written. Rows keep their
  height (on one line, a cell's blocks run on with an ellipsis); hover a
  cut-off cell, or one with a chip, to see the whole document rendered as in
  the card popup, in a box that scrolls (the first hover may show the cell's
  own rendering while the reader loads). The file only ever holds the Markdown source: the editor shows it
  (Shift+Enter for a new line), and search, the quick filter, column filters,
  sorting and SQL reports all work on it. Copy as SVG draws the text without the
  syntax, with the same chips' labels. Nothing in a cell can reach the page: raw
  HTML other than those three shows as text, images are never loaded in cells or on cards, and links
  only go to http, https and mailto addresses, in a new tab. Markdown and Long
  text columns, and Server path ones to Markdown files, can be a gallery
  card's main content.
- **Formula columns**: Insert ▸ Formula column… in a header's right-click
  menu (or Formula… in the **+** column) adds a column worked out from each row, like `Price * Qty`. Name columns
  as they are, or in braces when the name has spaces or other characters:
  `ROUND({Unit price} * Qty, 2)`. Excel's functions work, in any case (SUM,
  ROUND, IF, CONCAT, LEFT, DATE, TEXT and the rest of
  [Formula.js](https://formulajs.info)), as do `&` to join text and `=` and `<>`
  to compare; a leading `=` is ignored. Number-like cells are numbers, empty
  ones count as 0 or "", and cells of typed columns are their values, as in
  Excel: Number, Currency and Percent cells are numbers (`$1,234.50` is
  1234.5; a percent is its digits, `12.5%` is 12.5, in a Text column too, so
  divide by 100 for a rate), dates are dates (`Day + 1` is the next day, one
  date minus another the days between, and `YEAR`, `MONTH`, `DATEDIF` work), a
  time of day is a fraction of a day (`Day + Start` is that day at that time),
  and a duration is its seconds. Its Field settings suggest
  examples from the file's own columns and previews the first rows' results
  and their type. When the results are numbers or dates it offers any format
  of their family, the same as a typed column's (Number, Currency or Percent;
  Date, Date & time or Time), and the
  column shows its results that way and sorts by their values. Any result can
  show as **Chips** instead: one chip, or for a result with commas (`Area & ",
  " & Team`) a chip per part, spaces trimmed and empty parts dropped. Its
  settings keep a list of values with their colors, edited as a Chips
  column's options are (the same palette, and a new value's color picked the
  same way); **Add values from results** fills it with the values the formula
  gives now (in the first 5,000 rows). A result not in the list is a gray
  chip. Such a column shows chips wherever a Chips column does (cells, cards,
  the popup, tooltips, group headers, Copy as SVG), groups and filters as a
  multi-select one (has, doesn't have; a group per combination, in the list's
  order) and sorts by its chips' text, blanks last; Copy as Markdown, SQL,
  apps and downloads get its result text. Results update
  as the data changes and can't be edited by hand. A formula that can't be
  worked out shows an error code in the cell (`#VALUE!`, `#DIV/0!`, `#NAME?`
  for an unknown column), shaded red like a chip that isn't one of its column's options,
  and the tooltip says what went wrong. Sort (numbers as numbers), filter,
  hide, move and freeze a formula column like any other; double-click its
  header (marked Σ) to edit or rename it. When some of its cells are errors,
  a small red count shows on the header. Renaming a column a formula
  uses updates the formula. Formula columns are only part of the view: the
  file, the Text tab and downloads never have them, and moving one leaves the
  file as it is. Like hidden columns they are remembered for the open file and
  reset when another is opened. A formula can use other formula columns, as
  their results, whatever their order in the table (`Total * (1 - Discount /
  100)` with Total a formula column); formulas that use each other in a circle
  show `#CYCLE!`, and the tooltip and the dialog name the circle ("Circular
  reference: Net → Total → Net"). Deleting a formula column that others use
  turns their references into `#REF!`; ⌘Z puts the column and their formulas back.
  Switching a column between data and Formula in Field settings asks first:
  a data column turned Formula leaves the file (its cells are gone, worked
  out by the formula instead), and a Formula column turned any other type
  writes the results it shows into a real column of the file. Either is one
  step ⌘Z undoes.
- **Button columns**: Insert ▸ Button column… in a header's right-click menu
  (or Button… in the **+** column), or Field settings → Button, adds a button
  to every row, worked out per row like a formula and, like one, not in the
  file. Its **label** is fixed text (Open, Track) or a formula per row (`"Track
  " & {Order}`, the fixed text when it gives nothing). Its **action** is
  **Open URL** (a formula's result, read as a URL column reads a link: a bare
  `example.com` gets https://, opened in a new browser tab) or, in a base's
  table, **Open app** (one of the base's apps, given a parameter: a formula's
  result, or by default the table's name and the row's first cell, `Orders:
  1042`; see [Apps](#apps)). A row whose URL or parameter formula is empty or
  fails gets a grayed-out button whose tooltip says why. Buttons show in the
  grid, the row popup (and row windows) and on Gallery cards; a press on one
  never edits the cell or opens the card. Each cell's text is the button's
  target (its URL or parameter): that is what filters, sorting, Current view
  downloads, SQL and `csvmax.rows()` see. Copy as Markdown writes an Open URL
  button as `[label](URL)` and an Open app one as its label; Copy as SVG draws
  the label. The column is stored with the view (CSVY `types:`) as `{ type:
  button, label, labelFormula?, action: url | app, url | app and param?,
  after }`, and renaming a column its formulas use rewrites them.
- **Copy prompt for AI**, in a formula's Field settings, the SQL popup and
  the SQL reports dropdown, shows a read-only box with a prompt for any AI assistant and
  copies it; nothing is sent anywhere. The formula prompt explains the formula
  language (Jexl with Excel's functions, braces for names and their escapes,
  `&`, `=` and `<>`, blanks, percents as their digits, date arithmetic, other
  formula columns), the SQL one how queries see the file (AlaSQL, `data`,
  bracketed names, SELECT only, how typed values arrive, formula columns; while
  connected, also how to use other server files and a list of the server's CSV
  and CSVY files). Both
  list every column with its type and format and, with "Include sample values"
  (on by default), a few of its values, and end with `Task: <describe what you
  want>` to replace with yours.
- **Clean up** a column from "Clean up" in its header's right-click menu: trim
  leading and trailing spaces (optionally collapsing runs of spaces between
  words, keeping indents and line breaks), change case to UPPER, lower or
  Title, find and replace (match case, regular expressions with `$1` groups;
  the dialog counts the matches and shows a few before you apply), split at a
  separator into new columns right of it ("Tags 1", "Tags 2"…, or the next
  letters without a header row; the dialog says how many columns it will make),
  or fill empty cells with the value above. **Sort CSV by this column ▸
  Ascending / Descending** reorders the rows in the file itself (not just the
  view): typed columns by value (amounts as numbers, dates and times in time
  order), others as text in the order the table's sort uses; cells the type
  can't read (marked red) come after the values and empty cells last, either
  way, and rows that tie keep their order. Auto-numbers keep their values. A
  sort on the table would hide the new order, so it is cleared (the note
  says so). Right-click a row for "Remove
  duplicate rows…", which compares every file column (hidden ones too) and says
  how many rows it will remove, keeping the first of each. Each action goes
  through all rows, including ones a filter hides, rewrites the file itself, and
  is a single step that ⌘Z undoes. Afterwards typed columns, chips columns' options
  and formulas check the new text, so a trim or replace that fixes a red cell
  clears it. Formula columns have no Clean up menu: they aren't in the file.
- **Summary row** under the table, as in Airtable: click a column's cell there
  to pick what it shows: Count, Count empty, Count filled, Unique, and for
  number, currency and percent columns (and untyped ones holding numbers) Sum,
  Average, Min, Max and Range; duration columns get the same, a total past 24
  hours included (`35:46`), with an average rounded to the column's minutes or
  seconds; date and time columns get Min, Max and Range (earliest, latest, and
  the span between them, like `211 days 14:15`).
  The function's name shows small and muted next to the result; in a column
  too narrow for both, only the result shows and the name is in its tooltip. Results are in
  the column's format, so a Currency column sums to `$2,616.09`; an average
  may have up to two more decimals. Cells a type can't read (shaded red) are
  left out of the numbers. Formula columns summarize their results in their
  format. Summaries cover the rows shown, after the quick filter and column
  filters, and follow edits, undo and redo, row moves and clean-ups. The row
  scrolls sideways with the table, and frozen columns' cells stay put. Like
  types, the choices are part of the view, follow a column when it is renamed
  or moved, and reset when another file is opened. The file, the Text tab and
  downloads never have the summary row; Copy as SVG draws it under the rows.
- **Type suggestions**: when Text columns look typed (about 90% or more of
  their filled cells written in one type and format, judged on a sample of
  rows so big files stay quick), a "Review suggestions (N)" button shows in the
  toolbar. Its dialog lists each column with the suggested type and format,
  how many cells match, a cell before and after, and how many cells would be
  marked; Apply, Dismiss, or "Change…" to open Field settings with the
  suggestion picked. Besides number, date and time types it suggests Chips
  (a few distinct values, multi-select for comma-separated lists), URL, Email
  and Long text (cells with line breaks). Apply all is one step ⌘Z undoes.
  Only Text columns get suggestions. Suggestions follow the data as it
  changes; dismissals are part of the view (and of CSVY) and reset when
  another file is opened.
- **Hide columns** from a checkbox list in the toolbar (with a search box on
  wide files). Hidden columns are still saved and downloaded; they stay hidden
  while you edit the text, and reset when another file is opened.
- **Quick filter** rows to those with any visible cell containing some text.
- **Filter** by column: add as many conditions as you like (contains, is,
  starts with, greater than, is empty and so on; case-insensitive, numbers
  compared as numbers, typed columns by their values), each joined to the one above with AND or OR. AND binds
  tighter, so a AND b OR c is (a AND b) OR c. Multi-select Chips columns also
  have **has** and **doesn't have**, which match one whole chip of the cell's
  list (any case): "has high" keeps `high, ux` but not `highest`; their value
  box suggests the column's chips, the other conditions' the column's values.
  With an OR among the filters, **All of the above, and…** (at the bottom of
  the menu) adds a filter under a divider of that name: every row shown has to
  pass it as well as the filters above, so "Status is Open OR Status is
  Blocked", then the divider and "Owner is Ann", is (Open OR Blocked) AND Ann.
  The divider's × turns it back into a plain AND; removing the filter under it
  moves the divider to the next one. Works together with the quick filter, and resets when
  another file is opened. **Filter this value**, in a cell's right-click menu
  (one cell, not a range), adds "column is the cell's text" with AND to every
  filter already there (after an All of the above, and… divider when there is
  an OR since the last one): "is empty" for a blank cell, one "has" per chip
  for a multi-select Chips cell (rows with all of them; a single-select one
  uses "is", its one chip), and typed and formula cells by the text they show.
  A filter that already applies to every row shown isn't added twice. Like
  other filter changes it isn't undone with ⌘Z.
- **Group** rows by a column's values, from the toolbar button next to Filter
  (Table tab): pick a field, then up to two more for groups inside groups.
  Each level orders its groups A → Z or Z → A by the column's values (numbers
  as numbers, dates by date, a Chips column in its options' order); levels
  are reordered by their grip or arrows and removed with ×. "Group by this
  column" in a header's right-click menu adds that column as the next level
  (checked when it is one; clicking it again takes it out). A group's header
  shows the column, the value as its cells show it (chips, dates, amounts…)
  and how many rows it has; empty cells are one **(Empty)** group, always
  last. A multi-select Chips cell is grouped by its exact combination of
  chips (`design, docs` is one group, `docs` another), as Airtable does. The
  sort, the quick filter and the column filters still apply, inside each
  group; summaries show under each group (a collapsed one too) as well as for
  the whole table. A click on a header collapses or expands the group;
  **Collapse all** and **Expand all** are in the Group panel. The grouping and
  the collapsed groups are part of the view (kept with the file, and in CSVY).
  A header's **+** adds a row with that group's values at every level (at the
  end of the group, in the file after its last row) and edits its first cell,
  or opens it in the row popup with a sort or filter on, as "+ Add row" does;
  "+ Add row" itself, while grouped, opens the new row in the popup (it starts
  in the (Empty) groups). Insert row above or below gives the new row its
  neighbor's group values. Dragging rows (by their grip, checked rows
  together) onto a row or header of another group writes that group's values
  into them and, unless sorted, puts them there in the file: one ⌘Z. Grouping
  by a formula, lookup, rollup, auto-number or link column is allowed, but a
  drag that would change one is refused (the status bar says why), and its
  headers have no +. A Button column groups by its cells' text, the button's
  target (its URL, or its app's parameter), shown as text in the header. The Gallery doesn't group: its cards follow the groups'
  order and can't be dragged while grouped.
- **SQL reports**: saved queries over the file with
  [AlaSQL](https://alasql.org). The SQL reports dropdown lists them by title;
  clicking one opens the SQL popup with its query and runs it. "New report"
  opens it empty, with example queries built from the file's own columns, and
  the report is kept once it has a title or a query. Edits to the title and
  the query save to the report as you type; next to the title the popup says
  "Saving…" while you type, "Saved" (with a check) half a second after you
  stop, and "Not saved yet" for a new empty report (its hover note says that
  results aren't stored: they run again when the report opens). In a CSVY file
  open from your server, reports save with the file, so "Saved" only shows
  once the server has the change and a failed upload shows the red "Not saved:
  <reason>" as the file name's status does. In the dropdown, drag a report by
  its handle to reorder (the arrow buttons move it with the keyboard), and ×
  deletes it after asking. Reports are per-file view state like the rest:
  kept for the open file, part of CSVY, and reset when another file is opened.
  (The single last query earlier versions kept becomes a first report called
  "Untitled report".) The popup takes about 90% of the window's width and 85%
  of its height (nearly all of a small screen): the editor (⌘Enter runs) on top,
  the results below, with a divider to drag (or move with the arrow keys) whose
  place is remembered in this browser. The table is
  `data` and its columns are the headers, bracketed when they have spaces or
  clash with a keyword: `SELECT Region, SUM([Unit price]) FROM data GROUP BY
  Region`. A name that isn't a column (or an alias in the query) is an error
  that lists the columns ("No column named Reigon."). Formula columns are
  there too, after the file's own, as their cells show them (errors are
  blank). Number-like values are numbers, so SUM and > work; ones with a
  leading zero (007) stay text, and a percentage in a Text column (`12.5%`) is
  12.5, as in formulas. Typed columns (and formula columns with a format) are
  their values: Number, Currency and Percent are numbers (`$1,234.50` is
  1234.5, `12.5%` 12.5), dates are `YYYY-MM-DD` text (with ` HH:mm:ss` for
  date & time) and times `HH:mm:ss`, so they compare and order correctly
  against literals like `'2024-01-01'`, and MIN and MAX give the earliest and
  latest; durations are seconds, ratings their number of stars, checkboxes
  1 or 0 (a blank checkbox 0, so `SUM([Done])` counts the checked rows).
  Cells a type can't read are NULL. Queries see
  every row in file order, whatever the filters and sorting. While connected
  to your server, a query can also use the server's other CSV and CSVY files:
  their path from the server root in brackets right after FROM or JOIN,
  `SELECT * FROM data d JOIN [sales/2026.csv] s ON d.id = s.id` (only bracketed
  names ending in `.csv` or `.csvy` are files; elsewhere brackets are still
  column names). Each run downloads them again (nothing is cached), each read
  in its own delimiter; a CSVY file's typed columns are values as above (its
  formula columns aren't available), and a plain CSV file's columns are typed
  the way Review suggestions finds them: number-like ones (amounts and
  percents too) become numbers and ones that clearly hold dates, dates with
  times or times become the same ISO text, while ones another format would
  read differently (`03/04/2026`) stay text. Naming the open file uses it as it
  is here, unsaved edits and formula columns included. Errors say "File not
  found on server: …", "Connect to your server to use …", or why a download
  or parse failed. Server files are only read. While connected, the examples
  include a JOIN with another server file. The result shows in a table below,
  with a filter box that keeps rows with a cell containing the text (any case)
  and says "12 of 340 rows", **Download CSV** (the rows shown, in result
  order, in the file's delimiter, named after the report: `Sales by
  region.csv`) and **Copy as Markdown** (the same rows). Read-only: only SELECT runs, so a query never changes the file.
  A report can come with someone else's file, so a query may only read
  `data`, the bracketed server files and its own WITH tables, with SQL's
  operators and AlaSQL's built-in functions; anything that reaches outside
  the query is refused with a message before anything runs: JavaScript
  (` ``…`` `), JSON values (`@{…}`, `@[…]`), variables and parameters (`@x`,
  `$x`, `?`), `->`, `!` and `#`, `NEW`, FROM or JOIN sources that read
  addresses, files or the page (`CSV('https://…')`, `JSON(…)`, `FILE(…)`,
  `HTML(…)`, `RANGE(…)`…), statements other than SELECT (`REQUIRE`, `SOURCE`,
  `ATTACH`, `CREATE FUNCTION`, `SELECT … INTO`…), names holding a backslash or
  a line break, and functions AlaSQL doesn't have. Result column names show
  as text.
  About 120 KB gzipped, loaded the first time the popup opens.
- **Copy as** from a menu in the toolbar, each option with a note on what it
  copies, like Download. **SVG** puts the table on the clipboard as a picture, as it is
  shown: filtered rows in sorted order, visible columns in their order and at
  their widths, in the current zoom and theme. The row gutter has only the
  row numbers: checkboxes, drag grips and expand icons are controls, not part of the
  picture. Freezing doesn't matter to it; the picture is never scrolled. Paste it into a design tool or a document. Up
  to the first 1,000 rows; the button says when there were more. **Markdown**
  copies the current view as a GitHub-style Markdown table: the rows and
  columns a Current view download has (filtered rows in sorted order, visible
  columns in shown order, formula columns as shown, typed values as formatted,
  no summary row, no row limit). Number columns are right-aligned, pipes are
  escaped and line breaks in a cell become `<br>`; Markdown columns stay as
  their source. SQL results copy the same way.
- **Download** from a menu in the toolbar. **CSV** saves the file itself:
  every row in file order and every column, hidden ones too, with nothing from
  the view (no formula columns, summaries or settings). **Current view** saves
  the table as shown to `<name>-view.csv`: only the rows the quick filter and
  column filters pass, in the current sort order (grouped, group by group,
  collapsed groups' rows included, without the headers), and only the visible columns,
  in the order shown, formula columns included as their cells show them
  (formatted, or the error code). Hidden columns and the summary row are left
  out. Both keep the file's delimiter and line endings, and cells are written
  as their text: typed values as formatted, Markdown as source, multi-select
  chips as `a, b`. Without a header row there is no header line, as in the
  file. **CSVY** saves `<name>.csvy`: the CSV, exactly as the CSV option
  writes it, after a YAML front matter block with every view setting.
- **CSVY**: CSV with YAML front matter (`---`, the YAML, `---`, then the CSV).
  Opening, dropping or pasting one brings back the whole view: header row,
  delimiter (when set by hand), the table's and the Gallery's text size
  (`zoom`, `galleryZoom`; a file with only `zoom` sets both), the card
  popup's size and zoom (`popupSize`: small, medium or large, `popupZoom`;
  a file without them leaves them as they are), row height, the quick filter and column
  filters, the sort, the grouping and its collapsed groups, hidden, frozen and sized columns, field types (with
  their settings: formats, chips' mode and values, formulas with their place
  and format), summaries, dismissed type suggestions, a dismissed Header row hint
  (`headerHintDismissed`), SQL reports, Gallery
  view settings (with `mainContent`, `mainImage`, `showImageOnCards` and
  `showOnlyMainImage`; a `title` of `{ rowNumber: true }` is Row number,
  which older versions read as no title chosen) and
  the last tab used. The YAML has a `version` and readable keys
  (`quickFilter`, `filters`, `sort`, `groupBy`, `allGroupsCollapsed`,
  `toggledGroups`, `hidden`, `frozen`, `widths`, `types`,
  `summaries`, `dismissedSuggestions`, `reports`, `gallery`, `tab`…); column
  settings are keyed by column name, column filters by position counting from
  0 (each with `op`, `value` and `join`: `and`, `or`, or `all` for an All of
  the above, and… divider above it, which older versions read as `and`). Values are checked like a saved view: anything it can't use is dropped,
  unknown keys are ignored, and front matter that can't be read, or holds
  nothing of CSVmax, is ignored with a note while the CSV opens as usual. The
  CSV text stays the document: the Text tab shows CSV and YAML sub-tabs for a
  CSVY file, the CSV one editable as always, the YAML one read-only and
  following the view as it changes.
- **Text tab** with the raw CSV (for a CSVY file, a YAML sub-tab next to it) in a [CodeMirror](https://codemirror.net)
  editor: find, replace and replace all (⌘F, ⌘⌥F) with match case, regex and
  whole word; paste, copy, clear (the local table only), open from file. Edits in either tab show up
  in the other, and a file's line endings are kept as they are. The editor is
  loaded the first time the tab is opened.
- **Connect to your server**: the button in the bottom-right corner, "Connect a
  folder or server", opens a form whose first part, **Connect a local folder**,
  says to run `npx csvmax` in the folder (with Copy; see Local mode), and whose
  second, **Connect to a remote server**, takes the
  URL of your own file server and a bearer token (the same form opens in the
  middle of the page from the empty page's "Already have a server?" block,
  under its "New to CSVmax?" card while not connected, and from a link's
  "Connect to your server…"), tests them, and
  says what went wrong (a refused token, a server that can't be reached or
  doesn't allow CORS, a URL that isn't one). A URL ending in `/mcp` (or
  `/mcp/`), such as Highland's MCP endpoint, is taken as the server it is
  on: that part is dropped before connecting. The test is `GET /?whoami`
  first: Highland answers it only for a key that works, so its answer is
  enough (the demo, a link and your own Highland space connect without
  listing their files). Any other answer (another server, a refused key,
  offline) is followed by `GET /`, whose answer says what went wrong. Local
  mode's folder is tested with `GET /` alone. Connected, it shows a green dot
  and the host; both are kept in this browser's `localStorage` until you click
  it and Disconnect, which forgets them and closes a file open from the server.
  While connected you work on server files only (see **The local table**
  below). "Open file…" opens the Open file dialog, which is about the server's
  bases: a grid of cards, by name, each with its icon, name and table count
  (or "encrypted" with a lock), the file's path in its tooltip and the open
  one marked (see [Bases](#bases)). One column on a phone; only the cards
  scroll, so the buttons and the footer stay in sight on a short screen.
  Titled **Open a base**, its top row has **New base…** first and, quieter at
  its end, **New file ▾** (Start with a blank file, **Upload…**, which
  takes a file from this computer to the server as a dropped file does, and
  **Paste**, CSV text from the clipboard); its footer has
  **Server files**, where CSV and CSVY files (and every other file) are
  found, opened, renamed, moved and deleted. With no bases it says so and
  points to both. At `/app/` with no file open it can't be closed (no
  Close, Esc or backdrop click): open something, or **Disconnect** there. Opened
  over a file or base, it closes as before. **Start with a blank file** asks for a folder, a name and
  CSV (just the data, readable by any tool; view settings stay in this
  browser) or CSVY (data plus all view settings, so the setup comes back
  anywhere); the file starts empty and is created on the server with its first
  edit. A server file **autosaves**: about a second after each change, a CSV
  file saves its text, a CSVY file its front matter and text (view changes
  save too). Next to its path the status says Saving…, Saved, or in red why it
  wasn't ("Not saved: file over 10 MB", a refused token, offline); a failed
  save is tried again with the next edit and when the browser is back online,
  and closing the page with unsaved changes asks first. The view of a server
  CSV file is kept in this browser per server and path, so reopening it brings
  the view back. Before each save, and whenever the page gets the focus back,
  the server's copy is checked with `GET /` alone: its size and time are
  compared with the ones this tab last loaded or saved (nothing is downloaded,
  so the check costs the same for any size of file). A newer one is loaded,
  with editing blocked until it is in and a note saying so; when there are
  unsaved edits here too, autosave pauses and you pick **Reload theirs**
  (dropping your unsaved edits), **Overwrite with mine**, or **Save mine as a
  copy…** (your version goes to a new file, which you go on editing; theirs
  stays). This covers the same file open in two browser tabs as well as on
  two devices.
- **Rename, move and delete server files**: click the open file's path in the
  status bar, or use ⋯ More → **Rename / Move…**, for a dialog with its folder
  and name (like Save to server, without the format: the file keeps it).
  Moving to a path that is taken asks "Replace it?" first. The open file
  saves what's waiting, then moves; its URL, the page title and
  its view (for a CSV file) follow the new path, and autosave goes on there
  without a false "changed elsewhere". ⋯ More → **Delete…** asks first,
  then deletes it and closes it, showing the Open file dialog. Other files
  are renamed, moved and deleted in **Server files**. SQL reports that name a moved file's old path are left as
  written. Another tab with a moved or deleted file open notices on its next
  save, or when it gets the focus back: autosave pauses and it offers to save
  your version as a copy (at the old path or another), close it, or, when the
  file was moved from this browser, open it at its new path.
- **Server files have links**: the page URL holds the open server file's
  path, `/app/f/<path>` with each folder and the name URL-encoded (for example
  `/app/f/personal/books/books.csvy`), plus `?view=gallery` (or `?view=text`) when
  the file is shown in that tab; Table has none. So each file has a link,
  every browser tab has its own file, and a reload fetches the file again
  instead of keeping a copy in `localStorage` (the 1 MB limit below doesn't
  apply to it). The URL never holds the server's URL or token: a link opened
  while not connected shows the Connect form and opens the file once
  connected, on whatever server you connect to; a path that isn't on the
  server says so in the Open file dialog. Opening a file, Open for editing,
  Open the copy, Save mine as a copy, Rename / Move… and switching tabs replace the URL rather
  than adding history entries. A file opened from the dialog opens on the tab
  it was last viewed in, and the URL says so. `/app/` itself shows the local
  table while disconnected, and the Open file dialog while connected. Settings
  such as header row, delimiter, text sizes and the last tab used are shared
  by all tabs, as are server CSV files' views. With a server
  file open the Download menu has **Save a copy to
  server…**: the copy starts in the same folder as "<name> copy" in
  the file's own format, can't go over the open file, and is uploaded as the
  file is now; you stay on the original, and the note after saving has an
  **Open the copy** button that switches to it (autosaving there).
- **The local table**: while disconnected, a file opened from this computer
  (Open local file…, a drop anywhere on the page, or the empty page's Paste)
  becomes the local table, kept in this browser's `localStorage` (text, view,
  and when it last changed). Nothing is ever saved back to the file it came
  from, and its name isn't shown anywhere (the status bar, the page title,
  the questions below); downloads and Save to server only suggest it. Every
  question about it is the same small dialog (`ConfirmDialog.vue`):
  - A reload (or Disconnect) with a table stored asks **Continue where you
    left off?** with a preview: its first rows and columns, "N rows × M
    columns" and "last changed …". **Continue** opens it; **Discard** asks
    **Are you sure? Changes will be lost.** (**Discard** deletes it and shows
    the blank start page, **Go back** asks again). It can't be dismissed
    without a choice, and has no Download.
  - Opening another file over a table that has anything in it asks
    **Opening another file replaces the current table. Changes will be lost.**
    (Open or Cancel); an empty page opens files without asking.
  - **Clear**, in the Table tab's toolbar and the Text tab, shows only while
    disconnected with something in the table, and asks **Are you sure?
    Changes will be lost.** (Clear or Cancel): it deletes the stored table and
    shows the blank start page.
  - Connected (not the demo), you work on server files only: there is no Save
    to server for a local table and no way to open it. A local file dropped,
    picked (Upload…) or pasted (Paste) goes to the server: pick its folder,
    name and CSV or CSVY (it starts as its own name and format), then **Open
    <name> for editing?** (Open, or Not now to stay where you were). A table
    still stored in this browser when you connect, or on any load while
    connected, brings up **You have work stored in this browser** over the
    Open file dialog, with the same preview and two ways out: **Save to
    server…** (folder and name, starting from its file's name; then the same
    Open question, and it is deleted here; canceling the name brings the
    question back) and **Discard** (once sure).
  - In the demo, opening a local file (a drop) leaves the demo first, then
    goes as above: to the local table, or to your own server when this
    browser has one.
- **Light and dark themes**, as in jsonhaus and pelehaus, switched with a
  two-state toggle. Until you pick one, the operating system's preference
  chooses at start; your pick is remembered and applied before first paint,
  and later OS changes don't switch it. The browser's color around the page
  (`theme-color`: the installed app's title bar, Chrome's toolbar on Android)
  is the page's background, so it follows the toggle too.
- **Full screen**: the button beside the theme toggle (in a base too) puts
  the whole page in full screen with the browser's Fullscreen API; it shows
  the way out while on, and Esc or the browser's own exit keep it right. While
  full screen the page sits in a rounded frame like a macOS window:
  continuous (squircle) 16 px corners, black outside them in both themes, with a lit rim inside the edge
  as on a macOS window: brightest along the top, faint down the sides. The frame takes no clicks and covers nothing but those corners,
  over dialogs and menus too. Where the browser has no Fullscreen API (iPhone
  Safari) the button isn't shown.

Sorting and filtering only change the view: a CSV download writes rows in
file order; use Current view for the rows as shown. Files over about 1 MB are not saved to `localStorage`, so they are gone
after a reload.

The view of the open file is kept in `localStorage` under `csvmax:view` (see
`saveView` in `App.vue`). Anything new kept there per file must also go into
CSVY: written in `csvy.js` (`toMeta`), read back in `fromMeta` and checked in
`validView`. Both keep `version: 1`. A column's field type and all its
settings are one entry, `columns.types` in the saved view (`[name, entry]`
pairs) and a `types:` map in CSVY, for example:

```yaml
types:
  Price: {type: currency, symbol: $, position: before, decimals: 2, thousands: ',', decimal: ., showDecimals: 0}
  Notes: {type: longtext}
  Status: {type: chips, multi: false, open: true, oneColor: true, options: [{name: Done, color: green}, {name: Archived, color: gray}]}
  Notes: {type: serverpath, pick: markdown}
  Tags: {type: chips, multi: true, open: false, options: [{name: auth, color: pink}, {name: backend, color: teal}]}
  Total: {type: formula, formula: Price * Qty, format: null, after: Price}
  Level: {type: formula, formula: 'IF(Score > 5, "High", "Low")', format: {type: chips, options: [{name: High, color: orange}, {name: Low, color: green}]}, after: Score}
```

Text columns have no entry. A Chips column's `options` are in the editor's
order, each `{name, color}`; `open` is Allow new values. A color is one of
`blue`, `cyan`, `teal`, `green`, `lime`, `yellow`, `orange`, `red`, `pink`,
`purple`, `indigo`, `slate`, `gray`. The shades common words had before
(`tangerine`, `amber`, `azure`, `violet`, `aqua`) are still read, as `orange`,
`yellow`, `blue`, `purple` and `cyan`, and written so the next time CSVmax
saves the column. An option written as its name alone
(`options: [Done, Later]`), or with a color CSVmax doesn't know, gets one as a
new option would. Entries saved before options (`open: true, extra: […]` or
`open: false, dictionary: […]`) are still read, and written as `options` on
the next save. A formula's `format` is a value type's entry, `null` for
results as they are, or `{type: chips, options: […]}`: its list of values, in
order, written as a Chips column's options are (no `multi`, `open` or
`oneColor`).

## Bases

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
  the file (name, icon, icon color, background, tables, SQL reports, keys
  CSVmax doesn't know) takes the side that changed it, this page's where both
  did. Nothing asks.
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
`file1`, `file2`… (SQL reports use those), or repeat another's in any case;
a file with such names gets them changed when it is read.

`welcome` is short Markdown (paragraphs, bold, italics, links; a YAML `|`
block keeps its lines) that only [demo mode](#demo-mode-and-links) shows;
anywhere else it is kept in the file and does nothing. It describes only its
base: the popup puts one line on what CSVmax is above it, and the picker's
card shows its first paragraph.

### Encrypted bases

An **encrypted base** is one file, `<Name>.base.enc`, that holds a base and all
its tables, encrypted in the browser with a passphrase you choose. It works on
any server (Highland included) and in [local mode](#local-mode-npx-csvmax).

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
  front matter), the welcome text, SQL reports and links.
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
  one file: 25 MB on Highland (and in local mode and the mock server for
  `.base.enc` files), 10 MB on servers that follow the general limit.
- **Back up your encrypted bases.** On Highland, REST writes and its MCP tools
  (`write_file`, `edit_file`) can still overwrite a `.base.enc` file, and an
  overwritten or damaged one can't be repaired without the passphrase and an
  earlier copy.
- **Never sent anywhere**: the passphrase and the decrypted content stay in the
  tab. Requests carry only the encrypted file (and the readable header); the
  browser's storage gets no table text, recent-file previews or views (they live
  in the encrypted file). The global settings an opened table's CSVY sets (text
  size, row height, header row, delimiter) are written to this browser's storage
  as for any CSVY file. SQL reports run in the browser. A tab's URL names the
  table by an id (`?table=K1BD4Gi7`), not its name.
- Opening `/app/f/<path>.base.enc` (Highland's **Open in csvmax**, or a reload)
  asks for the passphrase, then opens the base. Tables can't be renamed, moved,
  deleted or copied to the server as files (they aren't any); Download still
  saves one to this computer, readable.

The format (v1, shared with Highland) is in [SERVER-API.md](SERVER-API.md).

### Links between tables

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

### Apps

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
  [Button column](#features) with Open app opens it for a row, in a popup over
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
  while it goes on, and only while the app shows; light / dark switched) and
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

## Local mode: `npx csvmax`

```sh
npx csvmax              # the current folder
npx csvmax ~/data       # another one
```

opens CSVmax in the browser with a folder on your computer as its workspace:
the Open file dialog shows its bases, Server files lists every file in it, and
a file opened from either saves back to it as you edit, as with your own server. Nothing
goes through Highland or any other server: `bin/csvmax.mjs` (the npm package's
only file) serves, on `127.0.0.1` only, with a bearer token made for that run:

- the folder under `/api/`, with the API in [SERVER-API.md](SERVER-API.md)
  (`GET /api/` lists, `GET /api/?bases` included);
- CSVmax itself on every other path, passed through from `https://csvmax.com`
  as it is (its caching headers too; `/` redirects to `/app/`), so the page and
  the folder share one origin, `http://127.0.0.1:<port>`. Nothing is mixed
  content (Safari works) and nothing is a local network request (no prompt in
  Chrome or Firefox). The app is csvmax.com's current build, fetched as the
  browser asks for it, so it needs the internet as csvmax.com does; when it
  can't be fetched the page says so ("Couldn't load CSVmax").

**Its port comes from the folder's path** (a hash of it, 4700 to 4999), so a
folder has the same address, and with it the same browser storage (theme,
views), each time; another folder there already takes the next
free port. `--port` names one. Running `npx csvmax` again in a folder that is
already served just opens that address.

It opens `http://127.0.0.1:<port>/app/` (`--no-open` prints it instead). A page
there (`servedLocally` in `server.js`) asks `GET /api/?session` for the folder
and its token before anything shows and connects the tab (`connectSelf`). That
answer has no CORS headers and is refused to a request whose `Origin` or
`Sec-Fetch-Site` says it comes from another site, so only a page of this origin
reads it. Every tab at that address connects so, while `npx csvmax` runs, and a
bookmark works. The connection is for the tab (`sessionStorage`). The
connection button shows the folder's name, and its panel the folder's path and
**Stop the local server** in place of Disconnect (the Open file dialog with
nothing open has it too): it saves what is waiting, then `POST /api/?stop` ends
`npx csvmax`, as Ctrl+C does, so every tab on the folder shows it stopped. Only
forgetting the folder would leave it running, and a tab it serves would connect
again on reload. A tab it serves stays, stopped ("Local server stopped"), until
a new run; with `--direct` the tab disconnects too ("Stop the local server and
disconnect").

`--app <url>` serves another CSVmax (a self-hosted copy, or a dev server:
`--app http://localhost:5173/app/`); its origin is what is passed through and
its path is what opens. **`--direct`** is the first way local mode worked: it
opens `--app`'s site itself with
`#local=<base64url of JSON { server, key, name, root }>`, which the page takes
out of the address bar and connects with, reaching the folder across origins
(CORS only for CSVmax's origins and `--app`'s; Chrome and Firefox ask first,
Safari refuses it). With `--direct` only `/api/` answers.

**When `npx csvmax` stops** (Ctrl+C, a closed terminal), the tab notices
within a few seconds: while it is shown it asks the folder's server
`GET /api/?ping` every 4 seconds (answered without reading the folder), and a
request that fails, isn't answered within 3 seconds (a paused process keeps its
port open) or gets a 401 (another run, with its own token, has the port) counts
as stopped. A dialog then covers the page ("Disconnected: npx csvmax
stopped", `StoppedDialog.vue`), so nothing more is edited where it can't be
saved; Esc doesn't close it. It lists each file with edits the folder didn't
get (a base's tables and its base file too) with a **Download** of it as it
would have been saved, shows `cd <folder>` and `npx csvmax` with **Copy** to
start again. With `--direct` it has **Disconnect**, which leaves without asking
or trying to save; a page npx csvmax served has nowhere to go once it is gone,
so it says to close the tab instead. Behind it the status bar says "npx csvmax stopped" and the connection
button is red, "<folder> · stopped". While stopped, a page npx csvmax serves
asks `GET /api/?session&reconnect=<folder>` every second: a new run in the same
folder (the same port) answers with its token, and the tab goes on with it, the
dialog closing and the waiting edits saved; that run then opens no tab of its
own (it waits 1.6 s for such a tab before opening one). A run of another folder
on that port leaves it stopped. With `--direct` only the same run answering
again (it was paused, such as a laptop asleep) brings the tab back; a new run
opens a new tab.

- **What is in the workspace**: every file under the folder except hidden ones
  (a name starting with a dot, in any folder of its path), `node_modules`, and
  what the folder's `.gitignore` files (at any depth, as git reads them)
  ignore. Those are neither listed nor read nor written (a 400 that says
  why), and neither are symlinks that lead outside the folder. Folders are
  made as files are saved into them; moving or deleting the last file of one
  leaves the folder there.
- **Writes** go to a file beside the target first and are moved over it, so
  nothing reads half a file. A file changed on disk by something else is
  noticed as a server file's change is (its size or modified time).
- **No public links or thumbnails** (Highland's): Store public URLs is hidden
  in Field settings (shown while a column still has it on, to turn it off),
  and gallery cards load images whole. Upload… is CSVmax's own uploader.
- **Who can reach it**: `/api/` answers only requests that carry the token,
  and everything only requests addressed to `127.0.0.1` or `localhost` with its
  port (so another site can't reach it through a name that resolves to this
  computer). Only paths on `--app`'s site are passed through. CORS headers go
  out only with `--direct`, to CSVmax's origins (`https://csvmax.com`,
  `https://csv-max.web.app`, `http://localhost:5173`) and `--app`'s, and never
  with the session.
- **Browsers**: every browser, Safari included, with no prompt. With
  `--direct` the page is on https and the folder on `http://127.0.0.1`: Chrome
  and Firefox ask once whether the site may reach apps on this device, and
  Safari refuses it as mixed content. When the page can't reach the folder it
  says so on "Couldn't open the folder".

The npm package is this repository with `files: ["bin"]`: its dependencies are
the CLI's (`ignore` for `.gitignore`, `js-yaml` for `?bases`), and the app's
libraries are dev dependencies, which the build bundles. Its README on npm is
`npm/README.md`: `prepack` puts it in place of this one while npm packs (this
one waits as `.repo-readme.md`), and `postpack` puts this one back. Publish with
`npm publish` (bump `version` first); the app that reads `#local=` has to be
deployed already (`connectSelf`, which pages the CLI serves need, since 0.2).

## Demo mode and links

**Demo mode** is on while connected to a Highland space named `demo` with a
read-only key (`GET /?whoami` answers `"space": "demo"` and `"access":
"read-only"`). Every load in the demo opens a welcome popup ("Start
exploring" closes it). At the top right (single file and bases),
**About this demo** opens it again (its button then reads "Continue
exploring"), and **Exit demo** leaves the demo at once, as closing a demo base
does: no question, since nothing in it is saved. The page is the app's home
on the browser's own connection (with its Open file dialog), or the blank
start page without one.
With a base open whose file has `welcome:` (see [Bases](#bases)), the popup
shows one fixed line on what CSVmax is ("CSVmax is a spreadsheet-style editor
for CSV and CSVY files, in your browser."), then that text, in place of its
longer intro; its title and the note that nothing is saved stay. A single
file, or a base without `welcome:`, gets the standard popup.
With no base open (after Try the demo, or a link to a file that isn't there),
the popup is the demo's **picker** in place of the Open file dialog: the
standard intro, then a card for each base in the demo space (its icon on its
color, its name, and the first paragraph of its `welcome:` as plain text).
A card opens its base; the × at the top right (or Esc) closes the picker.
The demo is for its bases, so the picker doesn't lead to the Open file
dialog. About this demo and Open file… bring the picker back while no base is
open, and closing it with no file open leaves the demo, as Exit demo does.
From a base, Open another base… (in the base's menu, or on its page when it
has no tables or couldn't be read) shows the same picker in place of the Open
file dialog; the open base may be among its cards (picking it just closes the
picker), and closing the picker keeps the base open, still in the demo.

Which bases the picker shows, in which order, is up to `demo-bases.json` at
the demo space's root: a JSON array of base paths, such as
`["reading-log/Reading log.base.yaml", "hiking-log/Hiking log.base.yaml"]`.
The picker shows exactly those, in that order, skipping a path that isn't a
base on the server. A base it doesn't list is left off the picker but still
opens from an `?open=` link, so a new demo base can be staged before it is
listed. Without the file, or with one that isn't such an array (or names no
base there is), the picker shows every base, by name. Only the demo reads
it. The picker asks for `demo-bases.json` and `GET /?bases` at once, and
nothing else: `?bases` says both which bases there are and their names,
icons and texts (a base edited in the demo, kept in the page's memory, shows
as edited). Where the server doesn't answer `?bases`, the picker lists the
files (`GET /`) and reads each base file instead.

The demo's connection is **never stored**, however it was reached (Try the
demo, a link, or its server and key typed in the Connect to your server form): it lives in the
page's memory only. A reload is the regular app on the browser's own
connection (or none), which trying the demo leaves untouched; only a URL that
still carries its `?open=` link opens the demo again. A reloaded tab that was
in the demo opens the app's home even when its URL names a demo file (a
`csvmax:demo-tab` mark in `sessionStorage`, which holds no server or key). A
demo connection an older version stored is dropped at load.
In the demo the bottom-right button reads "Connect a folder or server": the
demo isn't your connection. Connecting your own server there replaces the
demo: it is saved as usual and the page reloads onto it at `/app/`, dropping
the demo's changes.
Nothing is written to the server: a file's edits, its view and a base's
changes are kept in the page's memory (they list and reopen as saved while
the page is open), and a reload or another connection clears them. Upload…,
New file…, New base…, New table…, Upload… and Paste in Open file, Save a copy to server…,
Rename, Move and Delete are disabled with the tooltip "Not available in the
demo", and moving, deleting or making a file public is refused before
anything is sent. Views stay in memory too; theme, text
size, row height and other display settings save as always.

**Try the demo**, on the empty page while not connected (a "New to CSVmax?"
card under Open local file… and Paste), uses the demo's
server (`https://demo.csvmax.com`) and read-only key and connects. They are
`DEMO` in `src/demo.js` (a build can set `VITE_DEMO_SERVER` and
`VITE_DEMO_KEY`); the button shows only while both are set.

**Links** open a server file in one click:
`/app/?open=<base64url of JSON>`, where the JSON is
`{ "server"?, "key"?, "file", "table"?, "view"?, "strip"? }`: the file's path
(a CSV or CSVY file, or a base), `table` the base's table to show, `view`
`table`, `gallery` or `text` (whatever tab the file was saved on; without it
a base's table opens on its saved tab, a single file on Table), and the
server's URL and a **read-only** key.
Without `server` and `key` the link opens the file in the demo
(`DEMO.server` and `DEMO.key` in `src/demo.js`), so a demo link is only
`{ "file": "reading-log/Reading log.base.yaml" }`. The demo's server
without `key` takes the demo's key too; another server without `key` is
refused ("This link has no key for …"), so the demo's key is never sent
anywhere else. The page connects, checks the key with `GET /?whoami` and opens
the file. In the demo a file (or a base and its tables) opens without the
file list: its text is read straight away, and the first check for changes
(focus back, or a save) takes the size and time `GET /` lists for it as the
version opened. A key that isn't read-only (or a server that doesn't say) is
refused with "Links can only carry read-only keys", and nothing is connected
or stored; this holds for demo links too. The link's connection is for that
browser tab only (`sessionStorage`; a demo link's, for that page only); a connection saved in this browser is
left as it is and is back in the next tab or visit. Without `strip` the link
stays in the address bar, so a reload (or the same URL shared) opens it
afresh; with `"strip": true` it is taken out with `history.replaceState` as
soon as it is read. Any read-only space works; demo mode needs the `demo`
space. Base64 only packages the values: anyone with the link can read the
key.

To make a link to a file in the demo:

```sh
node -e 'console.log("https://csvmax.com/app/?open=" + Buffer.from(JSON.stringify({ file: "reading-log/Reading log.base.yaml" })).toString("base64url"))'
```

The demo's Reading log:
https://csvmax.com/app/?open=eyJmaWxlIjoicmVhZGluZy1sb2cvUmVhZGluZyBsb2cuYmFzZS55YW1sIn0

On another server, add its URL and a read-only key:
`{ server: "https://highland.turan.workers.dev", key: "<read-only key>", file: "books.csvy" }`.

## Your file server

Any server that answers CSVmax's file server API works; the URL is yours,
CSVmax never has one built in. The API (five file requests, a bearer token
and CORS, plus optional extras) is in [SERVER-API.md](SERVER-API.md). This
repository has one implementation of it, `server/api.js`, which the
Cloudflare server below, `npx csvmax` and `scripts/mock-server.mjs` (a local
stand-in, files in memory) all run, each over its own store.

### Server files

**Server files** is a file manager for every file on the server, not
only tables and bases: Highland's `/ui/` file manager, brought into CSVmax
with its look, light and dark. Open it at `/app/server-files` (csvmax.com's,
or the same path on your own Worker), with **Server files** in the Open file
dialog, or with **Server files** in the connection box (click the server's name
at bottom right); in a base in desktop layout it opens in a window. The URL follows the folder or file shown
(`/app/server-files/photos/2026/`), so the browser's Back works and a link
opens the same place. The page's header has only ← (back to CSVmax) and the
theme switch; the breadcrumb starts at **Server files** (its hard-drive
icon), and the server's address is in the connection box at bottom right.

- Folders with breadcrumbs, a search across the whole server (`/` focuses
  it), sizes, file counts and dates; thumbnails for images.
- Upload files or whole folders (buttons, or drop them anywhere), with
  **Optimize images** (CSVmax's own: resized, location removed) and a
  thumbnail made in the browser. New folder, New file (a text file, edited
  in place).
- **Add image…** (Highland's image window): drop, paste or choose one image
  (PNG, JPEG, WebP, GIF, AVIF or BMP) and see it beside its optimized copy,
  with both sizes and the saving. Keep its format or **Convert to WebP**, set
  the **Quality** (10 to 100), pick a size (Original, 50%, Max 1920 px, Max
  1280 px, or a width or height of your own, aspect ratio locked), name it
  (a path such as `pics/a.png` puts it in a folder) and **Make public**.
  **Optimize** re-encodes it with Squoosh's codecs (MozJPEG, WebP, OxiPNG
  with libimagequant's palette for PNG, Lanczos resizing) in a Web Worker:
  its orientation is applied and EXIF, GPS and other metadata dropped.
  **Upload original** sends the file as it is. An image uploaded public (or
  into a public folder) shows the **Uploaded** view: its public link,
  thumbnail link and path to copy, Copy Markdown and Open; images uploaded
  into a public folder by the other uploads show it too, one row each. One
  image dropped or pasted on the list opens this window; several files, a
  folder, or an SVG are uploaded as before (Optimize images applies only to
  those). A screenshot pasted is named `pasted-<time>.png`. The codecs
  (about 1.3 MB of WebAssembly, 0.5 MB compressed, for the build the browser
  supports) load only when the window first opens. Not offered to a read-only key, or on a Highland space with
  its binary module off.
- **Notepad**: a text file's row (Markdown, JSON, YAML, CSV and CSVY, TXT,
  SVG, code and the like; not images, PDFs or other binaries) has a notepad
  icon that opens it in a plain text editor in a window of its own, moved,
  resized, minimized and maximized as a base's desktop windows are. **Save**
  or ⌘S writes it; closing a window with changes not saved asks (Save, Don't
  save, Cancel), as do closing the base and Show as Tabs; leaving the page
  gets the browser's warning. One window per file:
  its icon again brings it to the front. Several can be open at once. On the
  page they float over the file list (minimized ones on a dock at its bottom
  right) and stay open while you change folders; in a base's desktop they are
  desktop windows beside the Server files window, on its dock. A read-only
  key shows the text read-only, without Save.
- Per row: download, public link (files and folders), rename (a path such as
  `archive/notes.md` moves it too), move (a folder picker), delete. Tick rows
  for **Move…** and **Delete…** on many at once (one bulk request, checked
  before anything runs).
- A file opens in a view: text files in an editor (Save, ⌘S), Markdown with a
  preview, images, PDFs; others download. **History** lists its earlier
  versions (with who wrote each) and restores one, on servers that keep them.
- A `.csv`, `.csvy` or `.base.enc` file opens in CSVmax itself. From a
  base's desktop, one of the base's tables opens its own window, and any
  other `.csv` or `.csvy` file opens in a window of its own on the desktop
  (see Bases' Desktop mode) instead of leaving the base. A `.base.yaml` asks
  first: **Open base**, or **Edit as text** in a notepad window.
- A read-only key sees everything and can download, but gets no upload, edit,
  move or delete.

It shows for a server that answers `GET /?whoami`: CSVmax's own Cloudflare
server below, Highland, and `npx csvmax` (the folder on your computer, which
keeps no history, public links or thumbnails). Not in the demo.

### Host your own on Cloudflare

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/csvmax/csvmax)

One Worker serves CSVmax itself and your files, kept in an R2 bucket: your own
CSVmax at `https://csvmax.<you>.workers.dev/app/` (or a domain you add). The
button copies this repository to your GitHub account, creates the bucket, asks
for `ADMIN_TOKEN` (your admin key, 16 characters or more: `openssl rand
-base64 32`) and deploys; every push to your copy deploys again. Workers and
R2's free tiers cover personal use.

- **Connect**: the page knows its server, so the Connect form has the URL
  filled in and asks only for a key.
- **Keys**: the admin key opens every file. Connected with it, **Manage
  keys…** (in the connection's panel) makes a key per person or device,
  read-write or read-only, shown once to copy; revoke one there. Keys are kept
  hashed in the bucket (`.csvmax/keys.json`). A read-only key can go in an
  `?open=` link. To change the admin key, change the secret in the Worker's
  settings.
- **History**, by Highland's rules (`server/history.js`, its `history.ts`):
  before a write replaces a text file, the version it replaces is kept when
  the write is from MCP, from another key than that version's, or when that
  version is 15 minutes old; always before a delete, a restore or a move over
  it. At most 20 versions per file; a move takes the history along. **History…** (the Open file
  dialog's file rows and the More menu) lists a file's versions, previews one
  and restores it. A daily cron deletes versions replaced more than 30 days
  ago. Copies live under `.csvmax/history/` in the
  bucket. Only this server has it: not `npx csvmax` or the mock.
- **Everything else** CSVmax asks of a server: `GET /?bases`, `?whoami`, and
  public links (**Store public URLs**) served at `/p/<id>/<name>` without a
  key, as on Highland. A public Markdown file is also a page at
  `/p-md/<id>/<name>` (Highland's renderer: plain serif, with math, Mermaid
  diagrams and code colors drawn by `/p-assets/page.js`), whose relative links
  and images work only for what is public; the file's `?public` answer gives it
  as `renderedUrl`. A public folder's `/p/<id>/` (and each folder in it) is a
  page listing its folders and files, with sort, a quick search and its
  `index.md` or `README.md` above. Thumbnails for S and M cards (made by CSVmax in the browser, kept
  under `.csvmax/thumbs/`), and **Upload…** is CSVmax's own uploader, with
  Optimize images. **Server files** (above) at `/app/server-files`, with the
  REST requests it needs, as Highland's: bulk `POST /` with `{"operations"}`,
  folder `PATCH` and `DELETE`, and `?public` on folders. Also Highland's
  `POST /api/csvmax/query` (SQL or a saved report over a table, JSON or CSV)
  and `GET /api/<file>?meta`, so scripts can use them without MCP.
- The API is at `/api/`, and also answers other origins (CORS), so
  csvmax.com or a dev server can connect to it with its URL and a key.
- **Agents (MCP)**: `https://<your worker>/api/mcp` is an MCP server
  (Streamable HTTP) with the same keys, sent as `Authorization: Bearer <key>`.
  Add it to Claude, Amp or any MCP client as a remote server. Its tools are
  Highland's, with the same names, inputs and descriptions:
  `csvmax_apps_guide`, `list_files`, `read_file` (text, images, base64, or an
  image's thumbnail), `write_file` (text or base64), `edit_file` (a list of
  exact find-and-replace edits), `rename_file` and `delete_file` (files or
  folders, one or many, checked before any runs), `public_link`,
  `table_metadata`, `base_metadata`, `sql_query`, and `file_history`,
  `restore_version`. A read-only key gets only the reading ones. `version` (a
  file's ETag, as on Highland) makes `edit_file` and `write_file` refuse,
  atomically, a file that changed since; `file_history` says when each version
  was replaced and which key wrote it (REST, bulk or MCP). `sql_query` runs a read-only SELECT (AlaSQL, as Run SQL) over a CSV or
  CSVY file, the table `data`, joining other files named as `[path/file.csv]`,
  or runs one of its saved reports by title; formula columns are worked out
  first, as the app shows them. It is Highland's `csvmax` module
  (`server/sql/`), so its limits are Highland's: on Workers Free (10 ms of CPU
  per request) only small files fit, about 1,000 rows of a typed CSVY file
  without formula columns, 200 of a plain CSV, far fewer with formula columns
  (see BACKLOG.md); answers show at most 200 rows. Make one key
  per agent in Manage keys…, so it can be revoked on its own. An agent can
  also use the plain HTTP API (SERVER-API.md). Only this server and the mock
  have it: on `npx csvmax`, `mcp` is a file name like any other.

**Sign in with Cloudflare Access (optional).** Without it, everyone connects
with a key as above. With it, the page connects at load with your Access login,
and no key is asked for:

1. Put Access in front of the Worker: in its Settings → Domains & Routes,
   enable Cloudflare Access on workers.dev (or, for a custom domain, add a
   self-hosted application for it in Zero Trust → Access → Applications). Cover
   every hostname the Worker answers on, or turn the others off.
2. Allow the people who may sign in (a policy such as Emails: you@…), and add a
   Bypass policy for the paths `/p/*`, `/p-md/*` and `/p-assets/*`, so public
   links and pages open without a login.
3. In the Worker's Settings → Variables and Secrets, add `ACCESS_TEAM_DOMAIN`
   (`<team>.cloudflareaccess.com`) and `ACCESS_AUD` (the application's
   Application Audience tag, under its Overview), and optionally
   `ACCESS_ADMINS` and `ACCESS_READ_ONLY`, emails separated by commas. An
   admin can also manage keys; read-only emails can only read; anyone else
   Access lets in can read and write.

Connected this way, **Disconnect** is **Log out** (it saves first, then signs
you out of Access). When the Access sign-in runs out, the page locks until you
sign in again in another tab, then saves what was waiting; or Log out.

The Worker checks Access's signed token itself (`server/access.js`: signature,
audience, issuer, expiry), so a hostname Access doesn't cover gets nothing
without a key.

**Keys behind Access.** Access stops every request without its login before the
Worker sees it, a key or not: agents, scripts, other devices, `?open=` links
and csvmax.com can't reach the API with a key alone. Either:

- add a Bypass policy for `/api/*` too, so the key guards the API on its own
  (your browser still connects with its Access login there, as the Worker
  reads Access's cookie when it comes; `/app/` stays behind the login), or
- keep `/api/*` behind Access and give each agent an Access service token
  (Zero Trust → Access → Service credentials, and a Service Auth policy on the
  application): it sends `CF-Access-Client-Id` and `CF-Access-Client-Secret`
  with its `Authorization: Bearer <key>`, and the key decides what it may do.

By hand: `npm run cf:deploy` (Wrangler creates the bucket on the first
deploy; then `npx wrangler@4 secret put ADMIN_TOKEN`). `npm run cf:dev` runs
it locally, with the bucket in `.wrangler/` and the key in `.dev.vars` (see
`.dev.vars.example`).

## Icons and the browser tab

- **The app's icon** is the CSVmax penguin, teal `#00BFC9` on a transparent
  background: `public/favicon/favicon.svg` is `brand/mark.svg` from
  csvmax/csvmax-website as it is, and `favicon.ico` (16, 32, 48),
  `favicon-16x16.png`, `favicon-32x32.png` and `android-chrome-192x192.png` /
  `-512x512.png` are drawn from it. `apple-touch-icon.png` (iOS fills
  transparency with black) and the manifest's maskable `maskable-512x512.png`
  put it on the app's dark background, `#161616`; the maskable one keeps it
  inside the middle 58% so a round mask doesn't cut it.
- **File icons**, in `public/icons`: `file-csv.svg` (a dark amber `#b88600`
  3×3 grid with its top-left cell filled, on a transparent background: the
  app's icon before the penguin, without its black tile) and `file-csvy.svg`
  (a yellow bar, the front matter, above the same grid made a little
  shorter). The amber is 3.3:1 on white and 5.6:1 on `#161616`. `icons.js` has them in line form
  (`file-csv`, `file-csvy`) for the path picker and
  Edit details.
- **The tab's favicon** (`src/favicon.js`) is the open file's icon, CSV or
  CSVY, local or from the server; the penguin with nothing open; a base's
  tile while a base is open. **The tab's title** is `CSVmax • <file name>`
  for a server file, `CSVmax` otherwise, and `<base name> · <table name>` in
  base mode.

## Development

```sh
npm install
npm run dev      # http://localhost:5173/app/
npm run build    # -> dist/app/
npm run preview  # serve the build
node bin/csvmax.mjs <folder> --app http://localhost:5173/app/   # local mode against the dev server
node scripts/mock-server.mjs       # a file server on :8787 (SERVER-API.md)
npm run cf:dev                     # the Cloudflare Worker, app and server, on :8788 (needs .dev.vars)
```

## Deployment

Firebase Hosting, project `csv-max`: `firebase.json` defines hosting target
`app`, which `.firebaserc` maps to the `csv-max` site (csv-max.web.app).
Every push to `main` deploys it (`.github/workflows/deploy.yml`). By hand:

```sh
npm run firebase-deploy
```

The app is built with Vite's base `/app/` into `dist/app/`, and the site
serves `dist`, so every file and page sits under `/app/`: every `/app/` path
that isn't a file falls back to `/app/index.html`, except under
`/app/assets/`, where a missing file is a 404, `/` redirects to `/app/`, and
old links `/f/<path>` to `/app/f/<path>` (query kept). Those same paths (the
page and everything but `/app/assets/`) are sent with `Cache-Control:
no-cache`, so a browser checks for a new page after a deploy instead of
keeping the old one for an hour. The rule is a regular expression without
lookahead, which RE2 doesn't have. No URL in the app names a host, so it
works the same at csv-max.web.app/app and csvmax.com/app, where csvmax.com
passes `/app` and `/app/*` through to this site.

**After a deploy**, a tab opened before it still runs the old build, whose
lazily loaded parts (dialogs, SQL reports, the Markdown reader…) the deploy
removed. When one fails to load (Vite's `vite:preloadError`, which every
`import()` and lazy component goes through), `src/update.js` shows "CSVmax was
updated." with a **Reload** button at the bottom right, once per page. It
never reloads by itself: unsaved edits in a local file or the demo would be
lost.

Every path is served with `Content-Security-Policy: frame-ancestors 'self'`,
so no other site can frame the app.

Settings this browser kept under the old name's `csvhaus:*` keys (the server
connection, recent files, views, theme…) move to `csvmax:*` once, on the first
load after the rename (the script in `index.html`).

## Project layout

```
index.html                  pre-paint theme script (and the one-time csvhaus:* → csvmax:* key move), icons, manifest
public/favicon/             the app's icons (the penguin) and site.webmanifest
public/icons/               the CSV and CSVY file icons (file-csv.svg, file-csvy.svg)
public/apps-guide.md        How to build a CSVmax app (csvmax.com/app/apps-guide.md), also the apps' Copy prompt for AI
npm/README.md               the npm package's README (swapped in by prepack)
bin/csvmax.mjs              npx csvmax: local mode's file server for a folder, which opens CSVmax connected to it (the npm package)
pages/                      Highland's public pages' scripts (page.js: KaTeX, Pele, Shiki; folder.js search), built into dist/p-assets
SERVER-API.md               the file server API that Connect to your server and npx csvmax follow
server/
  api.js                    that API as one fetch-style handler over a store: files, ?bases, ?whoami, named keys (?keys), public links (/p/)
  mcp.js                    the API as an MCP server at <api>/mcp (the Worker's and the mock's): file tools and sql_query, the same keys
  pages/                    Highland's public page renderer (Comark): Markdown at /p-md/<id>/…, public folder pages
  sql/                      Highland's `csvmax` module for sql_query: AlaSQL over CSV/CSVY files (noeval.js runs its generated code in Workers)
  access.js                 Cloudflare Access's login as a key: its JWT checked against the team's keys, emails to admin or read-only
  r2.js, folder.js, memory.js  its stores: an R2 bucket (Cloudflare, with file history), a folder (npx csvmax, .gitignore and hidden files kept out), memory (the mock)
  worker.js                 the Cloudflare Worker: the app from dist (its headers, the server's <meta>), /api/ on R2, /p/ public links and folder pages, /p-md/ Markdown pages
  node.js                   Node's http requests as Requests and Responses, for npx csvmax and the mock
wrangler.jsonc              the Worker's config: assets, the R2 bucket; .dev.vars.example its secret (ADMIN_TOKEN)
scripts/mock-server.mjs     a local file server for trying Connect to your server (not part of the build)
src/
  main.js                   entry
  update.js                 "CSVmax was updated. Reload" when a lazy part of an older build fails to load
  image-worker.js           Add image's Web Worker: Squoosh's codecs (@jsquash MozJPEG, WebP, OxiPNG, resize) and libimagequant, each .wasm fetched when first needed
  favicon.js                the browser tab's favicon: the app's own, the open file's kind or a base's tile
  Root.vue                  one file (App) or a base (BaseApp, lazy); ?open= links; local mode's #local=; the demo's welcome popup over a base; Exit demo (exitDemo)
  demo.js                   the demo's server and key (Try the demo), when its welcome popup or picker shows (and whether it was asked for), the tab's demo mark
  App.vue                   layout, tabs, toolbar, file open/drop, download options, persistence; one base table in base mode
  BaseApp.vue               base mode (lazy): the base file, an App per table, the URL, favicon and background, base SQL reports; an encrypted base's opening, saving, per-table merge, Encrypt this base… and Decrypt…
  base.js                   a base file read and written (YAML), table names, its apps' entries, renaming a table in reports (lazy)
  apps.js                   a base's apps: the sandboxed frames' pages, their Content Security Policy and CDN list, the csvmax helper put in each, the guide
  appbridge.js              the CSVmax side of the apps' bridge: tables, rows, SQL and openRow answered from the base's tables, change events throttled
  windows.js                a base's desktop mode: its windows' boxes, opening, raising, moving and resizing inside the desktop, minimizing and maximizing; when Esc closes one
  sealed.js                 encrypted bases (*.base.enc): the format, WebCrypto encrypt/decrypt, passphrases kept in the tab's memory
  base-icons.js             base icons (44 suggested Lucide SVGs, the full set lazily), color palettes, dark colors, favicon (lazy)
  csv.js                    parse and serialize (Papa Parse), delimiter names
  filter.js                 column filter conditions and how they combine
  chips.js                  chip options' colors and palette, common words' colors, the colors older columns showed, multi-select lists
  types.js                  field types and their groups, a column's type entry: read, write, check, convert and suggest cell text in a column's format
  icons.js                  inline SVG icons, the field type icons among them (Lucide, ISC)
  links.js                  URL and email cells: what links where, email check
  svg.js                    draw the grid as SVG for Copy as SVG
  mdtable.js                a GitHub-style Markdown table, for Copy as Markdown and SQL results
  prompts.js                Copy prompt for AI: the formula, SQL and app prompts, with columns and samples
  csvy.js                   CSVY: split off YAML front matter, view ⇄ front matter, js-yaml read/write (lazy)
  server.js                 Connect to your server: connection (a link's or local mode's for one tab), demo mode (writes kept in memory), list/read/write/upload/rename/delete requests and their errors, server CSV files' views, moves for other tabs, encrypted bases' tables in the tab's memory (the vault); Server path cells: the file tree, the path picker's request, images as object URLs
  editor.js                 CodeMirror setup for the Text tab: search panel, theme, line endings
  sql.js                    SQL reports: AlaSQL over the parsed rows, MIN/MAX for dates, column checks, examples, SQL editor (lazy)
  sqlfiles.js               SQL reports: other server CSV/CSVY files named in a query, downloaded, typed and rewritten to tables (lazy)
  markdown.js               Markdown cells: marked's tokens built into safe DOM nodes, plain text for SVG (lazy)
  htmltags.js               the HTML Markdown may hold (<code>, <img>, <sup>, <sub>, <details>), read for markdown.js and comark.js
  formula.js                formula columns: Jexl + Formula.js, column references, results and their types (lazy)
  theme.js                  light/dark toggle, persisted
  fullscreen.js             Full screen: the Fullscreen API's state, and the rounded frame while on
  shift.js                  whether Shift is held, for controls that relabel with it
  style.css                 CSS-variable palette for both themes
  table.css                 Tabulator restyled with that palette
  components/
    CsvTable.vue            the Tabulator table: editors, chips, Markdown, typed and formula columns, invalid cells, menus, copy/cut/paste, Enter and Tab moves, rename, move, freeze, filter, zoom, visibility, row checkboxes and drag; the gallery's way in
    GalleryView.vue         the Gallery tab: cards (or image-only cards in justified rows), card drag, + New card, ⌘Z
    CardPopup.vue           an opened card or table row: every field, edited with the table's editors; ← / →; the Markdown reader; a server .md file as main content, edited and saved with a change check; the main image, full size; Customize popup (title, main content, main image, size, zoom)
    CustomizeCards.vue      Customize cards (Gallery toolbar): title, fields and their order, main content, main image, cover on cards, image-only cards
    MainImage.vue           a card's main image: in the popup's sidebar or as a card's cover or an image-only card; URL or server image, placeholder
    PathPicker.vue          the Server path picker (lazy): the server's tree filtered to a kind, search, Path box (one per line with Allow multiple), Upload…, public links, Connect when not connected
    StoppedDialog.vue       local mode's npx csvmax stopped: blocks the page; unsaved files to download, the command to run again, Disconnect
    UploadDialog.vue        Upload… in the Server path picker: folder tree, New folder, drop or choose files, numbered names, Optimize images, Add image…, upload (lazy)
    ImageDialog.vue         Add image (Highland's image window): one image optimized, resized, named and uploaded, Make public; from Server files and the uploader (lazy)
    UploadedView.vue        Add image's Uploaded view: public, thumbnail and path links of images just uploaded public
    PathPreview.vue         a Server path field in the card popup (lazy): its .md file read, its image, a list with thumbnails for several, or Missing
    FieldDialog.vue         the Field settings dialog: name, types by group in a sidebar, the type's settings, Data ⇄ Formula confirmation
    ChipFields.vue          Chips settings in it: single/multi-select, Allow new values, One color, the options list (palette, rename, drag, delete, add)
    SuggestionsDialog.vue   the Review suggestions dialog: suggested types per column, apply or dismiss
    FormatFields.vue        the type sidebar with icons, and a type's format settings with an example
    FormulaFields.vue       Formula settings in it: formula, hint, examples, preview with error count, result format
    ButtonFields.vue        Button settings in it: label (text or formula), Open URL or Open app with its app and parameter, the first rows' buttons
    ColumnsMenu.vue         the Hide columns dropdown
    DownloadMenu.vue        the Download and Copy as dropdowns: one item per option (App.vue's DOWNLOADS, COPIES), each with a note
    BaseHeader.vue          base mode's header: icon and name with the base's menu (Show as Desktop / Tabs), a tab per table, "N more"
    WindowControls.vue      a desktop window's Minimize and Maximize / Restore buttons
    AppFrame.vue            a base's app in its sandboxed frames, answering its calls (appbridge.js), told its table as a view, or a Button's table, param and row
    DeskScope.vue           provides a desk (windows.js) to what is in it: Button-opened apps' popups in tabs have one of their own
    Notepads.vue            Server files' notepad windows, one per file, on the page's own desk (with its dock) or a base's desktop (lazy)
    NotepadWindow.vue       one notepad: a server text file in a plain editor in a desk window, Save and ⌘S, asks before closing with changes
    AppButtons.vue          the header's base-level apps: a named button, icon buttons, or two and a dropdown; one dropdown on a small screen
    PickMenu.vue            the dropdown the header's apps and the view switcher share: pick one, the one shown checked
    AppDialog.vue           Edit details' New app… and Edit HTML…: an app's name and HTML, with Copy prompt for AI
    WindowEdges.vue         a desktop window's edges and corners, dragged to resize it
    BaseDetails.vue         Edit details… (lazy): Details (name, icon search, icon color, background), Tables, Apps (name, icon, order, place, HTML)
    BaseList.vue            the Open file dialog's base cards (lazy)
    BaseIcon.vue            a base's icon on its tile
    ViewSwitch.vue          base mode's Table | Gallery | <apps that are views> | Text; one dropdown with two or more apps
    FullscreenButton.vue    the header's Full screen button, beside the theme toggle
    DemoBadge.vue           the header's About this demo (the welcome popup) and Exit demo buttons in demo mode
    DemoWelcome.vue         the demo's welcome popup, and its picker of bases (no base open, or Open another base… in a base)
    DemoBases.vue           the picker's cards: the demo's bases (lazy)
    ServerConnect.vue       the Connect a folder or server button and form (npx csvmax for a local folder, then a remote server's URL and key; on CSVmax's own server, its key first), in the bottom-right corner; Manage keys… with the admin key; Disconnect
    AccessDialog.vue        the Cloudflare Access sign-in ended: locks the page; Sign in again (another tab) or Log out
    HistoryDialog.vue       History… on CSVmax's own server (lazy): a file's kept versions, a preview, Restore
    KeysDialog.vue          Manage keys… on CSVmax's own server (lazy): its named keys, Make key (the token shown once), Revoke
    OpenDialog.vue          the Open file dialog while connected: the server's bases as cards; New base…; New file ▾ (blank, Upload…, Paste); Server files; Disconnect while nothing is open
    ConfirmDialog.vue       every question about the local table and uploads (Continue where you left off?, Clear, Discard, Open for editing?), with a table preview; an encrypted base's questions
    PassphraseDialog.vue    an encrypted base's passphrase: asked to open one, chosen for a new one or for Encrypt this base…
    ServerPathDialog.vue    New file, Save to server (an upload), Save a copy and Rename / Move…: folder, name, CSV or CSVY, overwrite check
    DeleteDialog.vue        Delete… of a server file: confirm, then delete
    GoneDialog.vue          the open server file is gone from the server: open where it moved, save mine as a copy, or close it
    ConflictDialog.vue      a server file changed there and here: reload theirs, overwrite with mine, or save mine as a copy
    PasteDialog.vue         a paste bigger than the table: add the columns or rows it needs, or skip the extra cells
    FilterMenu.vue          the Filter dropdown: column conditions joined by AND / OR
    TextPane.vue            Text tab toolbar around the editor; CSV / YAML sub-tabs for CSVY
    SqlDialog.vue           the SQL report popup: title and save status, examples, editor and results with a divider, results filter, Download CSV, Copy as Markdown
    ReportsMenu.vue         the SQL reports dropdown: open, new, reorder (drag or arrows), delete
    AiPrompt.vue            the Copy prompt for AI box: read-only prompt, sample values switch
    dropdown.js, .css       shared behavior and look of those two dropdowns
```

## License

[MIT](LICENSE)
