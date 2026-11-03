# Backlog

Known follow-ups and small gaps that were left open when features shipped.
Remove an item when it is fixed; add new ones as they come up.

## SQL reports

- A column named like an AlaSQL keyword (`Total`, `Value`, `Count`…) has to be
  bracketed (`[Total]`); bare, it is a parse error that doesn't say so.
- The unknown-column check treats any alias (`AS x`) anywhere in the query as
  a known name, and only suggests a fix for a difference in case.
- Reports are kept per file: opening another file starts with none (a CSVY
  file brings its own), so a report can't be reused across files.
- `alasql` is pinned to 4.10.0: later releases pull in react-native through an
  optional dependency.

## Summary row

- **A very narrow column cuts off the function name** in its summary cell.
  Picking a function auto-widens columns that aren't user-sized, but not
  columns the user dragged narrow.

## Field types

- **Formula columns saved with a Percent format before percents became their
  digits** now show their results as digits: a formula giving 0.5 shows 0.5%,
  not 50% as before. Edit the formula to `* 100`. Typed cells are unaffected
  (their text is the same).
- Currency symbols ₼ and ₾ need a font that has them (macOS and Windows do;
  some Linux setups show a box).
- Type suggestions only count cells written exactly in one format; a column
  mixing `2024-03-05` and `05.03.2024` isn't suggested even though applying
  Date would convert both.

## Formulas

- Renaming a header by editing the Text tab breaks formula references
  (`#NAME?`); renaming from the column menu rewrites them.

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
- No rename, move or delete of server files: the API has none.
- Recent files and server CSV files' views are kept per browser.

## Toolbar

- Header row's "looks like names" guess is simple (no blank, repeated or
  numeric cell in the first row), so its dot can show for a file whose names
  are numbers (years).

## Pickers, URL columns and adding at the end

- The "+" column popover adds a typed column with its type's default format
  (YYYY-MM-DD, $…); pick another in "Field type…" afterwards.
- Columns inserted from the header menu (Insert column left / right) still
  can't be undone; only the "+" column (and "+ Add row") can.
- Render as URL only knows ASCII domains: a bare `münchen.de` is flagged
  "Not a link" (`https://münchen.de` works).
- The time list only offers half-hour slots; other times are typed.

## Gallery view

- Card drag works with a mouse or pen; touch scrolls instead of dragging.
- Only the first 200 cards are drawn at first; more come as you scroll, and
  every change redraws the drawn ones (fine for thousands of rows, slow for
  very large files).
- Customize cards keeps the order of the fields that are shown; hidden ones go
  back to table order, and a column added later isn't on cards until ticked.
- An edit in the popup doesn't re-run filters (as in the table): a card that
  stops matching stays shown until the filters change.

## Other

- An edit doesn't re-run filters: a row that stops matching the quick filter
  or a column filter stays shown (and counted) until the filters change.

- Row drag works with a mouse only, not touch.
- Row ticks reset whenever the table is rebuilt.
- Copy as SVG draws multi-select chips on one line, even in Medium / Tall
  rows where the grid wraps them.
- "Trim and collapse inner spaces" also collapses spaces inside Markdown code
  blocks (indentation is kept).
- Opening a CSVY file also sets header row, delimiter, zoom and row height,
  which are global settings and carry over to the next plain CSV file.
