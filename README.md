<p align="center">
  <a href="https://csvmax.com/#gh-light-mode-only"><img src="docs/images/logo.svg" alt="CSVmax" width="260"></a>
  <a href="https://csvmax.com/#gh-dark-mode-only"><img src="docs/images/logo-dark.svg" alt="CSVmax" width="260"></a>
</p>

<p align="center">
  <strong>Your tables, as plain CSV files you own.</strong><br>
  A fast, open-source, Airtable-like base for your own data.
</p>

<p align="center">
  <a href="https://csvmax.com/app">Open CSVmax</a> ·
  <a href="#demo">Demo</a> ·
  <a href="https://csvmax.com/guides/">Guides</a> ·
  <a href="#documentation">Docs</a>
</p>

<p align="center">
  <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/csvmax/csvmax"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare"></a>
</p>

<a href="https://csvmax.com/app/?open=eyJmaWxlIjoicmVhZGluZy1sb2cvUmVhZGluZyBsb2cuYmFzZS55YW1sIiwidmlldyI6InRhYmxlIn0#gh-light-mode-only"><img src="docs/images/table-light.webp" alt="The Reading log base in CSVmax: a Books table with linked authors, chips, dates and formula columns"></a>
<a href="https://csvmax.com/app/?open=eyJmaWxlIjoicmVhZGluZy1sb2cvUmVhZGluZyBsb2cuYmFzZS55YW1sIiwidmlldyI6InRhYmxlIn0#gh-dark-mode-only"><img src="docs/images/table-dark.webp" alt="The Reading log base in CSVmax: a Books table with linked authors, chips, dates and formula columns"></a>

CSVmax opens a CSV file as a table and saves your edits back as plain text.
There is no import step and no database: each table is one file that you can
read in any editor, track in git, or hand to another tool.

- **Edit** a CSV file as a table, a gallery of cards, or raw text, with field
  types such as chips, dates, currency, checkboxes, ratings, Markdown and
  images.
- **Compute** with formula columns that use spreadsheet functions, and with
  filters, sorting, grouping and summary rows.
- **Query** your tables with SQL, and keep the queries as saved reports.
- **Link** tables into a base, with lookups and rollups across them, as in
  Airtable.
- **Build apps** with AI: describe a board, calendar or chart, and your AI
  writes it as one HTML file that opens beside your tables.
- **Work with agents**: AI agents read and edit the same files over MCP.
- **Encrypt** a whole base with a passphrase, in the browser.

