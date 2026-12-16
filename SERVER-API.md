# CSVmax file server API

What a server needs to answer for CSVmax's **Connect to your server** (and what
`npx csvmax` serves under `/api/`).

Any server with this API works; the URL is yours, CSVmax never has one built in.

- `GET <url>/` lists the files: `{"count": N, "files": [{"key", "size", "uploaded"}]}`.
- `GET <url>/<key>` returns a file's contents as they are (404 when missing).
- `POST <url>/<key>` creates or overwrites a file with the request body and
  returns `{"key", "size", "uploaded"}`. Keys are paths: `a/b/c.csv` needs no
  folders set up. Last write wins; there is no locking. CSVmax notices
  changes from elsewhere by comparing `size` and `uploaded` from `GET /` with
  the ones it last read or got back from its own `POST`, so both must give the
  same values for an unchanged file.
- `PATCH <url>/<key>` with a JSON body `{"to": "<new key>"}` (a plain path,
  not percent-encoded) renames or moves a file. When the new key is taken it
  answers 409 with `{"error", "conflicts": [...]}` and changes nothing, unless
  the body has `"overwrite": true`. A missing file is a 404.
- `DELETE <url>/<key>` deletes a file (404 when missing).
- Only on this repository's server and Highland, for **Server files** (the file
  manager): folders and bulk changes, in Highland's shapes. A key ending in `/`
  is a folder: `PATCH <url>/<folder>/` with `{"to": "<new folder>/"}` moves
  every file under it (400 into itself, 404 when no file is under it, 409 with
  `conflicts` as for a file) and `DELETE <url>/<folder>/` deletes them all.
  `POST <url>/` with `{"operations": [...]}` (1 to 1,000) runs
  `{"op": "delete", "path"}` and `{"op": "rename", "from", "to",
  "overwrite"?}` (files or folders) in order. Every operation is checked
  first and none runs unless all pass: otherwise it answers the failures'
  status (400 when they differ) with `{"error", "failures": [{"index", "op",
  "path" | "from", "to", "status", "error", "conflicts"?}]}`. Then each result is
  `{"op", "path", "status": 200, "deleted": [...]}` or `{"op", "from", "to",
  "status": 200, "moved": [{"from", "to"}]}` in `{"results": [...]}`; storage
  failing partway is a 500 whose failed result says what was done (`deleted`
  and `notDeleted`, or `moved`, `copied` and `notMoved`) and whose later ones are 424s,
  not run. A single `PATCH` or `DELETE` answers its one result the same way,
  with its own status. Public links follow moved files and folders and go with
  deleted ones.
