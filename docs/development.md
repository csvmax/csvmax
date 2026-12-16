# Development


```sh
npm install
npm run dev      # http://localhost:5173/app/
npm run build    # -> dist/app/, and the public pages' scripts (pages/) -> dist/p-assets/
npm run preview  # serve the build
node bin/csvmax.mjs <folder> --app http://localhost:5173/app/   # local mode against the dev server
node scripts/mock-server.mjs       # a file server on :8787 (SERVER-API.md)
npm run cf:dev                     # the Cloudflare Worker, app and server, on :8788 (needs .dev.vars)
```

## Libraries and bundle size

Vue 3, Vite, [Tabulator](https://tabulator.info) for the table,
[CodeMirror](https://codemirror.net) for the text editor and
[Papa Parse](https://www.papaparse.com) for reading and writing CSV. The page
is about 270 KB gzipped, Tabulator its largest part; the editor is another
100 KB, fetched when the Text tab is first opened, [AlaSQL](https://alasql.org)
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
diagram. Base mode is about 35 KB, fetched when a base is first opened (the
4 KB that reads base files also when the Open file dialog lists bases); the
full set of [Lucide](https://lucide.dev) icons with their search tags (about
175 KB) only when Edit details' icon search is used or a base names an icon
that isn't one of the 44 suggested ones.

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


## Project layout

```
index.html                  pre-paint theme script (and the one-time csvhaus:* → csvmax:* key move), icons, manifest
vite.config.js              the app's build: base /app/, into dist/app; Add image's codecs as a module worker
firebase.json, .firebaserc  Firebase Hosting: dist served, redirects, the /app/ fallback, headers; target app → site csv-max
.github/workflows/deploy.yml  build and deploy to Firebase Hosting on every push to main
.agents/setup               an Amp orb's setup: npm ci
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
  csvmax.js                 Highland's csvmax module over a store (loaded when first asked): table and base metadata, SQL (sql/), for the MCP's table_metadata, base_metadata, sql_query and the API's ?meta, POST /csvmax/query
  history.js                Highland's file history rules: when a write keeps the version it replaces, which versions go (r2.js applies them)
  pages/                    Highland's public page renderer (Comark): Markdown at /p-md/<id>/…, public folder pages
  sql/                      Highland's `csvmax` module for sql_query: AlaSQL over CSV/CSVY files (noeval.js runs its generated code in Workers)
  access.js                 Cloudflare Access's login as a key: its JWT checked against the team's keys, emails to admin or read-only
  r2.js, folder.js, memory.js  its stores: an R2 bucket (Cloudflare, with file history), a folder (npx csvmax, .gitignore and hidden files kept out), memory (the mock)
  worker.js                 the Cloudflare Worker: the app from dist (its headers, the server's <meta>), /api/ on R2, /p/ public links and folder pages, /p-md/ Markdown pages
  node.js                   Node's http requests as Requests and Responses, for npx csvmax and the mock
wrangler.jsonc              the Worker's config: assets, the R2 bucket; .dev.vars.example its secret (ADMIN_TOKEN)
scripts/mock-server.mjs     a local file server for trying Connect to your server (not part of the build)
scripts/drop-gpl-grammars.js  the builds' Vite plugin that leaves Shiki's GPL and LGPL grammars out
src/
  main.js                   entry
  update.js                 "CSVmax was updated. Reload" when a lazy part of an older build fails to load
  image-worker.js           Add image's Web Worker: Squoosh's codecs (@jsquash MozJPEG, WebP, OxiPNG, resize) and image-q, each fetched when first needed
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
  base-icons.js             base icons (44 suggested Lucide SVGs, the full set lazily), color palettes, dark colors, favicon
  linkhub.js                link fields between a base's tables: each pair's two sides kept the same as cells change, orphans, one ⌘Z for both (lazy)
  csv.js                    parse and serialize (Papa Parse), delimiter names
  filter.js                 column filter conditions and how they combine
  chips.js                  chip options' colors and palette, common words' colors, the colors older columns showed, multi-select lists
  types.js                  field types and their groups, a column's type entry: read, write, check, convert and suggest cell text in a column's format
  pickers.js                editors for typed values: a text box in the column's format with a date calendar and time list under it
  summary.js                the summary row under the table: each column's function (Count, Sum, Average, Min, Max…) over the rows shown
  cleanup.js                what a column's Clean up actions make of a cell's text: trim, case, find and replace, split; rows that repeat an earlier one
  drag.js                   pointer drags the same with mouse, pen or finger (after a few pixels or a long press, Esc cancels, edge scrolling); lists reordered by dragging
  icons.js                  inline SVG icons, the field type icons among them (Lucide, ISC)
  links.js                  URL and email cells: what links where, email check
  svg.js                    draw the grid as SVG for Copy as SVG
  mdtable.js                a GitHub-style Markdown table, for Copy as Markdown and SQL results
  prompts.js                Copy prompt for AI: the formula, SQL and app prompts, with columns and samples
  csvy.js                   CSVY: split off YAML front matter, view ⇄ front matter, js-yaml read/write (lazy)
  files.js                  Server files (FileManager): the listing, folders and quick search, its questions and status line, uploads of files and folders (lazy)
  images.js                 images made smaller in the browser with a canvas: S and M cards' thumbnails, photos optimized before Upload… (metadata dropped)
  server.js                 Connect to your server: connection (a link's or local mode's for one tab), demo mode (writes kept in memory), list/read/write/upload/rename/delete requests and their errors, server CSV files' views, moves for other tabs, encrypted bases' tables in the tab's memory (the vault); Server path cells: the file tree, the path picker's request, images as object URLs
  editor.js                 CodeMirror setup for the Text tab: search panel, theme, line endings
  sql.js                    SQL reports: AlaSQL over the parsed rows, MIN/MAX for dates, column checks, examples, SQL editor (lazy)
  sqlfiles.js               SQL reports: other server CSV/CSVY files named in a query, downloaded, typed and rewritten to tables (lazy)
  markdown.js               Markdown cells: marked's tokens built into safe DOM nodes, plain text for SVG (lazy)
  htmltags.js               the HTML Markdown may hold (<code>, <img>, <sup>, <sub>, <details>), read for markdown.js and comark.js
  reader.js                 the rich Markdown reader (ComarkReader) fetched the first time a document shows: loadReader for Vue, mountReader for the grid
  comark.js                 the reader's Markdown parsed with Comark (GFM, alerts, footnotes, math, Mermaid, code), made inert; Shiki, KaTeX and Pele only when needed (lazy)
  comark-math.js            KaTeX for the reader's math, fetched with the first document that has some (lazy)
  formula.js                formula columns: Jexl + Formula.js, column references, results and their types (lazy)
  theme.js                  light/dark toggle, persisted
  fullscreen.js             Full screen: the Fullscreen API's state, and the rounded frame while on
  shift.js                  whether Shift is held, for controls that relabel with it
  style.css                 CSS-variable palette for both themes
  table.css                 Tabulator restyled with that palette
  assets/logo.svg           the CSVmax wordmark, shown in About CSVmax
  components/
    CsvTable.vue            the Tabulator table: editors, chips, Markdown, typed and formula columns, invalid cells, menus, copy/cut/paste, Enter and Tab moves, rename, move, freeze, filter, zoom, visibility, row checkboxes and drag; the gallery's way in
    AddColumnPopover.vue    the "+" after the last header: a new column's name and type (Link, Lookup and Rollup in a base)
    FindReplaceDialog.vue   a column's Clean up → Find and replace…: match case, regular expression, a preview of the changes
    SplitColumnDialog.vue   a column's Clean up → Split column…: separator, the new columns' names, a preview
    DedupeDialog.vue        a row's menu → Remove duplicate rows…: how many rows repeat an earlier one, confirm
    cleanup-dialog.css      the look those three dialogs share
    GroupMenu.vue           the Group dropdown: group rows by up to three columns, each sorted, reordered by dragging; collapse or expand all
    MoreMenu.vue            "⋯ More" on the toolbar: settings rows, and the toolbar items that don't fit
    ComboBox.vue            a text box with a list to pick from, in place of a <datalist>
    GalleryView.vue         the Gallery tab: cards (or image-only cards in justified rows), card drag, + New card, ⌘Z
    CardPopup.vue           an opened card or table row: every field, edited with the table's editors; ← / →; the Markdown reader; a server .md file as main content, edited and saved with a change check; the main image, full size; Customize popup (title, main content, main image, size, zoom)
    CustomizeCards.vue      Customize cards (Gallery toolbar): title, fields and their order, main content, main image, cover on cards, image-only cards
    MainImage.vue           a card's main image: in the popup's sidebar or as a card's cover or an image-only card; URL or server image, placeholder
    PathPicker.vue          the Server path picker (lazy): the server's tree filtered to a kind, search, Path box (one per line with Allow multiple), Upload…, public links, Connect when not connected
    StoppedDialog.vue       local mode's npx csvmax stopped: blocks the page; unsaved files to download, the command to run again, Disconnect
    CopyCommand.vue         a terminal command with Copy: npx csvmax in the connect form, the folder's cd and npx csvmax in StoppedDialog
    UploadDialog.vue        Upload… in the Server path picker: folder tree, New folder, drop or choose files, numbered names, Optimize images, Add image…, upload (lazy)
    ImageDialog.vue         Add image (Highland's image window): one image optimized, resized, named and uploaded, Make public; from Server files and the uploader (lazy)
    UploadedView.vue        Add image's Uploaded view: public, thumbnail and path links of images just uploaded public
    PathPreview.vue         a Server path field in the card popup (lazy): its .md file read, its image, a list with thumbnails for several, or Missing
    ComarkReader.vue        the rich Markdown reader (comark.js): card popups' main content and Markdown fields, the grid's hover preview (lazy)
    MermaidDiagram.vue      a ```mermaid block in the reader, drawn by Pele, each diagram type its own chunk (lazy)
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
    FileManager.vue         Server files (Highland's file manager) on a remote server, the page at /app/server-files or a base's desktop window: folders, search, uploads; tables and bases open in CSVmax (lazy)
    FileView.vue            a file Server files opens itself: text in a plain editor (Markdown with a preview), an image or PDF shown, else a download
    FileThumb.vue           an image's thumbnail in Server files' list, fetched once its row scrolls near
    PublicLink.vue          Server files' Public link for a file or folder: on or off, copy, an image's thumbnail link, a Markdown file's page
    AskDialog.vue           Server files' questions (files.js ask): title, message, a list, a text box, buttons
    AppButtons.vue          the header's base-level apps: a named button, icon buttons, or two and a dropdown; one dropdown on a small screen
    PickMenu.vue            the dropdown the header's apps and the view switcher share: pick one, the one shown checked
    AppDialog.vue           Edit details' New app… and Edit HTML…: an app's name and HTML, with Copy prompt for AI
    WindowEdges.vue         a desktop window's edges and corners, dragged to resize it
    BaseDetails.vue         Edit details… (lazy): Details (name, icon search, icon color, background), Tables, Apps (name, icon, order, place, HTML)
    BaseList.vue            the Open file dialog's base cards (lazy)
    BaseIcon.vue            a base's icon on its tile
    ViewSwitch.vue          base mode's Table | Gallery | <apps that are views> | Text; one dropdown with two or more apps
    FullscreenButton.vue    the header's Full screen button, beside the theme toggle
    AboutMarks.vue          the header's red square, blue circle and yellow triangle: a button that opens About CSVmax (version, links)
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

