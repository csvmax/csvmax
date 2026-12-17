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

- **Checkbox and Rating**:
  - No icon or color choice for Rating (Diamant has none either): stars only,
    in the theme's `--star` yellow. No "new rows start checked" default for
    Checkbox (Diamant's `defaultChecked`): a new row's box is unchecked.
  - A formula column can't have a Checkbox or Rating format: a formula giving
    TRUE / FALSE shows TRUE / FALSE as text, not a box.
  - Review suggestions offers Checkbox for columns written in one style's
    spelling (yes / no, x, TRUE / FALSE…), not for 1 / 0 (suggested as
    Number) and never Rating; SQL over a plain CSV server file never detects
    either (they stay text there).
  - A click on a star clears the rating only when it is the cell's own
    rating; a Rating column's cells take whole numbers only (no half stars).
  - Space toggles the selected checkboxes only while the active cell is in a
    Checkbox column, and digits rate only while it is in a Rating column; a
    mixed selection changes only the cells of that kind.
  - Keys and clicks in a Gallery card itself don't edit (only its popup
    does). Group headers and the row popup show the stars at the text's
    size; Copy as SVG draws them at the grid's.
  - Copy as Markdown writes `✓` / nothing and `★★★☆☆`, not the file's text;
    Download and ⌘C copy the file's text.
  - The server's SQL copy (`server/sql/types.js`) has the readers ported by
    hand, not Review suggestions' Checkbox detection.
- **Formulas shown as Chips**:
  - Only formula columns: a Lookup or Rollup can't show its values as Chips.
  - Add values from results reads the first 5,000 rows (as the dialog's error
    count does); a value only further down is typed in by hand. A value the
    formula stops giving stays in the list until deleted.
  - Turning the column into data (Field settings → Chips) doesn't carry the
    list over: the new Chips column starts its options from its cells.
  - A result of only commas and spaces (`, `) shows no chips but isn't empty
    to the "is empty" filter, which reads the result's text.
  - The cell's tooltip and Copy as Markdown give the result's text (`Docs, `),
    not the chips joined anew.
  - Gallery cards give the field two lines only when some of the first 200
    rows' results hold a comma.
- **Formula columns saved with a Percent format before percents became their
  digits** now show their results as digits: a formula giving 0.5 shows 0.5%,
  not 50% as before. Edit the formula to `* 100`. Typed cells are unaffected
  (their text is the same).
- Currency symbols ₼ and ₾ need a font that has them (macOS and Windows do;
  some Linux setups show a box).
- Chips options: a value written into the file outside CSVmax (Highland, MCP,
  a text editor) that isn't an option yet shows the color it would get as one
  until CSVmax next saves the file and adds it; another value added meanwhile
  can take that color first, so it may change once. In a column without new
  values such a cell is marked, and keeps a color worked out as before options.
- Chips options: a value a cell edit adds to the options stays in the list
  after that edit is undone (the list isn't part of the edit's step); delete
  it in Field settings.
- Chips options: the colors a column showed before options are worked out
  once, from the cells as they are when it is first opened by this version;
  a column with over nine non-common values had repeats then and keeps them.
- Chips options are worked out from every cell after each burst of edits (a
  pass over the column), and when the settings or the picker open.
