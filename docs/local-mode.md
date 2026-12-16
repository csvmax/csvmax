# Local mode: `npx csvmax`

```sh
npx csvmax              # the current folder
npx csvmax ~/data       # another one
```

opens CSVmax in the browser with a folder on your computer as its workspace:
the Open file dialog shows its bases, Server files lists every file in it, and
a file opened from either saves back to it as you edit, as with your own server. Nothing
goes through Highland or any other server: `bin/csvmax.mjs` (the npm package's
command) serves, on `127.0.0.1` only, with a bearer token made for that run:

- the folder under `/api/`, with the API in [SERVER-API.md](../SERVER-API.md)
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

The npm package is this repository with `files: ["bin", "server/api.js",
"server/folder.js", "server/node.js"]` (the CLI and the server code it runs):
its dependencies are the CLI's (`ignore` for `.gitignore`, `js-yaml` for
`?bases`), and the app's libraries are dev dependencies, which the build
bundles. Its README on npm is `npm/README.md`: `prepack` puts it in place of
the repository's `README.md` while npm packs (that one waits as
`.repo-readme.md`), and `postpack` puts it back. Publish with
`npm publish` (bump `version` first); the app that reads `#local=` has to be
deployed already (`connectSelf`, which pages the CLI serves need, since 0.2).

