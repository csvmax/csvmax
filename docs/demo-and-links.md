# Demo mode and links

**Demo mode** is on while connected to a Highland space named `demo` with a
read-only key (`GET /?whoami` answers `"space": "demo"` and `"access":
"read-only"`). Every load in the demo opens a welcome popup ("Start
exploring" closes it). At the top right (single file and bases),
**About this demo** opens it again (its button then reads "Continue
exploring"), and **Exit demo** leaves the demo at once, as closing a demo base
does: no question, since nothing in it is saved. The page is the app's home
on the browser's own connection (with its Open file dialog), or the blank
start page without one.
With a base open whose file has `welcome:` (see [Bases](bases.md)), the popup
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