- Chips editor: the list shows the first 200 matching values ("N more — type
  to narrow"). A multi-select pick adds the value at the end of the cell, not
  in the list's order. A cell's chips in the field are cut off at its edge
  while the list is open (the cell's own width, with the caret). The filter's
  value suggestions are plain text, not chips, so they show no option colors.
- Type suggestions only count cells written exactly in one format; a column
  mixing `2024-03-05` and `05.03.2024` isn't suggested even though applying
  Date would convert both.
- ISO timestamps: only a zone written right after a 24-hour time is read
  (`Z`, `+02:00`, `+0200`, `+02`). Zone names (`UTC`, `CET`), a space
  before the offset (`2026-11-02 00:16:20 +02:00`, as git writes it) and an
  offset after a 12-hour time are refused. A timestamp without a zone or
  fractional seconds counts as plain text: `2026-11-02T10:00:00` isn't cut
  to its day in a Date column, nor to the minute in a column without seconds
  (marked instead). Review suggestions offers ISO timestamps only with
  YYYY-MM-DD dates.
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
- Changes from elsewhere are only noticed when the page gets the focus back,
  before a save, or (a base's table) when its tab is picked, not while you look
  at it.
- Edits made in the second before closing the page are lost if you leave
  anyway; the page only warns, it can't save while closing.
- Another tab learns where its file went only when it was moved from the same
  browser (`csvmax:server-moves`, the last 50); moved from another device,
  the tab only knows it is gone and offers to save it as a copy. The same
  goes for views of server CSV files: they follow a move only in the browser
  that made it.
- A file opened in two tabs and moved in one: until the other tab saves or
  gets the focus back, its URL and status still name the old path.
- Server CSV files' views are kept per browser.
- The change check trusts the server's `size` and `uploaded`: a save from
  elsewhere with the same size within the same timestamp isn't noticed, and a
  server whose `GET /` reports a different `uploaded` than its `POST` returned
  would ask on every save.
- A link names only the path: opened on another server (or by someone
  connected elsewhere) it opens that path there, or says it is missing.
- A file made with New file ▾ → Start with a blank file and not saved yet reopens empty on reload only in
  the tab that made it; a link to it elsewhere says it is missing.
- Disconnecting in one browser tab leaves the others connected until they
  reload; connecting doesn't reach other tabs either.
- The connect form opened in the middle of the page (the empty page's
  Connect…) doesn't keep Tab inside it: the keyboard can reach the page
  behind its backdrop. Esc or a click on the backdrop closes it.
- The Open file dialog shows only bases; CSV and CSVY files are opened from
  Server files. A server that doesn't answer `GET /?whoami` (one with only
  SERVER-API.md's five file requests) gets no Server files, so its files
  open only by link (`/app/f/<path>`), from a base, or by uploading them
  again. The owner chose to leave it so (2026-12-16): links and bases are enough.
- A base card shows its file's path only as a tooltip: on a touch screen two
  bases with the same name in different folders look the same.
- The Open file dialog's demo states (New file ▾ and New base… disabled) are
  kept but not seen: the demo shows its picker of bases instead.

## CSVmax's own server (Cloudflare)

- The Deploy to Cloudflare button and a deploy to a real account weren't
  tried when it shipped: only `wrangler dev` (local R2), with every API call
  and the app's Connect, open, save and Manage keys… exercised there.
- Named keys and public links are each one JSON file in the bucket
  (`.csvmax/keys.json`, `.csvmax/public.json`), read and written whole without
  a lock: two changes at the same moment (two keys made at once) can lose one.
- Manage keys… has no "copy a link" for a read-only key: the `?open=` link is
  written by hand (Demo mode and links).
- A move is a copy and a delete (R2 has no rename): the moved file gets a new
  `uploaded` time, and a failure between the two leaves both.
- `GET /` lists the whole bucket (a thousand objects a request), and
  `GET /?bases` reads every base file, on each call.
- docs/self-hosting.md's "Sign in with Cloudflare Access" and "Keys behind
  Access" don't match today's Cloudflare dashboard (found testing a real
  deploy, csvmax.turan.workers.dev, 2026-12-17; full steps and results:
  https://ampcode.com/artifacts/access-sign-in-test-2110b3a6-6475-4e41-9200-5ab4ff46a509;
  the website's own-server guide already has the corrected steps,
  csvmax-website 9322389). Rewrite them:
  - Access policies have no paths, and a Bypass policy opens the whole
    application. For `/p/*`, `/p-md/*` and `/p-assets/*`: add the Worker's
    hostname as a public hostname of the Access application (Destinations →
    Add public hostname), add the three paths in **Manage public paths**,
    Apply, then Save. It takes about a minute to apply.
  - Turning on Access for the Worker makes an application named
    "<worker> - Cloudflare Workers" covering every hostname and its preview
    URLs; Cloudflare creates a Zero Trust team with a generated name if there
    isn't one.
  - The AUD tag is on the application's **Additional settings** tab, not
    Overview; a secret works for it. The dashboard's "Update your Wrangler
    configuration" banner can be ignored (keep_vars keeps the variables).
  - Menus are now **Zero Trust → Access controls → …**.
  - Agents behind Access: describe only the service token (tested: whoami,
    read, save, MCP, sql_query). Drop the untested `/api/*` Bypass option.
    The token needs a policy with action **Service Auth**; new Client Secrets
    look like `cfast_…` (54 characters), and a wrong secret gets the same 302
    as no token.
- Cloudflare Access on a real deploy works: sign-in by email code, public
  paths, ACCESS_ADMINS and ACCESS_READ_ONLY, Log out, the lock and unlock when
  a sign-in ends, a service token plus a key. Still untested: whether a
  shorter session duration ends the sign-in, saving edits that waited during
  a lock, `/api/*` as a public path, and preview URLs (they have their own
  variables).
- When the Access sign-in runs out, the page locks (AccessDialog) on the first
  request that gets Access's redirect, a 401, or no answer while online; only
  the 401 was tried (an expired token), not Access's real redirect. Sign in
  again opens a whole CSVmax tab to go through the login; the locked tab is
  asked every 3 s and saves what was waiting once it works.
- Log out (in place of Disconnect with an Access login) goes to
  `/cdn-cgi/access/logout`, which Access answers on its hostnames; tried only
  as far as the page going there.
- File history (Highland's rules): saves by one key keep a version only once
  it is 15 minutes old, so the edits between two kept versions are only in
  the newer one. Each kept version lists the file's history folder in R2 to
  prune it to 20. History… shows for the open file and any text file in
  Server files, not for a
  deleted file (its versions are kept, but only the API reaches them), nor in
  a base's tables. The preview leaves a CSVY's front matter out and
  shows the first 30 rows.
- Public pages (`/p-md/`, folder pages, `server/pages/` and `pages/`,
  Highland's): each page lists the bucket once (to check its relative links,
  or for a folder page its files). Measured
  as warm wall time in `wrangler dev`: about 12 ms for a short note (local R2
  reads included); Highland measured 0.5 ms of CPU for rendering ordinary
  notes. `server/pages/` is the TypeScript with types stripped and `pages/` is
  copied as is; Highland's changes need copying over by hand.
- MCP `sql_query` (`server/sql/`, Highland's `csvmax` module as is): on Workers
  Free, 10 ms of CPU fits only small files, as on Highland (its BACKLOG has
  the CPU measurements: a typed CSVY file about 1,000 rows, a plain CSV about
  200, formula columns about 50 rows with six formulas). Measured here as warm
  wall time per request in `wrangler dev` (local R2 reads included, so an upper
  bound on CPU), GROUP BY: typed CSVY 300 rows 12 ms, 1,000 rows 19 ms, 5,000
  rows 44 ms; plain CSV 19, 24 and 48 ms. Every file is read and parsed on
  every call. A base's tables can't be named by their table name, only as
  `[path.csv]`. The copy in `server/sql/` is the TypeScript with its types
  stripped; changes to Highland's module need copying over by hand. Its
  csv/types/formula files duplicate `src/`'s.
- MCP (`/api/mcp`, Highland's tools): tried with JSON-RPC requests (initialize,
  tools/list, every tool) against the mock and `wrangler dev`, and by the owner
  in Claude Code and other clients on a real deploy. Stateless and JSON only: no sessions, no server-sent events, no
  notifications from the server. As on Highland, R2 has no transactions:
  folder renames and deletes (MCP, and REST's bulk `POST /`, `PATCH` and
  `DELETE`, which run the same code) go file by file, and a storage failure
  partway stops and reports which files were done; a move's `copied` is
  always empty, as each file is copied and deleted before the next. History follows Highland's rules
  (`server/history.js`) but not its layout: versions sit under the file's key,
  not a history id with tombstones, so a version kept before a move is copied
  along. The tool code is a hand copy of Highland's:
  changes there need porting. A file a tab
  has open is noticed there as any change from elsewhere (on focus, or before
  its next save).
- The Access bypass for `/api/*` with the browser's Access cookie still
  connecting there wasn't tried against Access itself.
- Thumbnails: only a read-write key makes a missing one (a read-only key or
  the demo loads the image). An animated GIF's thumbnail is its first frame.
  An image over the browser's decode limits, or one it can't decode, gets
  none. A thumbnail made for a version that changed meanwhile is refused
  (412), and the card loads the image.
- A key is checked by hashing it on every request (SHA-256, the stored list
  read from R2 for any key that isn't the admin's).
- `POST /api/csvmax/query` and `GET /api/<file>?meta` are Highland's over
  `server/csvmax.js`, with `sql_query`'s CPU limits; tried with curl against
  the mock and `wrangler dev`, not by a real script or agent.

## Server files (the file manager)

- Brought over from Highland's `/ui/`, but not tried against a live Highland
  server: only `wrangler dev` (the Worker, local R2), the mock, and Highland
  itself in `wrangler dev` (local R2) for Add image, uploads, the uploader,
  thumbnails and public links. Highland's REST shapes and CORS (every method,
  any header) look right for the rest on paper.
- Left out from Highland's file manager: its own keys page, sign-in and space
  switcher (CSVmax has Connect and Manage keys…), the Markdown zoom, and the
  history diff against the current file (CSVmax's History dialog previews a
  version instead). Images open in the file view, not Highland's image dialog.
- Add image (Highland's image window): tried in headless Chromium only, not
  Safari or Firefox (it needs module workers and OffscreenCanvas in a worker:
  Safari 16.4+). It loads and warms every codec when it opens (about 0.3 MB
  compressed), also to send the original. One image at a time. It differs from
  Highland's in one way: an image is shown only once its size is read (Highland
  shows it at once, and an Optimize pressed in that moment encodes it at 0 × 0,
  a 1 × 1 image; worth fixing there too). The server's 10 MB limit applies (on
  Highland too, whose own is 100 MB): over it, Upload stays off until it is
  optimized smaller.
- Add image's PNG palette comes from image-q (MIT, plain JavaScript), not
  libimagequant (GPL), and is slower: in Node, a 1920 × 1147 screenshot took
  about 7 s against 3 s with libimagequant, a 2984 × 1774 one 20 s against
  10 s (OxiPNG takes about half of the new time, as before). Quality sets a fixed palette size
  (76 colors at 75), where libimagequant used fewer for simple images, so a
  plain screenshot comes out larger at the same Quality (171 KB against
  103 KB for the one above); photos come out about the same.
- Optimize images (the checkbox) and Add image both make images smaller, with
  different encoders: one image dropped or pasted opens Add image; several
  files, a folder, an SVG, or Upload files go through Optimize images.
- Writes from Server files are REST writes to the server (`source: rest`),
  not Highland's `ui` (its file manager sends `X-Highland-Source: ui`, which
  CSVmax doesn't send and its own server doesn't read): a save there and a
  script with the same key count as one writer for the 15-minute rule.
- On R2 a move is a copy, so a moved image's thumbnail is dropped and made
  again the next time a read-write key shows its folder.
- New file makes only text files; a `.csv`, `.csvy` or base name is refused
  with a pointer to CSVmax's own New file… and New base….
- The desktop window opens at the root each time; it doesn't keep the folder
  it showed.
- Paste uploads files from the clipboard, not text; one image (a screenshot
  as `pasted-<time>.png`) opens Add image instead.
- Only the most recently mounted AskDialog that isn't hidden shows a question
  (Server files has one, Add image another, which also opens over the
  uploader, and the notepads a third, so a question still shows while the
  Server files window is minimized).
- Notepad windows: no change check, so a save overwrites a change made
  elsewhere since the window opened (last write wins, as in the file view),
  and a version restored with History isn't read again by a notepad open on
  that file. The same file open in a notepad and the file view are two
  editors that don't know of each other (the file view reloads after a
  notepad save only when it has no edits).
