# Backlog

Known follow-ups and small gaps that were left open when features shipped.
Remove an item when it is fixed; add new ones as they come up.

## SQL reports

- The "wrong result until scrolled" report (Страны авторов in books.csvy)
  didn't reproduce: every first run on a fresh open gave the full JOIN. A
  stale AlaSQL join index on `data` was fixed meanwhile (`run` in `sql.js`);
  it gave wrong JOINs only with the open file on the joined side.
- A column named like an AlaSQL keyword (`Total`, `Value`, `Count`…) has to be
  bracketed (`[Total]`); bare, it is a parse error that doesn't say so.
- The unknown-column check treats any alias (`AS x`) anywhere in the query as
  a known name, and only suggests a fix for a difference in case.
- Reports are kept per file: opening another file starts with none (a CSVY
  file brings its own), so a report can't be reused across files.
- Server files in a query: a plain CSV's types are detected from up to 400
  sampled cells per column (as Review suggestions does), so a column that
  turns ambiguous or non-date further down still converts by that guess
  (unreadable cells become NULL). Header row is assumed for plain CSV.
- The example JOIN with another server file reads up to three small (≤ 1 MB)
  files each time the popup opens.
- `alasql` is pinned to 4.10.0: later releases pull in react-native through an
  optional dependency. The report lockdown (`checkSafe` in `sql.js`) allows
  AlaSQL's parse node types and built-in functions by name as 4.10.0 has
  them: an upgrade needs it checked again.
- A column whose name holds a backslash or a line break can't be used in a
  query (refused, as AlaSQL would write it into its compiled code unescaped).

## Field types

- **Formula columns saved with a Percent format before percents became their
  digits** now show their results as digits: a formula giving 0.5 shows 0.5%,
  not 50% as before. Edit the formula to `* 100`. Typed cells are unaffected
  (their text is the same).
- Currency symbols ₼ and ₾ need a font that has them (macOS and Windows do;
  some Linux setups show a box).
- Chips in open mode: the column's values are worked out from every cell each
  time the settings or the picker open; on very large files that is a pass
  over the column.
- Type suggestions only count cells written exactly in one format; a column
  mixing `2024-03-05` and `05.03.2024` isn't suggested even though applying
  Date would convert both.
- Auto-number: "Row 14" in Field settings' refusal counts rows in file
  order, which is the row number shown only while the table isn't sorted or
  filtered.
- Auto-number: Remove duplicate rows compares every column, so with an
  Auto-number column no two rows are ever duplicates.
- Auto-number: a Formula column can't turn straight into one (Field settings
  says to make it a Number first). Converting one back to Number uses
  Number's default format, so 1234 becomes 1,234 unless Thousands is set to
  None in the dialog.
- Auto-number: a repeated number is still a whole number, so the next row
  goes on from the largest of all of them, repeats included.

## Formulas

- Renaming a header by editing the Text tab breaks formula references
  (`#NAME?`); renaming in Field settings rewrites them.

## Connect to your server

- A new server file exists on the server only from its first edit: the server
  refuses empty files. For the same reason, emptying a server CSV file can't be
  saved ("Not saved: the server can't keep an empty file").
- No locking: the check before each save narrows the window, but a write from
  another device between that check and the save is overwritten (last write
  wins), without asking.
- Changes from elsewhere are only noticed when the page gets the focus back or
  before a save, not while you look at it.
- Edits made in the second before closing the page are lost if you leave
  anyway; the page only warns, it can't save while closing.
- Rename, move and delete are for one file at a time: folders can't be
  renamed or deleted from csvhaus (Highland can, with a trailing `/`), and a
  move keeps the file's format.
- Another tab learns where its file went only when it was moved from the same
  browser (`csvhaus:server-moves`, the last 50); moved from another device,
  the tab only knows it is gone and offers to save it as a copy. The same
  goes for views of server CSV files: they follow a move only in the browser
  that made it.
- A file opened in two tabs and moved in one: until the other tab saves or
  gets the focus back, its URL and status still name the old path.
- In the Open file dialog a file's Rename, Move and Delete show on hover or
  keyboard focus (always on touch screens); there is no context menu.
- Recent files and server CSV files' views are kept per browser.
- The change check trusts the server's `size` and `uploaded`: a save from
  elsewhere with the same size within the same timestamp isn't noticed, and a
  server whose `GET /` reports a different `uploaded` than its `POST` returned
  would ask on every save.
- A link names only the path: opened on another server (or by someone
  connected elsewhere) it opens that path there, or says it is missing.
- A file made with New file… and not saved yet reopens empty on reload only in
  the tab that made it; a link to it elsewhere says it is missing.