Use it at [csvmax.com/app](https://csvmax.com/app) without an account, run it
on a folder with `npx csvmax`, or host your own copy on Cloudflare. 

<table>
  <tr>
    <td width="50%">
      <a href="docs/images/gallery-light.webp#gh-light-mode-only"><img src="docs/images/gallery-light.webp" alt="The Books table as a gallery of book covers"></a>
      <a href="docs/images/gallery-dark.webp#gh-dark-mode-only"><img src="docs/images/gallery-dark.webp" alt="The Books table as a gallery of book covers"></a>
    </td>
    <td width="50%">
      <a href="docs/images/sql-light.webp#gh-light-mode-only"><img src="docs/images/sql-light.webp" alt="A saved SQL report that joins the Books and Authors tables"></a>
      <a href="docs/images/sql-dark.webp#gh-dark-mode-only"><img src="docs/images/sql-dark.webp" alt="A saved SQL report that joins the Books and Authors tables"></a>
    </td>
  </tr>
  <tr>
    <td align="center">The same table as a gallery</td>
    <td align="center">A SQL report across linked tables</td>
  </tr>
</table>

## Demo

Eight example bases run on a read-only demo server. Open one and change
anything you like: no account is needed, and nothing is saved. Each base comes
with an app that an AI wrote for it.

| Use case | What it holds | App | |
| --- | --- | --- | --- |
| [Reading log](https://csvmax.com/use-cases/#reading-log) | Books, authors and a backlog, with a Markdown note for each book | Bookshelf | [Open](https://csvmax.com/app/?open=eyJmaWxlIjoicmVhZGluZy1sb2cvUmVhZGluZyBsb2cuYmFzZS55YW1sIn0) |
| [Hiking log](https://csvmax.com/use-cases/#hiking-log) | Trails and every hike on them, with distance, climb and photos | Hiking stats | [Open](https://csvmax.com/app/?open=eyJmaWxlIjoiaGlraW5nLWxvZy9IaWtpbmcgbG9nLmJhc2UueWFtbCJ9) |
| [Vintage OS](https://csvmax.com/use-cases/#vintage-os) | 35 landmark operating systems, their makers, and links to boot them | Timeline | [Open](https://csvmax.com/app/?open=eyJmaWxlIjoidmludGFnZS1vcy9WaW50YWdlIE9TLmJhc2UueWFtbCJ9) |
| [Board games](https://csvmax.com/use-cases/#board-games) | 31 board games with their rules, and a log of game nights | What shall we play? | [Open](https://csvmax.com/app/?open=eyJmaWxlIjoiYm9hcmQtZ2FtZXMvQm9hcmQgZ2FtZXMuYmFzZS55YW1sIn0) |
| [Subscriptions and bills](https://csvmax.com/use-cases/#subscriptions) | A household's subscriptions, renewals and payments | Renewals | [Open](https://csvmax.com/app/?open=eyJmaWxlIjoic3Vic2NyaXB0aW9ucy9TdWJzY3JpcHRpb25zIGFuZCBiaWxscy5iYXNlLnlhbWwifQ) |
| [Client tracker](https://csvmax.com/use-cases/#client-tracker) | A design studio's clients, projects and invoices | Client statement | [Open](https://csvmax.com/app/?open=eyJmaWxlIjoiY2xpZW50LXRyYWNrZXIvQ2xpZW50IHRyYWNrZXIuYmFzZS55YW1sIn0) |
| [Course planner](https://csvmax.com/use-cases/#course-planner) | An eight-week course: lessons in Markdown, with code, math and diagrams | Course page | [Open](https://csvmax.com/app/?open=eyJmaWxlIjoiY291cnNlLXBsYW5uZXIvQ291cnNlIHBsYW5uZXIuYmFzZS55YW1sIn0) |
| [Tables with your AI agent](https://csvmax.com/use-cases/#ai-agent) | A trip planned with an agent, and a log of the tools it used | Trip board | [Open](https://csvmax.com/app/?open=eyJmaWxlIjoiYWktYWdlbnQvVGFibGVzIHdpdGggeW91ciBBSSBhZ2VudC5iYXNlLnlhbWwifQ) |

The [use cases page](https://csvmax.com/use-cases/) explains how each base is
built.

## Get started

### In your browser

Open [csvmax.com/app](https://csvmax.com/app) and drop in a CSV file. The page
parses the file itself and uploads nothing. Your last table stays in the
browser's local storage.

### On a folder on your computer

```sh
npx csvmax ~/data
```

This serves the folder on `127.0.0.1` and opens CSVmax connected to it. Edits
save straight to the files on disk, and nothing leaves your machine. It needs
Node.js 18.17 or later. See [Local mode](docs/local-mode.md).

### Host your own on Cloudflare

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/csvmax/csvmax)

One Cloudflare Worker serves both the app and your files, which it keeps in an
R2 bucket. The button copies this repository to your GitHub account, creates
the bucket, asks for an admin key, and deploys. Your CSVmax is then at
`https://csvmax.<you>.workers.dev/app/` on every device. The free tiers of
Workers and R2 cover personal use.

Your copy doesn't update by itself, so you choose when to update and which
version runs, and changes you make to it stay yours. To update, pull this
repository's `main` into a clone of your copy and push: see
[Updates](docs/self-hosting.md#updates).

Your own server adds keys per person or device, file history, public links, an
MCP endpoint for AI agents, and optional sign-in with Cloudflare Access. See
[Self-hosting](docs/self-hosting.md).

## How it works

CSVmax is a single-page Vue app that does its work in the browser. Servers
only store files. These are the ideas to know before you read the code.

### Files are the data

A table is a CSV file. A **CSVY** file adds YAML front matter above the rows
for what plain CSV can't hold: field types, formulas, filters, sorting, column
widths and saved reports. The rows below the front matter stay plain CSV, so
other tools can still read them.

```yaml
---
version: 1
types:
  Authors: {type: link, table: Authors, field: Books}
  Started: {type: date, pattern: D MMM YYYY}
  Finished: {type: date, pattern: D MMM YYYY}
  Status: {type: formula, formula: 'IF({Finished}, "Read", IF({Started}, "Reading", "To read"))', after: Finished}
---
Title,Authors,Started,Finished
Death in Venice,Thomas Mann,7 Oct 2026,9 Oct 2026
The Trial,Franz Kafka,15 Feb 2026,25 Feb 2026
```

Formula columns, lookups and rollups are never written to the rows. CSVmax
computes them each time it opens the file.

### A base ties files together

A **base** is a `*.base.yaml` file. It lists its tables (CSVY files), the
links between them, its SQL reports and its apps.

```yaml
name: Reading log
icon: book-open
tables:
  - name: Books
    path: reading-log/books.csvy
  - name: Authors
    path: reading-log/authors.csvy
links:
  - Books: Authors       # Books' Authors column holds rows of Authors,
    Authors: Books       # and Authors' Books column holds rows of Books
apps:
  - name: Bookshelf
    path: reading-log/Bookshelf.app.html
    viewOf: [Books]
```

A link cell holds the names of the other table's rows, taken from their first
column, one per line. Each file therefore stays readable on its own. CSVmax
updates both sides of a link when either side changes, and the base file
decides which pairs of columns are linked.

### The browser does all the work

[Tabulator](https://tabulator.info) draws and edits the grid.
[Papa Parse](https://www.papaparse.com) reads and writes CSV. Formulas run on
[Jexl](https://github.com/TomFrost/Jexl) with
[Formula.js](https://formulajs.info) for spreadsheet functions, and SQL reports
run on [AlaSQL](https://alasql.org) over the rows already in memory. The
heavier parts, such as the text editor, SQL, formulas and the Markdown reader,
load the first time you use them.

### One small file API, three places to keep files

The app talks to storage through a small HTTP API: list files, then read,
write, move and delete one, with a bearer token. Any server that implements
[SERVER-API.md](SERVER-API.md) works.

| Where you run it | Where files live | Server code |
| --- | --- | --- |
| csvmax.com, not connected | The open file, in the browser's local storage | None |
| `npx csvmax` | A folder on your computer | `bin/csvmax.mjs`, `server/folder.js` |
| Your Cloudflare Worker | An R2 bucket | `server/worker.js`, `server/r2.js` |

Both servers run the same request handler, `server/api.js`, over a different
store, so they behave the same way.

### Saving is automatic, and changes are checked

CSVmax saves a file about a second after your last edit. Before each save,
and when the tab gets focus back, it compares the file's size and modified
time on the server with the version it loaded. When another tab, device or
agent changed the file, CSVmax loads the new version. When both sides have
unsaved changes, it asks you which version to keep. There is no live
collaboration: the last write wins.

### Apps run in a sandbox

An app is one HTML file that a base lists. It runs in a sandboxed frame with
its own origin and a strict Content Security Policy. It has no network access
and no access to CSVmax's storage, keys or passphrases, and it can load scripts
only from public CDNs. It talks to CSVmax through `postMessage` with a small
`csvmax` object: `tables()`, `rows()`, `sql()`, change events, and, if the
base allows it, `update()`, `addRow()` and `deleteRow()`. Each of those edits
can be undone like your own. [How to build a CSVmax app](public/apps-guide.md)
documents the API, and also serves as the prompt to give an AI.

### Agents edit the same files

Your own Worker serves an MCP server at `/api/mcp`, with the same keys as the
app. Its tools list, read, edit, move and query files, including `sql_query`
on a table. An agent's edits land in the CSV files you see, and open tabs pick
them up as they would any other change.

### Encrypted bases stay encrypted on the server

An encrypted base is one `*.base.enc` file that holds the base and all of its
tables. The browser encrypts it with WebCrypto (PBKDF2-SHA256 and AES-GCM). The
passphrase stays in the tab's memory and never reaches the server or the
browser's storage. Files that the tables point to, such as images and Markdown
notes, are stored as they are.

## Repository layout

```
src/          the app (Vue 3): App.vue edits one table, BaseApp.vue a base, components/ the rest
server/       the file server: api.js (the API), mcp.js, its stores, and worker.js (Cloudflare)
bin/          npx csvmax: local mode's server for a folder
pages/        scripts for public Markdown pages and folder listings
public/       icons, and apps-guide.md (the app API, for people and AI)
scripts/      mock-server.mjs, an in-memory file server for development
docs/         the reference documentation
```

## Development

```sh
npm install
npm run dev                    # the app at http://localhost:5173/app/
npm run build                  # build to dist/
node scripts/mock-server.mjs   # an in-memory file server on :8787
npm run cf:dev                 # the Worker, app and files, on :8788 (needs .dev.vars)
```

[Development](docs/development.md) covers deployment, bundle size and a map of
every source file.

## Documentation

- [Features](docs/features.md): the full reference for the editor, including
  field types, formulas, SQL reports, CSVY and files on a server.
- [Bases](docs/bases.md): base files, linked tables, apps, and encrypted bases.
- [Local mode](docs/local-mode.md): `npx csvmax`, its options and its security
  model.
- [Self-hosting](docs/self-hosting.md): the Cloudflare Worker, keys, history,
  MCP, public links and Cloudflare Access.
- [Demo mode and links](docs/demo-and-links.md): the demo, and links that open
  a file on a server.
- [File server API](SERVER-API.md): what a server must answer to work with
  CSVmax.
- [How to build a CSVmax app](public/apps-guide.md): the app bridge and its
  sandbox.

## Contributing

We are not accepting pull requests for now. Bug reports and feature requests
are welcome: please open an [issue](https://github.com/csvmax/csvmax/issues).

## Special thanks

CSVmax is built on **[Tabulator](https://tabulator.info)** by Oli Folkerd and
its contributors. Tabulator draws every table and gallery in CSVmax and handles
most of the editing, and the project would not exist without it. Thank you.

We also rely on these open-source projects:

- [Vue](https://vuejs.org) and [Vite](https://vite.dev) for the app and its
  build
- [Papa Parse](https://www.papaparse.com) for reading and writing CSV
- [CodeMirror](https://codemirror.net) for the text and SQL editors
- [AlaSQL](https://alasql.org) for SQL reports
- [Jexl](https://github.com/TomFrost/Jexl) and
  [Formula.js](https://formulajs.info) for formula columns
- [js-yaml](https://github.com/nodeca/js-yaml) for CSVY and base files
- [marked](https://marked.js.org) and [Comark](https://comark.dev) for
  Markdown
- [Shiki](https://shiki.style), [KaTeX](https://katex.org) and
  [Pele](https://pele.run) for code, math and diagrams in Markdown
- [Lucide](https://lucide.dev) for icons
- [jSquash](https://github.com/jamsinclair/jSquash), from Google's
  [Squoosh](https://squoosh.app), and
  [image-q](https://github.com/ibezkrovnyi/image-quantization) for image optimization
- [node-ignore](https://github.com/kaelzhang/node-ignore) for reading
  `.gitignore` files in local mode

## License

[MIT](LICENSE). The open-source packages CSVmax's builds include, and
their licenses, are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