- A notepad keeps its path: a file renamed, moved or deleted while open in one
  is written again at its old path by its next Save.
- Notepads are UTF-8 only (anything else says it isn't text), and a
  byte-order mark is dropped when saved. Files without an extension get the
  notepad icon too. Windows aren't kept: a reload closes them, and nothing
  remembers a place or size. On the page the first ones open over the left of
  the list (the names); move them aside.
- In a base, saving its own `.base.yaml` or one of its tables from a notepad
  is read back as a change from elsewhere (the base file's merge, a table's
  change check; a table with edits not saved gets the conflict question).
  The layout switched to tabs elsewhere closes notepads without asking, as it
  does row windows.

## Local mode (npx csvmax)

- With `--direct` (csvmax.com itself), Safari refuses the page's requests to
  `http://127.0.0.1` (mixed content), and a tab left open from an earlier run
  can't reconnect to a new one (its token is in the `#local=` link): download
  from the stopped dialog and copy over by hand.
- Each port is its own origin: a folder whose port was taken by another one
  first gets the next free port, and there starts with fresh browser storage
  (theme, views) and an empty `localStorage` table. Two folders
  can hash to the same port. Settings made on csvmax.com don't carry over.
- CSVmax is fetched from csvmax.com as the browser asks for it, nothing kept:
  offline, local mode doesn't load. A tab open across a csvmax.com deploy gets
  "CSVmax was updated. Reload" as any tab does.
- A new run waits 1.6 s for a tab of the same folder to reconnect before it
  opens one; a hidden tab (no heartbeat while hidden) doesn't count, so the new
  run opens another tab and the hidden one reconnects once shown.
- The heartbeat (`GET /api/?ping` every 4 s) runs only while the tab is shown, so a
  hidden tab learns the server stopped when it is shown again.
- `GET /` walks the whole folder every time the app lists it (the Open file
  dialog, Server files, the path picker, the check on focus): a very large folder (a home
  folder) lists slowly.
- Only `.gitignore` files are read, not `.git/info/exclude` or git's global
  excludes file.
- Moving or deleting the last file of a folder leaves the empty folder.
- The app still says "server" in places (Save to server, not found on the
  server, Server files itself); the folder's name shows where it names the
  server (Files on …, Search …, Delete … from …).
- Server files on a folder: tried in Chromium against `npx csvmax`
  (listing, opening a CSV and a Markdown file, rename and delete of a file and
  a folder, move, New folder, upload). Not tried there: Add image…, images
  with Optimize images, New file, notepads. The folder keeps no history,
  public links or thumbnails, so those don't show.
- A `#local=` link opened in a tab that already shows CSVmax at the same URL
  (only the `#` part differs) isn't read until a reload: the browser doesn't
  load the page again. Only `--direct` uses such links.

## The local table

- Its name (the file it was imported from) is kept only to suggest a name for
  downloads and Save to server; nothing shows it. A table stored before this
  version has no "last changed" time: its first prompt shows the size only.
- The Text tab's Paste replaces the local table's text without asking (it is
  an edit there, like typing); only a whole file opened (Open local file…, a
  drop, the empty page's Paste) asks first.
- Connected, the stored table is offered for upload when connecting and on
  each load only: one written meanwhile by another tab that is still
  disconnected shows up with the next load. Two tabs disconnected share it,
  and the last to write wins (as before).
- Save to server of the stored table uses the header row and delimiter set
  now (they are global), and its view: in the file for CSVY, in this browser
  for CSV.
- A file dropped while a question or the upload's name dialog is up is
  ignored; dropped while another dialog is up (Field settings…) it is taken
  as before. While the Open file dialog is up, "Drop to open" is drawn under
  it, but a drop on it still uploads.
- The locked Open file dialog and the questions without a cancel ignore Esc;
  a browser that closes a dialog anyway (Chromium's rule for a repeated Esc
  without a click between) gets it shown again at once. Not seen in headless
  Chromium, where two Esc presses left it up.
- The Open file dialog's Paste (New file ▾) reads the clipboard, which the browser may ask
  about or refuse (it then says so in the dialog).

## Demo mode and links

- The demo's read-only key is in `src/demo.js`, so it is in the repository as
  well as in the page: anyone can read the demo space with it (by design). A
  new key needs a commit (or `VITE_DEMO_KEY` at build time).
- Picking a base in the demo's picker opens it without its own welcome popup
  (the picker was just up, and its card shows the first paragraph); the Demo
  badge shows it.
- `demo-bases.json` is read each time the picker opens (alongside
  `GET /?bases`, not after it); a demo without it gets a 404 for it each time.
  A file that lists no base there is (all paths wrong, or `[]`) shows every
  base, as no file does, rather than an empty picker. On a server without
  `?bases` the picker reads every base file, the ones the file leaves out
  included.
- Connecting your own server from the demo reloads the page: anything open in
  the demo is dropped without asking (it was never saved anyway).
- Outside the demo, a link's read-only key has no memory-only mode: an edit
  tries to save and says "Not saved: the server refused the token (403)".
- In the demo the copy kept in memory wins: a change the demo's owner makes on
  the server to a file edited here isn't noticed until a reload.
- A demo file or base opens without the file list (`server.js` `fetchFile`):
  the first check for changes (focus back, or a save) takes the version `GET /`
  lists then for the one opened, so a change the owner makes before that check
  isn't noticed until a reload either.
- A demo link to a file that isn't there loads the picker's two requests
  twice (the picker comes up on connecting, then again with the note).
- Connecting asks `GET /?whoami` first, then `GET /` when that isn't a
  Highland answer: a refused key or a server that can't be reached takes two
  requests to say so.
- Store public URLs isn't disabled in the demo (it is refused when it would
  make a file public, with "not available in the demo").
- The SQL report popup still says "Saved" in the demo
  (the status bar says "Demo · kept in this tab").
- A link carries its key in the URL: base64 only packages it, and the browser's
  history keeps the URL the link was opened with, `strip` or not.
- A base's `welcome:` is edited in its file only (Edit details has no field for
  it), and the popup draws it with the card popup's reader: anything that
  reader shows (lists, images, code) shows there too, not only short text.