- Disconnecting in one browser tab leaves the others connected until they
  reload; connecting doesn't reach other tabs either.

## Column widths

- A new column's 160 px start lasts until it is measured again with cells in
  it: columns a wider paste added shrink to their cells at their next
  re-measure.
- Double-clicking a column's edge fits it to its content exactly, below the
  80 px floor if the content is narrower: it counts as sizing it by hand.

## Toolbar

- Header row's "looks like names" guess is simple (no blank, repeated or
  numeric cell in the first row), so its dot can show for a file whose names
  are numbers (years).

## Pickers, URL columns and adding at the end

- The "+" column popover adds a typed column with its type's default format
  (YYYY-MM-DD, $…); pick another in Field settings afterwards.
- URL and Email columns only know ASCII domains: a bare `münchen.de` is
  flagged "Not a link" (`https://münchen.de` works), and `x@münchen.de` "Not
  an email address".
- The time list only offers half-hour slots; other times are typed.
- Bug reported by the owner, for the next batch: in a Chips cell's picker
  (the list under the cell editor, with counts), clicking an option other
  than the current one doesn't set the cell's value. Seen on a single-select
  Chips cell holding "Sah", with "Sah" typed in the editor and "Sah"
  outlined as current; clicking Icerişeher, Sahil and so on left it
  unchanged. Check mouse clicks (not only keys) on both single and
  multi-select, with and without typed text, in the table and the popup.
  Owner's request with it: make the Chips editor work like Diamant's
  single/multi select (rustamli/diamant, private:
  packages/diamant-web/frontend/select-popup.js, used by DataGrid.vue's cell
  editor and the expanded row): a filter box over the options with a check
  on the selected ones, a blank row that clears the cell, an "Add option"
  row when the typed text matches nothing exactly; single-select commits
  and closes on the first pick (Esc cancels), multi-select toggles and
  stays open, committing on close (Esc means done). Keep CSV Haus's own
  chip colours and counts.