- Optional, as Highland has them: `GET <url>/?whoami` (a JSON object with
  `space` and `access`: `read-write` or `read-only`; `"local": true` when the
  files are on the user's own computer, as `npx csvmax` says; **Server
  files** shows for any server whose whoami answers, outside the demo) turns on demo mode for
  the `demo` space, lets `?open=` links check that their key is read-only, and
  tells the uploaders whether to offer **Add image…** (not with `"modules": {"binary": false}` or a read-only key)
  and to make thumbnails (with `"modules": {"thumbnails": true}` and a read-write key); `GET`, `POST` and `DELETE
  <url>/<key>?public` read, turn on and turn off a file's or a folder's (`<folder>/?public`) public link (`{"path",
  "public", "url", "via"?}`, `via` naming the public folder a file is public through; turning such a file's own link
  on or off is a 409) for **Store public URLs** and
  Server files; `GET /` then marks files `"public": true` (and `"via"`) and adds `"publicFolders"` (`["<folder>/"]`) and
  `"publicSubfolders"` (`[{"key", "via"}]`), as Highland lists them; `"thumb": true` on an image in `GET /` and
  `GET <url>/<key>?thumb` (its thumbnail, or a 404) give S and M gallery cards **Thumbnails**; with whoami's
  `thumbnails` module on, CSVmax makes a 320 px thumbnail (WebP; JPEG only where neither the canvas nor CSVmax's WebP
  encoder works) of each image it uploads, and of one
  listed without, and stores it with `POST <url>/<key>?thumb&of=<uploaded>` (`image/webp`, `image/jpeg` or
  `image/png`, up to 128 KB; `of`: the image's `uploaded`, so a
  thumbnail of a version replaced meanwhile is refused with a 412; Highland ignores it and takes WebP only).
  `GET <url>/?bases` (Highland's `csvmax` module) answers every `*.base.yaml`
  file at once, `{"bases": [{"key", "size", "uploaded", "name", "icon",
  "iconColor", "background", "welcome", "tables"}]}` with `size` and
  `uploaded` as `GET /` gives them, each other field only when the file has it
  (`tables`: how many it lists), and `{"key", "size", "uploaded", "error"}`
  for one that can't be read; the Open file dialog and the demo's picker take
  their bases' details from it in one request (the picker takes the list of
  bases from it too, without `GET /`). CSVmax asks it with `cache: no-store`
  and keeps each entry with its size and time (an entry without them, with
  the ones `GET /` gave the file); the Open file dialog matches them to `GET /`
  by key and asks again only when a listed base's size or time changed (or it
  is new); a base it leaves out is read on its own. A 404 (the module off) or
  any other answer turns it off for the connection until the page reloads,
  and each base file is read as before.
  Encrypted bases (`*.base.enc`, any case) are in the same list:
  `{"key", "size", "uploaded", "encrypted": true, "name", "icon", "iconColor",
  "background"}` from the file's readable header (each of the four only when
  the header has it; `size` is the whole file's), or `{"key", "size",
  "uploaded", "encrypted": true, "error"}` when the header can't be read: no
  line break in the first 4,096 bytes, line 1 not JSON or not an object, no
  `"csvmax": "encrypted-base"`, or a missing or unknown `v`. No welcome and no
  table count: they are encrypted. A server without `?bases` (or an older one
  that leaves them out) gets each one's first line read instead.
- Only on this repository's server (`server/api.js`), with its admin key (whoami
  says `"admin": true`): `GET <url>/?keys` lists the named keys,
  `{"keys": [{"id", "name", "access", "created"}]}`; `POST <url>/?keys` with
  `{"name", "access"}` makes one and answers `{"key": {…}, "token"}`, the only
  time the token is shown (409 when the name is taken); `DELETE
  <url>/?keys=<id>` revokes one (`{"revoked": "<id>"}`, 404 for an unknown id). Any other key gets a 403. Its public links
  (`?public`, a file or a folder with a trailing `/`) are served at
  `/p/<id>/<name>` (a folder's files at `/p/<id>/<path>`) without a key, in a
  CSP sandbox; an image's (not an SVG's) `?public` answer adds `thumbUrl`, its link's `?thumb`
  (its thumbnail, or the image when it has none); a Markdown file's (`.md`, `.markdown`, up to 1 MB) is also an
  HTML page at `/p-md/<id>/…`, its `?public` answer's `renderedUrl`, and a
  public folder's `/p/<id>/` (or `/p/<id>/<sub>/`) is a page listing it, as on
  Highland. A link follows its file when it is moved and goes when it is
  deleted.
- Only on this repository's Cloudflare server (whoami `modules.history`):
  `GET <url>/<key>?history` lists a file's kept versions (text files up to 10 MB), newest first,
  `{"key", "versions": [{"version", "size", "uploaded", "replaced", "source",
  "key"}]}` (a deleted file's too; `source` is who wrote that version: `rest`,
  `bulk` for `POST /` operations, or `mcp`, and `key` the name of the key that
  did; Highland's `id` and `time` work the same in CSVmax); `GET <url>/<key>?version=<version>` reads one; `POST
  <url>/<key>?restore=<version>` puts it back as the file and answers as a
  `POST` does (the version it replaces is kept first). 404 for a version it
  doesn't have.
- Only on this repository's Cloudflare server and mock (whoami `modules.mcp`):
  `POST <url>/mcp` is an MCP server (Streamable HTTP, stateless: one JSON
  answer per JSON-RPC request, no sessions, `GET` a 405) with the same keys.
  Its tools (`server/mcp.js`) are Highland's MCP tools (same names, inputs and
  descriptions) over the requests above, with `sql_query`, `table_metadata`
  and `base_metadata` from Highland's `csvmax` module; a read-only key lists only
  the reading tools. Deletes and renames there run the same code as `POST /`.
- Only on this repository's Cloudflare server and mock (not `npx csvmax`),
  as Highland's `csvmax` module has them over HTTP:
  `POST <url>/csvmax/query` with `{"file", "query"}` (SQL over the table as
  `data`), `{"file", "report"}` (a report the file defines) or only
  `{"file"}` (its columns and reports) answers `{"columns", "rows", "ms"}`, or
  the rows as CSV with `?format=csv` (a read-only key may query; files up to 5 MB); `GET
  <url>/<file>?meta[&sampleRows=N]` (N from 0 to 20) describes a `.csv` or
  `.csvy` table (`{"path", "size", "version", "columns": [{"name", "type"}],
  "rows", "sample"?}`) or a base (`{"path", "size", "version", "base",
  "tables": [...]}`; an encrypted one's as below), a 400 for any other file. `csvmax` is then a reserved
  top-level name, as on Highland.
- Only `npx csvmax`, for the page it serves itself: `GET /api/?session` gives
  that page the run's token (`{"key", "name", "root"}`, never with CORS
  headers; a 403 for another origin), and with the token `GET /api/?ping`
  answers `{"ok": true}` without reading the folder and `POST /api/?stop`
  (`{"stopping": true}`) ends the run.
- Every request sends `Authorization: Bearer <token>` (a 401 without a key the
  server knows; a read-only key's changes are 403s). On this repository's
  Cloudflare server behind Cloudflare Access, the sign-in's JWT
  (`Cf-Access-Jwt-Assertion` or the `CF_Authorization` cookie) stands in for a
  key.
- Files are any bytes, up to 10 MB (413 above that; an empty body is a 400).
  An encrypted base holds a whole base in one file: Highland, this repository's
  Worker, `npx csvmax` and
  the mock server take `.base.enc` files up to 25 MB, and CSVmax sends them up
  to that; a server with a lower limit answers 413, which the base reports.
  `GET <url>/<key>` should send a `Content-Type` from the extension
  (`image/png`, `text/csv; charset=utf-8`, …). A server may keep text only
  (UTF-8 without null bytes) and refuse other bodies with a 415, but then
  images in Server path columns can't be uploaded or shown. `mcp` is
  reserved where `/mcp` is served (`.csvmax` too on the Worker; `npx csvmax`
  refuses hidden and `.gitignore`d paths instead), and `csvmax/` where `POST /csvmax/query` is served. Errors are JSON `{"error": "..."}`.
- **CORS**: the browser only lets the page talk to the server if it answers
  preflight `OPTIONS` requests and its responses with
  `Access-Control-Allow-Origin` (this site's origin, or `*`),
  `Access-Control-Allow-Headers: Authorization, Content-Type` and
  `Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS`. Without them the
  connection fails, and CSVmax says it couldn't reach the server or that the
  server doesn't allow CORS (the browser doesn't tell which). From the https
  site, the server must be https too (localhost aside).

`server/api.js` is this API as one handler, run by the Cloudflare Worker
(`server/worker.js`, files in R2), `npx csvmax` (a folder) and
`scripts/mock-server.mjs`, a local stand-in with the files in memory: `node scripts/mock-server.mjs` serves on port 8787 with the
token `test-token` (`TOKEN=...` to change it, `NO_CORS=1` to leave out the
CORS headers). Like Highland it keeps any bytes and serves them with a
content type from the extension (`BINARY=0` for a text-only server, which
refuses other bytes with a 403), and `SEED=<dir>` starts it with the files
under a folder, their paths there as keys. It answers `GET /?whoami` and
public links as Highland does, and has two read-only keys: `read-only-token`
for the same space and `demo-token` for a second space, `demo` (its files
from `DEMO_SEED=<dir>`), whose writes get a 403; `admin-token` is the test
space's admin key (`?keys`, Manage keys…). Public links are served at
`/p/<id>/…` (Markdown and folder pages too) as on the Worker; it doesn't serve
`/p-assets/`, so its pages show math, diagrams and code as their source. `LOG=1` prints each request
with its method and space, to see what writes. Thumbnails come from the seed
too: `.thumbs/<key>` in a seed folder is `<key>`'s thumbnail, which `GET /`
lists with `"thumb": true` and `?thumb` sends; `THUMB_FAIL=<regex>` lists
matching keys but answers their `?thumb` with a 404, to try the fallback.
`GET /?bases` answers as Highland's does (each entry with its file's `size`
and `uploaded`, an ETag, and a 304 for `If-None-Match`); `BASES=0` makes it a
404, as with Highland's `csvmax` module off.

## Encrypted bases (`*.base.enc`), format v1

One file holds a base and all its tables, encrypted in the browser (WebCrypto).
The server stores it as any file; only the header is readable. Agreed with
Highland, which reads the header for `?bases` and `?meta`; change it only
together.

- Name `<Name>.base.enc` (the extension matched ignoring case). UTF-8 text,
  exactly two lines, written with `\n` and without a BOM (a BOM and `\r\n` are
  read too).
- **Line 1**, the header: one line of JSON, at most 4,095 bytes (with its line
  break, within the first 4,096 bytes of the file):

  ```json
  {"csvmax":"encrypted-base","v":1,"name":"Garden","icon":"leaf","iconColor":"#2f9e44","background":"#e3efdc",
   "kdf":{"name":"PBKDF2","hash":"SHA-256","iterations":600000,"salt":"<base64, 16 bytes>"},
   "cipher":{"name":"AES-GCM","iv":"<base64, 12 bytes>"}}
  ```

  (shown on three lines here; it is one). `name`, `icon`, `iconColor` and
  `background` are optional and are the only readable content. CSVmax refuses
  to write a header over 4,095 bytes (a very long name) and says so.
- **Line 2**: base64 of the AES-GCM ciphertext (256-bit key from PBKDF2-SHA256
  of the passphrase with the header's salt and iterations; the 16-byte tag at
  its end, as WebCrypto gives it). The additional authenticated data is the
  exact UTF-8 bytes of line 1 (without a BOM or `\r`), so the header can't be
  changed without the key. Every save uses a fresh random IV; the salt is made
  when the file is created and kept.
- **The plaintext** is UTF-8 JSON: `{"csvmax": "encrypted-base-content", "v": 1,
  "base": {...}, "tables": [{"id", "name", "csvy"}]}`. `base` is what a
  `*.base.yaml` file holds (name, icon, iconColor, background, welcome,
  layout, reports, links, unknown keys kept) without `tables` and `apps`; each table is
  its id (stable across renames, for merging), its name and its whole CSVY
  text, view settings included. `apps` (optional, absent in files written
  before apps) is `[{"id", "name", "icon"?, "viewOf"? or "onDemand"?, "edits"?, "html"}]`: each app's
  whole HTML, in the base's order.

## Apps (`*.app.html`)

A base's apps are plain HTML files, `<Name>.app.html`, listed in the base file's
`apps:` ([Apps](docs/bases.md#apps), [`public/apps-guide.md`](public/apps-guide.md)). CSVmax reads them as text with
`GET <url>/<key>` and runs them in its own sandboxed frames: the content type
the server sends doesn't matter to it (the mock server sends `text/html`), and
nothing is served to the browser from the server as a page.

`?meta` on a `.base.enc` (Highland, and this repository's Cloudflare server and
mock) answers `{path, size, version, encrypted: true, name?…}`, or 422 for a
bad header; CSVmax doesn't use it.