- Disconnecting a link's connection leaves that tab disconnected; the
  connection saved in this browser is back with a reload or a new tab.

## Column widths

- A new column's 160 px start lasts until it is measured again with cells in
  it: columns a wider paste added shrink to their cells at their next
  re-measure.
- Double-clicking a column's edge fits it to its content exactly, below the
  80 px floor if the content is narrower: it counts as sizing it by hand.
- Medium and Tall rows (and rows of different heights): scrolling up can leave
  a strip, under a row high, between the header and the first row until the
  next scroll. Tabulator adds rows above the view in whole rows; it happens
  with or without switching tables.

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
- A row added with a sort or filter on ("+ Add row", or Insert above / below
  while sorted) opens in the row popup. Its first edit there unpins it, as in
  the grid, so with a filter on it can drop out of the table (and out of
  ← / →) while still open; closing the popup then doesn't scroll to it.

## Gallery view

- Server path, Allow multiple: filters, sorting and SQL see the cell's text
  with its line breaks; "contains" matches any of the files, but there is no
  per-file "has" rule as for chips.
- Server path, Store public URLs: the picker's tree can't mark the files a
  cell already holds as URLs (a `/p/<id>/` URL names no path), and a URL from
  another server or a dead link only shows as "Can't show it" or "Missing"
  once it fails to load. ⌘Z after converting a column puts the paths back but
  leaves the links on in Highland (by design; turn them off there).
