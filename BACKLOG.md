# Backlog

Known follow-ups and small gaps that were left open when features shipped.
Remove an item when it is fixed; add new ones as they come up.

## Undo

- **Turning chips or Markdown on or off can't be undone.** Field type changes
  are one ⌘Z step; the chips and Markdown toggles are not in the history.
- **Pasting can't be undone.** Tabulator's range paste writes cells without
  recording history, so ⌘Z skips over a paste to the step before it.

## Run SQL

- **`MIN` / `MAX` return nothing on date columns.** Typed dates reach AlaSQL as
  ISO strings (so `=`, `>`, `BETWEEN` work), and AlaSQL's `MIN` / `MAX` ignore
  strings. Workaround: `ORDER BY [Day] LIMIT 1`. Fix idea: custom aggregates.
- A misspelled column name returns empty values rather than an error
  (AlaSQL is schemaless).
- `alasql` is pinned to 4.10.0: later releases pull in react-native through an
  optional dependency.

## Summary row

- **A very narrow column cuts off the function name** in its summary cell.
  Picking a function auto-widens columns that aren't user-sized, but not
  columns the user dragged narrow.

## Formulas

- A formula can't reference another formula column (it shows a clear error).
- Renaming a header by editing the Text tab breaks formula references
  (`#NAME?`); renaming from the column menu rewrites them.

## Other

- An edit doesn't re-run filters: a row that stops matching the quick filter
  or a column filter stays shown (and counted) until the filters change.

- Row drag works with a mouse only, not touch.
- Row ticks reset whenever the table is rebuilt.
- Multi-select chips stay on one line even in Medium / Tall rows.
- "Trim and collapse inner spaces" also collapses spaces inside Markdown code
  blocks (indentation is kept).
- Opening a CSVY file also sets header row, delimiter, zoom and row height,
  which are global settings and carry over to the next plain CSV file.
