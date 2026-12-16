# Self-hosting

Any server that answers CSVmax's file server API works; the URL is yours,
CSVmax never has one built in. The API (five file requests, a bearer token
and CORS, plus optional extras) is in [SERVER-API.md](../SERVER-API.md). This
repository has one implementation of it, `server/api.js`, which the
Cloudflare server below, `npx csvmax` and `scripts/mock-server.mjs` (a local
stand-in, files in memory) all run, each over its own store.

## Server files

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
  with an image-q palette for PNG, Lanczos resizing) in a Web Worker:
  its orientation is applied and EXIF, GPS and other metadata dropped.
  **Upload original** sends the file as it is. An image uploaded public (or
  into a public folder) shows the **Uploaded** view: its public link,
  thumbnail link and path to copy, Copy Markdown and Open; images uploaded
  into a public folder by the other uploads show it too, one row each. One
  image dropped or pasted on the list opens this window; several files, a
  folder, or an SVG are uploaded as before (Optimize images applies only to
  those). A screenshot pasted is named `pasted-<time>.png`. The codecs
  (about 0.9 MB of WebAssembly and JavaScript, 0.3 MB compressed, for the build the browser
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
  (see Desktop mode in [Bases](bases.md)) instead of leaving the base. A `.base.yaml` asks
  first: **Open base**, or **Edit as text** in a notepad window.
- A read-only key sees everything and can download, but gets no upload, edit,
  move or delete.

It shows for a server that answers `GET /?whoami`: CSVmax's own Cloudflare
server below, Highland, and `npx csvmax` (the folder on your computer, which
keeps no history, public links or thumbnails). Not in the demo.

## Host your own on Cloudflare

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
  the write is from MCP, from another source or key than that version's, or when that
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
  (see [BACKLOG.md](../BACKLOG.md)); answers show at most 200 rows. Make one key
  per agent in Manage keys…, so it can be revoked on its own. An agent can
  also use the plain HTTP API ([SERVER-API.md](../SERVER-API.md)). Only this server and the mock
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

## Updates

Your copy doesn't update by itself: changes to this repository reach your
CSVmax only when you bring them in. So you choose when to update and which
version runs, and changes you make to your copy stay yours. Your files, keys
and history live in R2 and in the Worker's settings, so an update leaves them
alone.

Cloudflare makes your copy from a snapshot that shares no git history with
this repository, so the first update needs a few extra options. From a clone
of your copy:

```sh
git remote add upstream https://github.com/csvmax/csvmax.git
git pull upstream main --no-rebase --no-edit \
  --allow-unrelated-histories -X theirs
git checkout ORIG_HEAD -- wrangler.jsonc
git commit --amend --no-edit
git push
```

`-X theirs` takes this repository's version of every file that differs. If you
changed CSVmax's code, leave it out and settle the conflicts yourself. The
`git checkout` line keeps your own `wrangler.jsonc`, which names your Worker
and your bucket. After the first time, `git pull upstream main` and `git push`
are enough. The push deploys, as any push to your copy does.

Cloudflare leaves `.github/` out of the copy, so the first update brings in
`.github/workflows/deploy.yml`, csvmax.com's own deploy, which runs only in
this repository. If GitHub refuses the push because it changes a workflow
file, give your credential the `workflow` scope (with the GitHub CLI,
`gh auth refresh -s workflow`).