- CSVmax's uploader (every server, Highland's pick page no longer used) takes
  files, not folders (a folder dropped is listed as refused) and uploads them
  one at a time. Optimize images uses the browser's own encoder (a canvas), not
  Highland's codecs: no PNG palette quantization, and quality 85% for every
  photo; **Add image…** there has the codecs, for one image. A PNG keeps only
  its pixels and the chunks not listed as metadata (eXIf, tEXt, iTXt, zTXt,
  tIME); other formats keep nothing but pixels. Thumbnails are made where
  whoami's `thumbnails` module is on (CSVmax's own server and Highland). Where
  the canvas can't write WebP (Safari), thumbnails and Optimize images' WebP go
  through Add image's WebP encoder (`images.js` `encode`), on the page's thread
  (a 2560 px photo blocks it while encoding); tried in Chromium with the
  canvas's WebP turned off, not in Safari itself. It checks names against the list it read when it
  opened: a file someone else adds meanwhile under the same name is replaced.
  An image dropped or pasted on it isn't routed to Add image (only its
  button opens it), and Add image there names its own file (asking before
  replacing one) rather than numbering it as the list does.
- Customize cards keeps the order of the fields that are shown; hidden ones go
  back to table order, and a column added later isn't on cards until checked.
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
- Server path images (popup and card covers) are kept per file open (per base
  while a base is open: its tables share them), and so is a failure: an image
  uploaded after it was found missing shows once the file or base is opened
  again.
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
- Customize popup lists Long text columns as main content too, as Customize
  cards does.
- Main content: Comark's components syntax (`::name`, `:name[…]{…}`) and
  attributes (`{.class}`) are off, so they show as written.
- Thumbnails (S and M cards): which images have one is read from the
  server's list once per open file or base, so a thumbnail made while it is
  open shows only once it is opened again. One listed but gone by the time
  it is asked for (a 404), or that can't be read, loads the image instead;
  a key whose thumbnail failed isn't asked for again until then. S and M
  cards take thumbnails whatever the Gallery's text size, so at 200% they
  can look soft too. Public links' `?thumb` wasn't tried against Highland:
  CSVmax's own server has no thumbnails, and it and the mock answer a public
  link's `?thumb` with the image itself.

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
- With nothing selected and nothing focused (a table just opened, or after a
  click outside it), an arrow key selects the first cell of the table whose
  rows are under the middle of its own rows area (`reselect`): a menu or
  popover over that spot leaves the key to the page.

## Grouping

- Tabulator's GroupRows is used with three patches in CsvTable (`build`):
  groups sorted after `generateGroups`, `updateGroupRows` rebuilt with one
  array (Tabulator's concatenation was quadratic in the number of groups),
  and `columnCalcs.hasBottomCalcs` asked only about columns with a summary. A
  Tabulator upgrade needs them looked at again.
- Collapsed groups are kept by their values' path: renaming a value (a chip
  option, a cell edit) opens the group it moved to, and the old path is kept
  in the view (`toggledGroups`) until Collapse all or Expand all, or the
  grouping changes, clears them.
- Row numbers count the rows shown, group by group; a collapsed group's rows
  have no number until it is expanded.
- An edit to a grouped column moves its row to its new group at once (as an
  edit to a sorted column re-sorts), unlike filters, which edits don't re-run.
- A group's + adds the row after the group's last row in the file; with a
  sort on, it then shows where the sort puts it within the group (last until
  its first edit, as + Add row's).
- Grouping by a link or a Server path column groups by the cell's whole value
  (all its links or paths); Lookup and Rollup columns by their text.
- Summaries only show under the deepest groups: an outer
  group's totals aren't shown (Tabulator's GroupRows puts calcs at the last
  level only).
- Dropping rows on a group whose level is a formula is refused as a whole,
  even when another level could be written.
- The Gallery doesn't group (cards in the groups' order, no headers) and
  can't drag cards while grouped; Copy as SVG and Copy as Markdown take the
  rows in the groups' order without headers.

## Filters

- A "has" / "doesn't have" rule stays as it is when its column stops being a
  multi-select Chips column (Field settings): it still splits the cell's text
  at commas, and shows in the condition list only while picked.

## Bases

- Owner's report, not reproduced: after making a Link column in Книги, Авторы's
  Text tab didn't have the paired column Книги until a page reload. Not data
  loss: against a local Highland the server file had the column within 2 s in
  every path tried (Field settings → Link and "+" → Link…; Авторы never shown,
  shown then hidden, in its Text tab; undo and redo), and its
  Text tab had it each time. Opening a base never adds a column (it only brings
  link values together), so the column seen after the reload was in the saved
  file. How Авторы was made CSVY (it was CSV just before) isn't known.

- The base file merges a change made elsewhere by its top-level parts (name,
  icon, icon color, background, tables, reports, unknown keys): two changes to
  the same part (two tables lists, two reports lists) aren't combined, this
  page's wins. A base file deleted elsewhere comes back with the next change
  made here. An open SQL report whose place in the list is gone after a merge
  closes.
- A table with unsaved edits that changed on the server while hidden only asks
  (the conflict dialog) once it is shown; its tab has the red square meanwhile.
- Every table of a base is downloaded when the base opens, all at once; a base
  of many large files is that many downloads before the first one shows.
- A base SQL report reads a table's formula columns only once that table has
  been shown (its grid, which works them out, is built then); before, the
  table has its file's own columns only.
- Renaming a table in Edit details rewrites `[Old name]` and a bare name right
  after FROM or JOIN in the base's reports, not a bare `Old.column` elsewhere.
- A table's file moved or renamed from here (Rename / Move…) is followed by the
  base; moved from another device, the table shows it is missing until Edit
  details points it at the new path. Delete… on a table leaves it in the base,
  missing.