- Owner's request for the next batch: a Chips setting in Field settings to
  turn off per-value colours, so every chip in the column is one colour.
  Off by default (today's colours). Saved with the column's type like other
  Chips options (csvhaus:view and CSVY), and applied everywhere chips show:
  cells, the editor's list, cards, the popup and the filter's suggestions.
- Adding a row (+ Add row, Shift for top, Insert above/below) while a sort
  is active pins the new row only until its first edit is done; moving to
  the next cell re-sorts it somewhere else, so it's hard to find and finish.
  Owner's request for the next batch: with a sort active, open the new row
  in the row popup right after adding it, so all its fields can be filled
  in one place (the Gallery's + New card already does this).

## Gallery view

- Server path, Allow multiple: filters, sorting and SQL see the cell's text
  with its line breaks; "contains" matches any of the files, but there is no
  per-file "has" rule as for chips.
- Server path, Store public URLs: the picker's tree can't mark the files a
  cell already holds as URLs (a `/p/<id>/` URL names no path), and a URL from
  another server or a dead link only shows as "Can't show it" or "Missing"
  once it fails to load. ⌘Z after converting a column puts the paths back but
  leaves the links on in Highland (by design; turn them off there).
- Owner's request for the next batch: a multi-file Server path cell shows
  "📎 3 files" with an emoji; use a paperclip icon from the app's icon set
  instead (no emoji as UI icons anywhere in CSV Haus). `pathNode` in
  CsvTable.vue; also the "Allow multiple" hint in FieldDialog.vue.
- Owner's request for the next batch: Server path chips (`.path-chip` in
  table.css) make the cell and row slightly taller than a plain cell,
  likely from the chip's 1px border. Keep them one line tall as `.chip`
  does (for example an inset box-shadow instead of a border), in every row
  height and Gallery card.
- Upload… shows only when the server answers `GET /?whoami` as Highland
  does, and frames `<server>/ui/pick/`, which only allows the two production
  origins and `http://localhost:5173`: a dev server on another port, or a
  preview channel, gets a frame the browser refuses (the modal says the page
  didn't answer after 20 seconds).
- Customize cards keeps the order of the fields that are shown; hidden ones go
  back to table order, and a column added later isn't on cards until ticked.
- An edit in the popup doesn't re-run filters (as in the table): a card that
  stops matching stays shown until the filters change.
- Card field heights: "text that often runs past a line" is guessed from the
  first 200 rows shown and an average character width, so a column of
  borderline lengths can get one line too few (cut off) or too many.
- Markdown hover preview: Tabulator's tooltip is kept in place while the
  pointer is over its cell by patching `TooltipModule.prototype.mousemoveCheck`
  (CsvTable); a Tabulator upgrade may need it looked at again.
- Main content: a wide table whose cells can wrap wraps instead of scrolling;
  only one too wide even wrapped scrolls sideways.
- HTML in Markdown (`htmltags.js`): a `<details>` section has to start a block
  and its `</details>` end a line; one in the middle of a paragraph is text.
  Its `</details>` is found by counting tags, so one inside a code block in
  the section ends the section there (the rest shows as it falls, safely).
  Sections nest 16 deep in the reader; deeper ones are text. An `<img>`
  height in percent is kept as an attribute but has nothing to be a percent
  of, so the image keeps its own height.
- Server path images (popup and card covers) are kept per file open, and so
  is a failure: an image uploaded after it was found missing shows once the
  file is opened again.
- A Server path main content with unsaved edits asks before going to
  another card or closing; Delete card, an undo that takes the row away, or
  opening another file drop them without asking.
- Hovering a `.md` Server path cell downloads the file every time the
  preview opens (nothing is cached), and the popup's "Missing" check for
  other files reads the server's list (kept for 4 seconds).
- The card cover is a 120 px band (at 100%) with the image cropped to fill
  it. A URL column still flags `data:` images "Not a link", though they show
  as the main image.
- In the path picker with Folders only, a click on a folder picks it; its
  caret opens it. Esc in the search box first clears it (the browser's way),
  a second Esc closes the picker.
- Image-only cards: an image's proportions are only known once it loads, so
  the first time through, a row reflows (and the rows after it move) as its
  images arrive. Every image load lays out the rows for all cards again (a
  pass over the rows, once a frame); fine at 5,000 rows, not measured at
  100,000.
- Title, main content and main image changes (Customize popup or Customize
  cards) are steps in the table's history, so a ⌘Z in the table can undo
  one of them rather than an edit; the other Customize cards settings
  (fields, covers, image-only, Card size) aren't in the history.
- Popup zoom scales the popup (CSS `zoom`), not the pickers and lists its
  fields open on the page (dates, chips, the path picker): those stay at
  100%, as they do over a zoomed table, placed against the zoomed field.
- Popup size L is never smaller than M (1320 px wide with main content), so
  in a window under about 1430 px wide the two look the same.
- Gallery view is turned off only from the Table tab's "⋯ More" (the Gallery
  tab's "⋯ More" doesn't have it). Owner's request for the next batch: add
  the Gallery view checkbox to the Gallery tab's "⋯ More" too; unticking it
  there goes back to the Table.
- Customize popup lists Long text columns as main content too, as Customize
  cards does.
- Main content: Comark's components syntax (`::name`, `:name[…]{…}`) and
  attributes (`{.class}`) are off, so they show as written.

## Opening a row

- The row gutter is 18 px wider (at 100%) on every row for the expand icon,
  shown or not.
- ⌘Z / ⌘Y while the row popup has the keys is handled in App
  (`onRowUndoKey`), a copy of GalleryView's `onUndoKey`; Customize popup's
  menu has a third (`onCustomizeKey` in CardPopup), so a pick in its lists
  can be undone without leaving them.

## Clipboard and keys

- Copy puts only plain text on the clipboard (no HTML table), so a paste into
  Docs or Word gives tab-separated text, not a table.
- Paste from the cell menu needs the browser's clipboard permission; where it
  is refused the status bar says to press ⌘V.
- Rows a paste adds go at the end of the file; with a filter on, they show only
  if they pass it (edits don't re-run filters).
- A paste of one value fills a multi-cell selection, but a block isn't repeated
  to fill a bigger selection, as Excel does.
- Tab on a chips cell with a value highlighted in its list takes the value and
  stays in the editor; the next Tab moves.

## Filters

- A "has" / "doesn't have" rule stays as it is when its column stops being a
  multi-select Chips column (Field settings): it still splits the cell's text
  at commas, and shows in the condition list only while picked.

## Other

- An edit doesn't re-run filters: a row that stops matching the quick filter
  or a column filter stays shown (and counted) until the filters change. The
  same holds for an edit in a row opened in the card popup: ← / → still step
  through it.

- Row ticks reset whenever the table is rebuilt.
- Toggling Header row renames columns and their settings follow, but saved SQL
  report queries are left as written (a decision): a query naming a column by
  its old name fails with "No column named …" until edited.
- Copy as SVG draws multi-select chips on one line, even in Medium / Tall
  rows where the grid wraps them.
- "Trim and collapse inner spaces" also collapses spaces inside Markdown code
  blocks (indentation is kept).
- Opening a CSVY file also sets header row, delimiter, both text sizes (Table
  and Gallery), the card popup's size and zoom, and row height, which are global settings and carry over to the next plain CSV file.
