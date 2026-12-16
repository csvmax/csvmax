# Features

The full reference for the editor: tables, the gallery, the Text tab, field
types, formulas, SQL reports, files and servers.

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
  `POST <url>/<key>?thumb&of=<uploaded>` (always WebP: in Safari, whose
  canvas can't write it, through Add image's WebP encoder; Highland takes
  WebP ones only).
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
  Redo, Hide columns, Filter, Group, SQL reports, Review suggestions and a
  "⋯ More" menu with Header row, Gallery view and Delimiter (with a server
  file open, also its **History…** where the server keeps versions, see
  [Self-hosting](self-hosting.md), **Rename / Move…** and **Delete…**); on the right the
  Sorted by chip, the quick filter box (it widens while in use), Row height
  and Text size. A dot on "⋯ More" says the delimiter was set by hand or
  Header row differs from what the first row looks like ("first row looks
  like data / names" next to it). When your setting is right, ✕ beside that
  hint hides it and its dot for this file (kept with its view and in CSVY);
  it shows again when the first row changes or Header row is toggled. In a narrow window,
  items that don't fit move into "⋯ More" instead of wrapping: the left
  side's menus first, the rightmost first, and Row height (Card size) and
  Text size last.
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
    [Links between tables](bases.md#links-between-tables)).

  Changing the type is one step ⌘Z undoes (Field settings saves the name and
  the type together). Esc or a click outside after a change asks **Discard
  your changes to this column?** (Keep editing or Discard). Types are part of the view, follow a column when it is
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
  connected, it says "Connect a folder or server to browse its files", with
  the `npx csvmax` command (and Copy) for a folder on this computer, or
  **Connect to a remote server…** (the URL and token right there); the Path
  box works either way. Hovering a cell shows its path, and for a path ending in `.md`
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
    AVIF and BMP turned into WebP (JPEG only where no WebP encoder works), PNG kept lossless, and
    EXIF (GPS location, camera details) left out, its orientation applied
    first; the list shows both sizes. SVG and GIF go as they are. Upload
    sends each file with `POST <url>/<key>` (up to 10 MB), and once
    all are there their paths fill the cell; when some fail, **Try again** or
    **Use the N uploaded**. With Store public URLs the paths are then made
    public as picked ones are. Where the server keeps thumbnails (whoami's
    `thumbnails` module: CSVmax's own and Highland), each image gets one, made
    in the browser. For images and All files, **Add image…** opens the
    **Add image** window (see [Server files](self-hosting.md#server-files)) on the folder picked, to set one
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
  1042`; see [Apps](bases.md#apps)). A row whose URL or parameter formula is empty or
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
  suggestion picked. Besides number, date and time types it suggests
  Checkbox (yes / no, `TRUE` / `FALSE`, x… in one style's spelling; not
  1 / 0, which are numbers), Chips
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
  found on server: …", "Connect a folder or server to use …", or why a download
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
  says to run `npx csvmax` in the folder (with Copy; see [Local mode](local-mode.md)), and whose
  second, **Connect to a remote server**, takes the
  URL of your own file server and a bearer token (the same form opens in the
  middle of the page from **Connect…** in the empty page's "Connect a folder
  or server for more" block,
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
  one marked (see [Bases](bases.md)). One column on a phone; only the cards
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