- In base mode a file dropped on the page is ignored.
- The Open file dialog and the demo's picker get their bases' details from
  one `GET /?bases` (Highland's `csvmax` module); a server without it gets each
  base file read (once per page load while its size and time stay the same).
  A base that `?bases` leaves out while `GET /` lists it is read on its own,
  and `?bases` is asked again at each open until it has it.
- The base's background replaces `--bg` and `--hover` only; lines, the table
  and dialogs keep the app's colors.
- New table… writes its file as soon as Create table is pressed: canceling Edit
  details afterwards leaves the file on the server, outside the base.

- Reordering by dragging (tabs, desktop icons): no keyboard way to reorder
  (Edit details' arrows are that way). Only the tabs shown can be dragged:
  a table in "N more" can't, and a tab can't be dropped into that menu. The
  header's app buttons aren't draggable (the desktop's app icons or Edit
  details reorder them). A drag doesn't scroll the desktop. Desktop icons and
  draggable tabs have `touch-action: none`, so a touch on them never scrolls
  the page; a desktop whose icons overflow can't be scrolled by a finger
  starting on an icon. Two pages that reorder the tables (or reorder and
  change the list in Edit details) at the same time aren't combined: the
  tables list is one part of the base file, and this page's wins.
  Turned off from whoami's `access` only (read-only); a server that refuses
  writes another way shows the save error after the drop.

## Full screen

- The frame's rim copies macOS windows measured from screenshots: a 1 CSS px
  line all around (dark ~20% toward white, light ~12%) and a brighter band
  half a pixel deep under the top pixel (dark ~28%, light ~25%). The top
  pixel itself is unlit (`--rim-top: 0`, the owner's pick). The
  light side value comes from a crop that may have cut the window's
  outermost pixel; the dark one is measured whole.
- The frame goes back on top after a `<dialog>` opens (its `open`); something
  else put in the top layer later (a popover, which the app doesn't use yet)
  would show over its corners.
- Browser full screen from the browser's own menu or F11 isn't the
  Fullscreen API: the button stays off and there is no frame.
- The frame and the button's "on" also need the window to be as big as it
  has been since the page went full screen (checked on each resize): macOS's
  green button can leave the page full screen to the browser while the window
  shrinks back. Not compared with `screen`: on a Mac with a notch the
  full-screen window is shorter than the screen. A full-screen window that
  shrinks for another reason (a smaller display) loses the frame until the
  page goes full screen again. Only simulated in headless Chromium (faked
  window and screen sizes).

## Show decimals

- Summaries (Sum, Average…) of a column with Show decimals are worked out and
  shown with the full values, in the column's Decimals, not rounded.
- A rollup's Show decimals is offered 0 to 6 whatever the rolled-up column's
  Decimals; one not fewer than those shows its numbers in full.
- A cell's tooltip (when it is cut off) shows its full value.
- The installed app's `theme-color` comes from the page; the manifest's own
  `theme_color` and `background_color` (the splash screen) stay #161616.

## Desktop mode (bases)

- Windows are kept per page only: the desktop starts empty each time the base
  opens (by design), and nothing remembers a window's place or size.
- Show as Tabs ("Close all windows") and a change to tabs made elsewhere close
  row windows without asking: a Server path main content being edited in one
  is dropped, as opening another file drops it. Closing a row window with its
  × asks, as the popup does.
- There is no keyboard way to move or resize a window (only the pointer); Esc
  closes, a click raises. Minimize and Maximize are buttons only (no keys).
- Minimized bars have no × and no menu; the dock lays over the bottom right
  of windows that aren't maximized, and has no limit: many minimized windows
  take rows upward. A 4th window and later at a small desktop opens at the
  first places again, over the earlier ones.
- On a small screen (tabs), a minimized row or SQL report window shows as its
  popup or modal again, as any window does there; it is minimized again when
  the desktop comes back.
- A table's own SQL reports share one window per table: picking another
  report shows it there (the one shown is run again).
- A row window keeps its row when ← / → step to another, so two windows can
  end up on the same row; the one-window-per-row check is at opening only.
- On a small screen, row windows show as the stacked popups again and the
  SQL report as a modal dialog; the window sizes are kept for when the
  desktop comes back. The breakpoint (under 800 × 480 px, or a touch screen
  under 1024 px wide) is a guess, not measured on devices.
- The demo's base picker and the Open file dialog don't show whether a base
  opens as a desktop.
- File windows (a `.csv` or `.csvy` file that isn't one of the base's tables,
  opened from the Server files window): only Server files opens them. A CSVY file's link column in one says "open the base
  to edit it" though a base is open (its own page's wording: the file isn't
  in this base). On a small screen (tabs) they are hidden, edits kept, with
  their row windows, and come back with the desktop; switched to tabs
  elsewhere, each saves and closes, and one whose save fails and is kept
  stays hidden until the desktop comes back. A file joining the base from
  elsewhere (the base file merged in) is read by the table's App while its
  window may still be saving: the table picks the save up with its change
  check when its window opens.

## Encrypted bases

- No Change passphrase: to change it, Decrypt… and Encrypt this base… again
  (then delete the old files). A lost passphrase can't be recovered.
- On Highland, REST writes and MCP `write_file` / `edit_file` can still
  overwrite a `.base.enc` (Highland's to track); the README says to back them up.
- Merging is per table: two tabs that changed different rows of the same table
  get the question (theirs, mine or both), not a row-level merge. A table that
  takes the other side's text loads it as a newer version does, so its undo
  history starts over.
- Every save re-encrypts and uploads the whole file (all tables): a base near
  the size limit (25 MB on Highland, 10 MB elsewhere) is slow to save, and one
  over it says so and keeps the edits in the tab only.
- Leaving the page starts a save and the browser asks; if the user leaves
  anyway before it finishes, the edits are lost (as for any file).
- The global settings an opened table's CSVY sets (text size, row height,
  header row, delimiter, popup size) are written to this browser's storage as
  for any CSVY file: settings, not content, but they show how the last table
  opened was set up.
- Download of a table, and Decrypt…, write readable files on purpose. Server
  path files the tables point to (and their paths, in requests) and files a
  SQL report names in brackets aren't encrypted (the base says so).
- Links between an encrypted base's tables use the same link hub as a plain
  base's; they were not exercised in the release check (only tables, reports,
  merging, Encrypt and Decrypt were).
- The table in an encrypted base's URL is its id (`?table=K1BD4Gi7`), so a
  link to a table by name (`?open=` with `table`) doesn't pick it.
- Encrypt this base… leaves out tables that aren't open as tables (missing, a
  plain `.csv`), and their links with them; the passphrase dialog names them.

## Apps in bases

- **Editing from apps** (protocol 4: `update`, `addRow`, `deleteRow`, only with
  `edits: true` and a key whoami doesn't call read-only):
  - A row is named by its place and a hash of its file cells when read
    (CsvTable `rowKey`): an edit to a row changed in any cell since is refused,
    even one the app doesn't care about (read again and retry). Two rows with
    the same cells that both moved can't be told apart: refused too.
  - Row keys come from the grid: an app that may edit waits for the table's
    grid on every `rows()` (laid out offstage, as for a view read).
  - No batch call: each `update` / `addRow` / `deleteRow` is its own step and
    save; an app that changes ten rows makes ten ⌘Z steps.
  - ⌘Z / ⌘Y pressed in an app's frame undo in the table the app last changed
    (or the table it shows); a header app that hasn't edited yet does nothing,
    and there is no undo across tables in the order things were done (as for
    links). A key the app's own text boxes or handlers take stays the app's.
  - A server without `?whoami` (not Highland or CSVmax's own) isn't known to be
    read-only: its apps may edit, and the save then fails as any edit's does.
  - The demo's refusal (`server.demo`) wasn't tried in the browser; a
    read-only key was.
  - A view app's Undo and Redo buttons show with a read-only key too (there
    is nothing to undo then).
  - Link cells written by an app go through the paste's path (a name no row
    has adds that row, kept on the step); not tried in the browser.
  - A row an app adds lands at the end of the file and isn't pinned as + Add
    row's is: with a sort on it sorts in; filters aren't re-run (as for edits).
  - `csvmax.context.row` of a Button-opened app isn't refreshed by edits: the
    app reads it again on `change` (the guide's pattern) before editing again.
  - Drags inside an app's frame were driven over CDP in headless Chromium
    (agent-browser's mouse doesn't reach the out-of-process frame), not by
    hand, nor in Safari or Firefox.
- `rows()` sends a whole table (its view or every row) on every call, and an
  app that redraws on `change` reads it again: fine for thousands of rows, not
  measured at 100,000. There is no paging or diff. `change` events go to every
  app for every table, read by it or not.
- A table an app read as its view stays laid out (its grid built, offstage)
  for the rest of the page's life, as a linked table does.
- A base-level app's window, and the base-level app shown in tabs, aren't
  remembered: the URL names only a table and its view, so a reload with one
  shown opens the table (or the desktop without the window). A view app is
  remembered as the table's view (URL `view=<name>`, the CSVY's `tab:`).
- A view app has no view state of its own in CSVmax (the bridge has no storage
  call, and the sandbox has no `localStorage`): what it shows (a board's
  grouping, a chart's range) starts over with each page load. Its frame per
  table is kept while the base is open.
- A view's name is its key in the URL and the CSVY's `tab:`: renaming the app
  (or opening the table from another base) leaves a saved `tab:` that names no
  view, and the table opens on Table. `viewOf` follows a table renamed in Edit
  details, not one renamed by editing the base file elsewhere.
- The header's app buttons are tried at 1, 3 and 5 apps; they don't shrink with
  the table tabs, so a narrow window with many tables puts more of them in
  "N more". The session order (an app picked from the dropdown goes first) is
  forgotten whenever the base's base-level apps change.
- Edit details' Apps tab writes the apps' files on Save before the base file:
  a failure partway (a name taken, offline) leaves the files written so far
  on the server, outside the base until the next Save.
- An app file changed elsewhere (an agent rewrote it) loads again when the page
  gets the focus back, which reloads its frame (its state starts over). In an
  encrypted base, the apps are one list when two tabs' changes are merged:
  both sides' edits to different apps aren't combined, the later side's list
  wins (tables are merged one by one).
- Esc and other keys pressed in an app stay in its frame: Esc there doesn't
  close its window. A minimized or hidden app's frame keeps running (its
  timers); it only gets no `change` events until it shows.
- The CDN allowlist (jsDelivr, unpkg, cdnjs, Google Fonts) lets an app put
  data in the URL of a script, style or font it asks for: seen by those CDNs
  (and npm / GitHub behind jsDelivr), not by a server of the app's own. The
  helper takes out resource hints (`<link rel="preconnect">`, dns-prefetch…,
  which no CSP covers) set through every DOM API tried (rel, setAttribute,
  relList, attribute nodes, innerHTML, outerHTML, insertAdjacentHTML,
  DOMParser, createContextualFragment, document.write) and from the app's own
  markup; a way to add one that it doesn't wrap is only caught by its
  MutationObserver, after the browser may have connected.
- `alert`, `confirm`, `prompt`, `localStorage` and downloads don't work in an
  app (the sandbox); the guide says so.
- A rename in Edit details' Apps tab moves the app's file within its folder;
  New app… always writes next to the base file (another folder only by
  editing the base file).

## Button columns and on-demand apps

- An app a Button opened gets its row (`csvmax.context.row`) as it was when the
  button was pressed: an edit to the row afterwards doesn't update it (the app
  can read `rows({ view: false })` again on `change`).
- "The same row's button raises its popup" goes by the grid's row object: after
  the table is rebuilt (Header row toggled, the file changed elsewhere and
  loaded again) the same row's button opens a second popup.
- Popups and windows apps were opened in by buttons aren't remembered: a reload
  closes them, as it does every desktop window.
- In tabs, those popups have no Minimize or Maximize (only × and Esc) and no
  dock; they stay over the page when another table is picked.
- A Button can open a header or view app too: it is another frame, with the
  Button's context, beside the one in the header or the view switcher.
- The default parameter is the table's name and the row's first cell
  (`Orders: 1042`); two rows with the same first cell give the same parameter.
- Copy as SVG draws a button as its label in plain text; Current view downloads
  and SQL give its target (URL or parameter), not its label.
- A Button's Open app in a table opened outside its base is grayed out (its
  tooltip says to open the base); its CSVY keeps the app's name.

## Links between a base's tables

- ⌘Z follows the table where a step was made: a link edit, a × or a row deleted
  in a stacked popup of another table is undone in that table (its tab, or its
  popup on top), not from whichever table is shown. There is no undo across a
  base's tables in the order things were done.
- The two files of a link save one after the other, each as it always does: if
  one can't be saved (offline, a conflict), the other side is already saved.
  The next time the base opens, the two sides are brought together again
  (a link either side has goes on both), so a link taken out on one side only
  comes back.
- Duplicate first-column values are one row for links: a link goes to the
  first such row. Undoing an added row takes out the links to it, including a
  value that named it before it was added (once an orphan).
- A link to a row whose first column is empty can't be made; renaming a
  first-column value to one another row has keeps both rows' links where they
  are.
- A table in a link builds its grid while hidden, so a base whose tables are
  all linked builds every grid when it opens. A table shown in its Text view
  has no grid: link changes reach it when it shows a table again.
- A rollup's Function list offers Sum and Average for any column: over a Date
  or Time column they show plain numbers (a date's milliseconds), as the
  summary row has no Sum for them to follow.
- Lookups and rollups show `#BASE!` (with error marks) when their table is
  opened outside its base. A Lookup's commas join every linked row's cell,
  repeats included.
- The base file is written in `Table: Column` pairs; one written as
  `[Table.Column, Table.Column]` is read, and rewritten as pairs the next time
  CSVmax saves the base.
- Field settings is fetched with the first table's grid, not with the page
  (it left the first download for links' panels): on a slow connection the
  first double-click on a header may wait for it.

## After a deploy

- "CSVmax was updated. Reload" (`update.js`) shows for any lazy part that
  fails to load, so also when the network is down: it then says CSVmax was
  updated when it wasn't (Reload is still the way out).
- While a modal dialog is open, the notice shows over it but can't be
  clicked until the dialog closes (a modal dialog makes the rest of the page
  inert).
- A tab on an old build only learns of the update when it next loads a lazy
  part; until then it runs the old build without saying so.

## Other

- An edit doesn't re-run filters: a row that stops matching the quick filter
  or a column filter stays shown (and counted) until the filters change. The
  same holds for an edit in a row opened in the card popup: ← / → still step
  through it.

- Checked rows are cleared whenever the table is rebuilt.
- Hiding or showing a column clears a selection whose first or last cell is in
  a hidden column; a selection made with the pointer is already cleared by the
  press on Hide columns (a keyboard one stays on its cells).
- Toggling Header row renames columns and their settings follow, but saved SQL
  report queries are left as written (a decision): a query naming a column by
  its old name fails with "No column named …" until edited.
- Copy as SVG draws multi-select chips on one line, even in Medium / Tall
  rows where the grid wraps them.
- Sort CSV by this column clears the table's sort, and ⌘Z puts the file's
  row order back but not that sort. Auto-number columns have no Clean up
  menu, so the file can't be sorted by one from there.
- "Trim and collapse inner spaces" also collapses spaces inside Markdown code
  blocks (indentation is kept).
- Opening a CSVY file also sets header row, delimiter, both text sizes (Table
  and Gallery), the card popup's size and zoom, and row height, which are global settings and carry over to the next plain CSV file.
- The iOS 27 Home Screen app's top-edge blur is kept off by an undocumented
  WebKit behavior (`.ios-edge` in src/style.css, kept above every dialog and
  popover in the top layer by src/theme.js). Read from WebKit's source, not
  tried on iOS here (the owner confirmed it on an iPad). On iPad WebKit settles
  the top edge at the first tap and keeps it while the strip lives, so the status
  bar keeps the color it had then; theme.js reloads the page (iPad only, once
  nothing is unsaved and no dialog is open) when the background changes from it.
  That reload closes desktop windows and drops undo history. An iOS update can bring the blur back; if a step in CSVmax
  brings it back without a reload, the strip was removed or hidden, or something
  above it was at the top edge at the first tap (style.css's comment). Never
  replace the strip: a copy is another element, and WebKit drops the old one.

## About popup (the header's shapes)

- Tried in headless Chromium only (light, dark, 375 px wide, connected, disconnected, the demo, a base in tabs and as
  a desktop, a base-level app, Server files), not on a real phone, Safari or Firefox.
- The version is package.json's, read at build time: a deploy without a version bump shows the same number.
- Keys pressed while it is open stay in it (`@keydown.stop`), so the page's shortcuts are off until it closes.

## Licenses

- Shiki's grammars (the app and the public pages) still include MPL-2.0 ones
  (bird2, hcl, terraform), 12 whose license tm-grammars couldn't identify
  (their text is in licenses/tm-grammars-NOTICE.txt), and 21 it lists no
  license for (THIRD-PARTY-NOTICES.md names them). The GPL and LGPL ones are
  left out of the builds only (`scripts/drop-gpl-grammars.js`): the dev server
  still colors them.
- THIRD-PARTY-NOTICES.md was generated from the packages the app, pages and
  Worker builds actually include (73 at the versions in package-lock.json); it
  isn't regenerated when dependencies change. It doesn't list the Rust crates
  compiled into jSquash's WebAssembly beyond the notices those packages ship.
- image-q's bundle carries its PNGQuant color distance (unused here: its
  formula is from pngquant, and its source notes "ask author for usage
  rights"); image-q has one module, so it can't be tree-shaken out.
- The notices live in the repo only: the built app and pages don't serve them,
  and the minified bundles keep only some packages' license comments.
