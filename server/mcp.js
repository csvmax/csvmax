// The file server as an MCP server (Streamable HTTP, stateless): POST <api>/mcp with JSON-RPC, the same bearer keys as
// the rest of the API (api.js routes it there when created with mcp: true). Each request is answered with one JSON
// response; there are no sessions and no server-sent events (GET is a 405, as the spec allows). The tools are
// Highland's (its createMcpServer): the same names, inputs and descriptions, over this server's store. A read-only key
// gets only the reading tools (public_link reads only). A file's `version` is its ETag, which edit_file and write_file
// pass to the store as the version to write over (R2's conditional put), so a write landing in between is refused.
import { Refused, isText, encEntry, MAX, MAX_ENC } from './api.js'

// sql_query, table_metadata and base_metadata are Highland's csvmax module (server/sql/, AlaSQL with its generated code
// run through noeval.js, since Workers can't make code from strings), loaded on first use.
const SQL_MAX = 5 * 1024 * 1024
const META_MAX = 25 * 1024 * 1024
const BASE_MAX = 1024 * 1024
const MAX_SAMPLE_ROWS = 20
const MAX_OPERATIONS = 1000
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05']
const APPS_GUIDE_URL = 'https://csvmax.com/app/apps-guide.md'
const SQL_QUERY = `Run a read-only SQL query (AlaSQL) over a CSV or CSVY file in this workspace, or one of a CSVY file's saved reports. Nothing is written.

Start with only \`file\`: you get its columns (name, type, how values look in SQL, and \`ref\`, how to write the name in a query when it needs brackets), its row count and its saved reports, without running anything.

Tables:
- The main file (\`file\`) is the table \`data\`: SELECT * FROM data WHERE Qty > 2 ORDER BY Qty DESC LIMIT 10.
- Other CSV or CSVY files in the workspace are named by their path from the workspace root, in square brackets after FROM or JOIN, with an alias: SELECT d.Title, s.Units FROM data d JOIN [sales/2026.csv] s ON d.ID = s.ID.
- Formula (computed) columns of a CSVY file exist only when it's the main file: they are worked out before the query runs, as the csvmax app shows them. A joined CSVY file has only its stored columns, with their saved types. A plain CSV, main or joined, gets number, currency, percent, date and time types detected.

Values:
- Number, currency and percent columns are numbers: $1,234.50 is 1234.5 and 12.5% is 12.5 (not 0.125). Durations are seconds.
- Dates are text 'YYYY-MM-DD' (date and time 'YYYY-MM-DD HH:mm:ss', times 'HH:mm:ss'), so compare them as text (WHERE Published >= '2024-01-01'); YEAR(), MONTH(), DAY() and DATEDIFF(day, a, b) work on them.
- A blank or unreadable cell in a typed column is NULL. In a text column, number-like text is a number, a percentage its digits, and a blank cell ''.
- Results are JSON: {"columns","rowCount","rows"} with each row an array in column order. At most 200 rows are returned, with a note when there are more: aggregate, filter or page with LIMIT/OFFSET.

Names:
- Column names are case-sensitive. Bracket a name with spaces or other characters, or one that is an SQL word (Total, Value, Count, Sum, Avg, First, Last, Key, Order, Index, Top, Limit, Set…): SELECT [Unit price], [Total] FROM data. Backticks work too. Double quotes make a string, not a name.
- An unknown column fails with the list of columns, and a "Did you mean" for a case difference.

AlaSQL notes:
- Only SELECT runs (WITH, UNION, subqueries, JOINs, GROUP BY, HAVING, DISTINCT, CASE, IN, BETWEEN and LIKE included); several statements run in turn and the last one's rows are returned.
- Strings in single quotes; LIKE is case-insensitive; || or CONCAT() joins text.
- Sums of amounts can show float noise (1439461.9800000002): ROUND(SUM([Total]), 2) AS revenue.
- Name aggregates with AS (SUM(Qty) AS units), or the column is called "SUM(Qty)". ORDER BY can use an alias; GROUP BY can't: repeat the column or expression.
- LIMIT n OFFSET m, or TOP n. ROUND(x, 2), COALESCE(), IFNULL(), UPPER(), LOWER(), LEN(), SUBSTRING(s, start, length), CAST(x AS INT|STRING).
- Window functions are limited: ROW_NUMBER() OVER (...) ignores ORDER BY. Rank with ORDER BY in a subquery instead.
- JavaScript in queries (\`\`…\`\`, ->), parameters, @variables, INTO and FROM CSV()/JSON()/URLs are refused.`

const INSTRUCTIONS =
  'This server stores files for csvmax: CSV/CSVY tables and csvmax bases (*.base.yaml). To build, add or edit a csvmax ' +
  'app for a base (a chart, dashboard, board… that csvmax shows with its tables), call csvmax_apps_guide first and ' +
  `follow that guide (csvmax’s, at ${APPS_GUIDE_URL}): write the <Name>.app.html with write_file, then add its ` +
  "entry to the base file's apps: list with edit_file, changing nothing else there. An encrypted base (*.base.enc) keeps " +
  'its apps inside its encrypted content, so no tool here can add one: give the user the HTML to paste in csvmax (Apps → New app…).'

const APPS_GUIDE_FOOTER = `---
On this server: read the base and its tables' columns with base_metadata (\`base.apps\` is the base's current apps list). Write the app with write_file at a path ending in \`.app.html\`, usually next to the base file. Then add its entry to the base file's \`apps:\` list with edit_file: one edit that inserts the entry (or the \`apps:\` key at the end, if the base has none), in the file's own indentation, leaving every other key and line as it is. Never rewrite a base file with write_file. An encrypted base (*.base.enc) can't be changed at all: give the user the app's HTML to paste in csvmax (the base's menu → Apps → New app…).`

const ENCRYPTED_APPS_NOTE =
  'This base is encrypted: its apps are inside its encrypted content, so no tool here can add, change or list ' +
  'them, and writing this file would break the base. To add an app, give the user its complete HTML to paste in ' +
  "csvmax, in the base's menu → Apps → New app…"

const str = (description) => ({ type: 'string', description })
const bool = (description) => ({ type: 'boolean', description })
const PATH = str('File path, e.g. "notes/today.md" (a leading "/" is optional). Folders need no creating.')
const TARGET = str('File or folder path. A path ending in "/" (e.g. "notes/") means every file under it.')
const VERSION = str("The file's version from read_file or your last write. If the file has changed since, nothing is written and you get a conflict error. Leave out to write regardless.")
const SAMPLE = { type: 'number', description: `How many of the first data rows to include as \`sample\`, 0 to ${MAX_SAMPLE_ROWS}. Default 0 (no sample).` }
const RENAME = {
  from: str('Current path of the file, or a folder ending in "/".'),
  to: str('New path. Must end in "/" when moving a folder.'),
  overwrite: bool('Replace files already at the target. Default false: any conflict aborts.'),
}
const schema = (properties, required = []) => ({ type: 'object', properties, ...(required.length && { required }) })
const READ = { readOnlyHint: true }

const TOOLS = [
  { name: 'csvmax_apps_guide', read: true, guide: true, annotations: READ, inputSchema: schema({}),
    description: "How to build, add or edit a csvmax app: one <Name>.app.html file (a chart, dashboard, board… over a base's " +
      "tables) listed under the base file's `apps:`. Returns csvmax's guide (its canonical URL is " +
      `${APPS_GUIDE_URL}), and how to apply it with these tools. Call it before writing or changing an app, and follow it.` },
  { name: 'list_files', read: true, annotations: READ, inputSchema: schema({}),
    description: 'List every file on this server, sorted by path, with its size in bytes and upload time. ' +
      'Files with a public link have "public": true; images with a thumbnail have "thumb": true. A folder with ' +
      'a public link is listed too, as {"key": "notes/", "public": true}. Everything inside a public folder is ' +
      'public through it: its files have "public": true and "via": the nearest public folder above.' },
  { name: 'read_file', read: true, annotations: READ,
    inputSchema: schema({ path: PATH, thumbnail: bool("Return the image's thumbnail instead of the full file.") }, ['path']),
    description: 'Read a file. Text files return their full contents, images return as image content, ' +
      'and other non-text files return base64 with their content type. Up to 10 MB. A last part gives the ' +
      "file's `version`, to pass to edit_file or write_file so they refuse if the file changed since. " +
      "With `thumbnail`, an image's small thumbnail (320 px) instead, or a note that it has none. " +
      'For a .csv or .csvy file call table_metadata first, and base_metadata for a .base.yaml base: they give the ' +
      'columns, types, row count, a few rows and the version without the whole file. Read the full file only when ' +
      'you need all its rows. A *.base.enc file is an encrypted csvmax base: only the csvmax app can decrypt it, so ' +
      "reading it gives a header and ciphertext, nothing useful (base_metadata gives its name and icon). Don't edit or rewrite one: any change breaks it." },
  { name: 'sql_query', read: true, annotations: READ, description: SQL_QUERY,
    inputSchema: schema({
      file: str('The main CSV or CSVY file, by path from the root, e.g. "books.csvy". In the query it is the table `data`.'),
      query: str('A SELECT query, e.g. "SELECT * FROM data WHERE [Unit price] > 10". Leave out with `report`.'),
      report: str("The title of one of the CSVY file's saved reports, to run its query instead of `query`."),
    }, ['file']) },
  { name: 'table_metadata', read: true, annotations: READ,
    inputSchema: schema({ path: str('A .csv or .csvy file, e.g. "books.csvy" (a leading "/" is optional).'), sampleRows: SAMPLE }, ['path']),
    description: 'Describe a CSV or CSVY file without reading it whole: use it before read_file or sql_query to learn what a ' +
      "table looks like. Returns JSON {path, size, version, frontMatter, columns, rows, sample}: `version` is the " +
      "file's version, which edit_file and write_file accept, so you can edit without reading the file first; " +
      "`frontMatter` is a CSVY file's YAML front matter (its csvmax view: types, reports, filters…) as JSON, left " +
      "out for a plain CSV; `columns` is [{name, type}] with the types csvmax and sql_query use (a CSVY file's " +
      'saved types, or the types detected for a plain CSV: text, number, currency, percent, date, datetime, time, ' +
      'chips, url…), formula columns last as {name, type: "formula", formula}; `rows` is the number of data rows; ' +
      "`sample`, only with `sampleRows`, is the first rows as objects of the cells' text as the file has it (a " +
      "formula's result as its cell shows it). Files up to 25 MB. An encrypted base (*.base.enc) has no " +
      'readable tables: this tool refuses it; base_metadata gives its name and icon.' },
  { name: 'base_metadata', read: true, annotations: READ,
    inputSchema: schema({ path: str('A .base.yaml or .base.enc file, e.g. "reading-log/Reading log.base.yaml" (a leading "/" is optional).'), sampleRows: SAMPLE }, ['path']),
    description: 'Describe a csvmax base (a *.base.yaml file listing several CSV/CSVY tables, with links and SQL reports) and ' +
      'every table in it, in one call: use it to understand a base before reading any of its files. Returns JSON ' +
      "{path, size, version, base, tables}: `base` is the base file's own YAML as JSON (name, icon, welcome, " +
      'links, reports, apps…, without `tables`); `tables` has one entry per table the base lists, in order, with its ' +
      '`name` and `path` (from the root) and the same metadata table_metadata gives (size, version, ' +
      "frontMatter, columns, rows, sample). A table that's missing or can't be read is {name, path, error}. " +
      '`sampleRows` applies to every table. An encrypted base (a *.base.enc file, encrypted in the csvmax app with ' +
      "a passphrase this server never sees) can't be read beyond its header: for one it returns {path, size, version, " +
      'encrypted: true, name, icon, iconColor, background} (each header field only when set), no tables, and a ' +
      '`note` on its apps. To build or edit a csvmax app for a base, call csvmax_apps_guide.' },
  { name: 'public_link', read: true, links: true, annotations: { idempotentHint: true },
    inputSchema: schema({ path: TARGET, public: bool('true: on; false: off; leave out to read the current link.') }, ['path']),
    description: 'Read, turn on or turn off the public link of a file, or of a folder (a path ending in "/", which makes every ' +
      'file and folder in it public, files added later included): a URL anyone can open without a key. Set `public` ' +
      'to true to turn it on (an existing link is kept), false to turn it off, or leave it out to read it. ' +
      'Turning a link off ends it at once; turning it on again gives a new URL. Returns {"path","public","url"}, ' +
      'with "thumbUrl" for images and "renderedUrl" for Markdown. Inside a public folder the URLs are the ' +
      "folder's and \"via\" names it; its link can't be changed until that folder is private." },
  { name: 'edit_file', annotations: { destructiveHint: true, idempotentHint: false },
    inputSchema: schema({
      path: PATH,
      edits: { type: 'array', minItems: 1, description: 'Replacements, applied in order.',
        items: schema({ old: str('Exact text to replace; must appear exactly once in the file.'), new: str('Text to put in its place; empty to delete it.') }, ['old', 'new']) },
      version: VERSION,
    }, ['path', 'edits']),
    description: 'Change part of an existing text file: the preferred way to edit a file, instead of rewriting it with ' +
      'write_file. Each edit replaces `old`, which must appear exactly once in the file, with `new` (empty `new` ' +
      'deletes the text). Edits apply in order, each to the result of the one before. If any `old` is missing or ' +
      'appears more than once, nothing is written and the error says which edit failed; add surrounding lines to ' +
      '`old` to make it unique. Copy `old` exactly from read_file, whitespace and line breaks included. Pass ' +
      '`version` from read_file to refuse the edit if the file changed since. Text files only. Returns the new `version`.' },
  { name: 'write_file', annotations: { destructiveHint: true, idempotentHint: true },
    inputSchema: schema({
      path: PATH,
      content: str('The full file contents: text, or base64 when encoding is "base64".'),
      encoding: { type: 'string', enum: ['utf-8', 'base64'], description: 'How `content` is encoded. Default "utf-8".' },
      version: VERSION,
    }, ['path', 'content']),
    description: 'Create a file, or replace a whole file. write_file replaces the entire file with `content`, so to change ' +
      'part of an existing text file use edit_file instead: rewriting it here means resending every line, and any ' +
      'line left out or changed by mistake is lost. Use write_file for new files, complete rewrites and binary ' +
      'files (set `encoding` to "base64"). Pass `version` from read_file to refuse the write if the file changed ' +
      'since; without it the last write wins. Up to 10 MB. Returns the new `version`. For a csvmax app (*.app.html), ' +
      'follow csvmax_apps_guide.' },
  { name: 'file_history', read: true, history: true, annotations: READ,
    inputSchema: schema({ path: PATH, version: str("A version id from the list, to read that version's contents.") }, ['path']),
    description: 'List the earlier versions this server keeps of a text file, newest first: each with its `id`, `time` (when that ' +
      'version was written), `replaced` (when it was replaced or deleted), `size`, and the `source` (mcp or rest) and `key` ' +
      "name that wrote it. Works for a deleted file too. Pass `version` (an id) to get that version's full text instead. " +
      'Versions are kept for 30 days, at most 20 per file; every MCP write keeps one of the file it replaces, so ' +
      'restore_version can undo a bad write or edit.' },
  { name: 'restore_version', history: true, annotations: { destructiveHint: true, idempotentHint: false },
    inputSchema: schema({ path: PATH, version: str('The version id to restore, from file_history.') }, ['path', 'version']),
    description: 'Restore an earlier version of a file (an id from file_history), replacing its current contents; a deleted file ' +
      'comes back. The current contents are kept as a version first, so a restore can itself be undone.' },
  { name: 'delete_file', annotations: { destructiveHint: true },
    inputSchema: schema({ path: TARGET, paths: { type: 'array', items: TARGET, maxItems: MAX_OPERATIONS, description: 'Several paths, deleted in order.' } }),
    description: 'Delete a file, or every file under a folder path ending in "/". Pass `path` for one, or ' +
      '`paths` for up to 1000 at once. Everything is checked first; if any path is missing or ' +
      'invalid, nothing is deleted and the error says which.' },
  { name: 'rename_file', annotations: { destructiveHint: true },
    inputSchema: schema({ ...RENAME, renames: { type: 'array', items: schema(RENAME, ['from', 'to']), maxItems: MAX_OPERATIONS, description: 'Several renames, run in order.' } }),
    description: 'Rename or move a file, or a whole folder (paths ending in "/"). Pass `from` and `to` for ' +
      'one, or `renames` for up to 1000 run in order. Fails with the list of conflicts if a ' +
      'target exists, unless `overwrite` is true. Everything is checked first; if any check ' +
      'fails, nothing moves.' },
]

const bytesOf = async (body) => (body instanceof Uint8Array ? body : new Uint8Array(await new Response(body).arrayBuffer()))
const base64 = (bytes) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', bmp: 'image/bmp', pdf: 'application/pdf' }
const typeOf = (key) => TYPES[key.split('.').pop().toLowerCase()] ?? 'application/octet-stream'

/** Answer one MCP request. ctx: what api.js gives (store, checked, followLinks, binary, publicState, links, appsGuide); who: the key's { access }. */
export async function handleMcp(request, who, { store, checked, followLinks, binary, publicState, links, appsGuide }) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const out = (id, body) => Response.json({ jsonrpc: '2.0', id, ...body }, { headers: { 'Cache-Control': 'no-store' } })
  const fail = (id, code, message) => out(id ?? null, { error: { code, message } })
  let msg
  try {
    msg = JSON.parse(await request.text())
  } catch {
    return fail(null, -32700, 'Parse error')
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string')
    return fail(msg?.id, -32600, 'Invalid request (one JSON-RPC 2.0 message per request)')
  // A notification (initialized, cancelled…) has no id and gets no answer.
  if (msg.id === undefined) return new Response(null, { status: 202 })

  const writable = who.access === 'read-write'
  // Who writes, for the history: this key's name, through MCP.
  const by = { source: 'mcp', key: who.key }
  const tools = TOOLS.filter((t) => (t.read || writable) && (!t.history || store.history) && (!t.links || links) && (!t.guide || appsGuide))
  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion
      return out(msg.id, {
        result: {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'csvmax', version: '1' },
          instructions: `${INSTRUCTIONS}${writable ? '' : '\nThis key is read-only.'}`,
        },
      })
    }
    case 'ping':
      return out(msg.id, { result: {} })
    case 'tools/list':
      return out(msg.id, { result: { tools: tools.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })) } })
    case 'tools/call': {
      const { name, arguments: args = {} } = msg.params ?? {}
      if (!tools.some((t) => t.name === name))
        return fail(msg.id, -32602, TOOLS.some((t) => t.name === name) ? `${name} isn't available with this key` : `Unknown tool: ${name}`)
      try {
        const r = await call(name, args ?? {})
        return out(msg.id, { result: typeof r === 'string' ? { content: [{ type: 'text', text: r }] } : r })
      } catch (e) {
        // Refused (this server), FileError (status) and QueryError (none) from server/sql/ are the agent's to read.
        const known = e instanceof Refused || ['FileError', 'QueryError'].includes(e?.constructor?.name)
        if (!known) console.error(e)
        return out(msg.id, { result: { isError: true, content: [{ type: 'text', text: known ? e.message : 'Server error' }] } })
      }
    }
    default:
      return fail(msg.id, -32601, `Method not found: ${msg.method}`)
  }

  // A path as given: one leading "/" dropped, then what the API refuses (checked). A folder keeps its trailing "/".
  async function keyOf(value, { folder = false } = {}) {
    if (typeof value !== 'string' || !value.trim()) throw new Refused(400, `Invalid path: ${JSON.stringify(value)}`)
    const key = value.trim().replace(/^\//, '')
    const isFolder = key.endsWith('/')
    if (isFolder && !folder) throw new Refused(400, `${key} is a folder; give a file path`)
    await checked(isFolder ? key.slice(0, -1) : key)
    return key
  }
  function readOnly() {
    if (!writable) throw new Refused(403, 'This key is read-only')
  }
  async function file(key) {
    const f = await store.get(key)
    if (!f) throw new Refused(404, `No such object: ${key}`)
    return { ...f, bytes: await bytesOf(f.body) }
  }
  function versionNote(key, v) {
    return `version: ${v} (pass it as \`version\` to edit_file or write_file to refuse the change if ${key} has changed since)`
  }
  function stale(key, version, now) {
    return new Refused(409, `${key} has changed since version ${version}${now ? ` (it is at ${now} now)` : ' (it is gone)'}; nothing was written. Read it again.`)
  }
  // Written only over version (an ETag) when one is given: the store refuses it atomically if the file changed.
  async function write(key, bytes, version) {
    if (!bytes.length) throw new Refused(400, 'Content is empty')
    const max = /\.base\.enc$/i.test(key) ? MAX_ENC : MAX
    if (bytes.length > max) throw new Refused(413, `Content exceeds ${max} bytes`)
    if (!binary && !isText(bytes)) throw new Refused(403, 'This server only accepts text files')
    if (version !== undefined && !(await store.get(key))) throw stale(key, version, null)
    const info = await store.put(key, bytes, { by, ...(version !== undefined && { expect: version }) })
    if (!info) throw stale(key, version, (await store.get(key))?.etag)
    return JSON.stringify({ key: info.key, size: info.size, uploaded: info.uploaded, version: info.etag })
  }
  function sampleRows(n) {
    if (n !== undefined && !(Number.isInteger(n) && n >= 0 && n <= MAX_SAMPLE_ROWS)) throw new Refused(400, `"sampleRows" must be a whole number from 0 to ${MAX_SAMPLE_ROWS}`)
    return n ?? 0
  }
  async function tableMeta(key, rows) {
    const tables = await import('./sql/tables.js')
    if (!tables.isTableFile(key)) {
      if (/\.base\.enc$/i.test(key)) throw new Refused(400, `${key} is an encrypted csvmax base: its tables are encrypted in the csvmax app and this server can’t read them. Use base_metadata for its name and icon.`)
      throw new Refused(400, `${key} isn’t a .csv or .csvy file${/\.base\.ya?ml$/i.test(key) ? '; use base_metadata for a base file' : ''}`)
    }
    const f = await file(key)
    if (f.bytes.length > META_MAX) throw new Refused(413, `${key} is ${f.bytes.length} bytes; table metadata reads files up to ${META_MAX}.`)
    if (!isText(f.bytes)) throw new Refused(400, `${key} isn’t a text file, so it can’t be read as CSV.`)
    return { path: key, size: f.bytes.length, version: f.etag, ...tables.describeTable(key, new TextDecoder().decode(f.bytes), rows) }
  }
  // Every delete or rename is checked first against the listing, earlier ones applied, and runs only if all pass.
  async function operations(single, list) {
    readOnly()
    if ((single === undefined) === (list === undefined)) throw new Refused(400, 'Pass either a single file or folder, or a list, but not both')
    const ops = list ?? [single]
    if (ops.length > MAX_OPERATIONS) throw new Refused(400, `At most ${MAX_OPERATIONS} operations`)
    const keys = new Set((await store.list()).map((f) => f.key))
    const failures = []
    const plan = []
    for (const [index, op] of ops.entries()) {
      try {
        if (op.op === 'delete') {
          const key = await keyOf(op.path, { folder: true })
          const hit = key.endsWith('/') ? [...keys].filter((k) => k.startsWith(key)) : keys.has(key) ? [key] : []
          if (!hit.length) throw new Refused(404, `No such object: ${key}`)
          for (const k of hit) keys.delete(k)
          plan.push({ op: 'delete', path: key, files: hit })
        } else {
          const from = await keyOf(op.from, { folder: true })
          const to = await keyOf(op.to, { folder: true })
          if (from.endsWith('/') !== to.endsWith('/')) throw new Refused(400, 'Both paths end in "/" to move a folder, or neither does')
          if (from === to) throw new Refused(400, 'from and to are the same')
          if (from.endsWith('/') && to.startsWith(from)) throw new Refused(400, `Can't move ${from} into itself`)
          const hit = from.endsWith('/') ? [...keys].filter((k) => k.startsWith(from)) : keys.has(from) ? [from] : []
          if (!hit.length) throw new Refused(404, `No such object: ${from}`)
          const pairs = hit.map((k) => [k, to + k.slice(from.length)])
          const conflicts = pairs.filter(([, t]) => keys.has(t) && !hit.includes(t)).map(([, t]) => t)
          if (conflicts.length && op.overwrite !== true) throw new Refused(409, `Target exists: ${conflicts.join(', ')} (set overwrite to replace)`, { conflicts })
          for (const [k] of pairs) keys.delete(k)
          for (const [, t] of pairs) keys.add(t)
          plan.push({ op: 'rename', from, to, pairs })
        }
      } catch (e) {
        if (!(e instanceof Refused)) throw e
        failures.push({ index, op: op.op, ...(op.op === 'delete' ? { path: op.path } : { from: op.from, to: op.to }), status: e.status, error: e.message })
      }
    }
    if (failures.length) {
      const body = list ? { error: `${failures.length} operation(s) failed their checks; nothing was run`, failures } : (({ index, ...rest }) => rest)(failures[0])
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(body) }] }
    }
    // R2 has no transactions (nor does Highland's): a storage failure partway stops the run, and the results say
    // exactly what was and wasn't done, as Highland's batchResponse does.
    const results = []
    let failed = false
    for (const p of plan) {
      const done = []
      try {
        if (p.op === 'delete') {
          for (const k of p.files) {
            await store.remove(k)
            await followLinks(k, null)
            done.push(k)
          }
          if (p.path.endsWith('/')) await followLinks(p.path, null)
          results.push({ op: 'delete', path: p.path, status: 200, deleted: p.files.length })
        } else {
          for (const [k, t] of p.pairs) {
            await store.move(k, t, by)
            await followLinks(k, t)
            done.push(k)
          }
          if (p.from.endsWith('/')) await followLinks(p.from, p.to)
          results.push({ op: 'rename', from: p.from, to: p.to, status: 200, moved: p.pairs.length })
        }
      } catch (e) {
        console.error(e)
        const what = p.op === 'delete' ? { path: p.path, deleted: done } : { from: p.from, to: p.to, moved: done }
        results.push({ op: p.op, ...what, status: 500, error: `Storage failed partway: ${done.length} of ${(p.files ?? p.pairs).length} done` })
        failed = true
        break
      }
    }
    if (failed) {
      const body = list ? { error: 'An operation failed partway; see results', results } : results[0]
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(body) }] }
    }
    return JSON.stringify(list ? { results } : results[0])
  }

  async function call(name, args) {
    if (name === 'csvmax_apps_guide') return `${(await appsGuide()).trimEnd()}\n\n${APPS_GUIDE_FOOTER}`
    if (name === 'list_files') {
      const all = links ? await links() : {}
      const via = (key) => Object.keys(all).filter((k) => k.endsWith('/') && k !== key && key.startsWith(k)).sort((a, b) => b.length - a.length)[0]
      const files = (await store.list()).map((f) => {
        const v = via(f.key)
        return { key: f.key, size: f.size, uploaded: f.uploaded, ...((all[f.key] || v) && { public: true }), ...(v && { via: v }), ...(f.thumb && { thumb: true }) }
      })
      const folders = Object.keys(all).filter((k) => k.endsWith('/')).map((key) => ({ key, public: true, ...(via(key) && { via: via(key) }) }))
      return JSON.stringify([...files, ...folders].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)))
    }
    if (name === 'read_file') {
      const key = await keyOf(args.path)
      if (args.thumbnail) {
        if (!/\.(png|jpe?g|webp|avif|gif|bmp)$/i.test(key)) return `${key} has no thumbnail: only png, jpg, jpeg, webp, avif, gif and bmp files get them. Read it without "thumbnail".`
        if (!(await store.get(key))) throw new Refused(404, `No such object: ${key}`)
        const t = store.thumb && (await store.thumb(key))
        if (!t) return `${key} has no thumbnail yet. Read it without "thumbnail" to get the full image.`
        return { content: [{ type: 'image', data: base64(await bytesOf(t.body)), mimeType: t.type ?? 'image/webp' }] }
      }
      const f = await file(key)
      if (f.bytes.length > MAX) throw new Refused(413, `${key} is ${f.bytes.length} bytes; MCP reads are capped at ${MAX}. Use the HTTP API.`)
      const version = { type: 'text', text: versionNote(key, f.etag) }
      if (isText(f.bytes)) return { content: [{ type: 'text', text: new TextDecoder().decode(f.bytes) }, version] }
      const mimeType = (f.type ?? typeOf(key)).split(';')[0]
      const data = base64(f.bytes)
      if (mimeType.startsWith('image/')) return { content: [{ type: 'image', data, mimeType }, version] }
      return {
        content: [
          { type: 'text', text: `${key} is a non-text file (${mimeType}, ${f.bytes.length} bytes); its contents follow as base64.` },
          { type: 'resource', resource: { uri: `csvmax:///${encodeURI(key)}`, mimeType, blob: data } },
          version,
        ],
      }
    }
    if (name === 'sql_query') {
      const sql = await import('./sql/index.js')
      // A path the API would refuse, a binary or a file over SQL_MAX is an error; a missing file is null (404).
      const readText = async (path) => {
        const key = await keyOf(path)
        const f = await store.get(key)
        if (!f) return null
        const bytes = await bytesOf(f.body)
        if (bytes.length > SQL_MAX) throw new Refused(413, `${key} is ${bytes.length} bytes; sql_query reads files up to ${SQL_MAX}`)
        if (!isText(bytes)) throw new Refused(400, `${key} isn’t a text file, so it can’t be read as CSV`)
        return new TextDecoder().decode(bytes)
      }
      return sql.forAgent(await sql.execute(readText, { file: args.file, query: args.query, report: args.report }))
    }
    if (name === 'table_metadata') return JSON.stringify(await tableMeta(await keyOf(args.path), sampleRows(args.sampleRows)))
    if (name === 'base_metadata') {
      const key = await keyOf(args.path)
      const rows = sampleRows(args.sampleRows)
      if (/\.base\.enc$/i.test(key)) {
        const f = await file(key)
        const head = encEntry({}, f.bytes)
        if (head.error) throw new Refused(422, `Couldn’t read ${key}: ${head.error}`)
        return JSON.stringify({ path: key, size: f.bytes.length, version: f.etag, encrypted: true, ...head, note: ENCRYPTED_APPS_NOTE })
      }
      if (!/\.base\.ya?ml$/i.test(key)) throw new Refused(400, `${key} isn’t a base file (*.base.yaml or *.base.enc)${/\.csvy?$/i.test(key) ? '; use table_metadata for a table file' : ''}`)
      const f = await file(key)
      if (f.bytes.length > BASE_MAX) throw new Refused(413, `${key} is ${f.bytes.length} bytes; base files are read up to ${BASE_MAX}.`)
      if (!isText(f.bytes)) throw new Refused(400, `${key} isn’t a text file, so it can’t be read as YAML.`)
      const { load } = await import('js-yaml')
      let doc
      try {
        doc = load(new TextDecoder().decode(f.bytes))
      } catch (e) {
        throw new Refused(422, `Couldn’t read ${key}: ${e.reason ?? e.message}`)
      }
      if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Refused(422, `Couldn’t read ${key}: it isn’t a YAML mapping`)
      const { tables: listed, ...base } = doc
      const tables = []
      // One at a time, so at most one table's text is in memory.
      for (const entry of Array.isArray(listed) ? listed : []) {
        const given = typeof entry === 'string' ? entry : typeof entry?.path === 'string' ? entry.path : ''
        const path = given.trim().replace(/^\/+|\/+$/g, '')
        const named = typeof entry?.name === 'string' ? entry.name.trim() : ''
        const name = named || path.split('/').at(-1).replace(/\.csvy?$/i, '')
        try {
          if (!path) throw new Refused(400, 'The entry has no path')
          tables.push({ name, ...(await tableMeta(await keyOf(path), rows)) })
        } catch (e) {
          tables.push({ name, path, error: e.message })
        }
      }
      return JSON.stringify({ path: key, size: f.bytes.length, version: f.etag, base, tables })
    }
    if (name === 'public_link') {
      if (args.public !== undefined) readOnly()
      if (args.public !== undefined && typeof args.public !== 'boolean') throw new Refused(400, '"public" has to be true or false')
      return JSON.stringify(await publicState(await keyOf(args.path, { folder: true }), args.public))
    }
    if (name === 'edit_file') {
      readOnly()
      const key = await keyOf(args.path)
      const edits = args.edits
      if (!Array.isArray(edits) || !edits.length || !edits.every((e) => typeof e?.old === 'string' && typeof e?.new === 'string'))
        throw new Refused(400, '"edits" has to be a list of {old, new}')
      const f = await file(key)
      if (!isText(f.bytes)) throw new Refused(400, `${key} isn't a text file; edit_file changes text files only. Use write_file (with "encoding": "base64" for binary content).`)
      if (args.version !== undefined && args.version !== f.etag) throw stale(key, args.version, f.etag)
      let text = new TextDecoder().decode(f.bytes)
      const quote = (t) => JSON.stringify(t.length > 120 ? t.slice(0, 120) + '…' : t)
      edits.forEach((edit, i) => {
        const which = edits.length > 1 ? `Edit ${i + 1} of ${edits.length}` : 'The edit'
        if (!edit.old) throw new Refused(400, `${which} has an empty \`old\`; nothing was written. Give the exact text to replace.`)
        const at = text.indexOf(edit.old)
        let count = 0
        for (let j = at; j !== -1; j = text.indexOf(edit.old, j + 1)) count++
        const after = i ? ' (after the edits before it)' : ''
        if (!count) throw new Refused(400, `${which} failed: its \`old\` text ${quote(edit.old)} was not found in ${key}${after}. Nothing was written. \`old\` must match the file exactly, including spaces, tabs and line breaks; read the file again and copy the text.`)
        if (count > 1) throw new Refused(400, `${which} failed: its \`old\` text ${quote(edit.old)} was found ${count} times in ${key}${after}. Nothing was written. Include more of the surrounding text in \`old\` so it matches exactly once.`)
        text = text.slice(0, at) + edit.new + text.slice(at + edit.old.length)
      })
      const bytes = new TextEncoder().encode(text)
      if (!bytes.length) throw new Refused(400, `The edits would leave ${key} empty, and the server can't keep an empty file; nothing was written. Use delete_file to delete it.`)
      // Written only over the version read here, so a write that lands in between is refused, not lost.
      const result = JSON.parse(await write(key, bytes, f.etag))
      return JSON.stringify({ ...result, edits: edits.length })
    }
    if (name === 'write_file') {
      readOnly()
      const key = await keyOf(args.path)
      if (typeof args.content !== 'string') throw new Refused(400, '"content" has to be text')
      let bytes
      if (args.encoding === 'base64') {
        try {
          bytes = Uint8Array.from(atob(args.content.replace(/\s+/g, '')), (c) => c.charCodeAt(0))
        } catch {
          throw new Refused(400, 'content is not valid base64')
        }
      } else bytes = new TextEncoder().encode(args.content)
      return write(key, bytes, args.version)
    }
    if (name === 'file_history') {
      const key = await keyOf(args.path)
      if (args.version === undefined) {
        // Highland's listVersions shape: { path, deleted?, versions: [{ id, time, replaced, size, source, key }] }.
        const versions = (await store.history(key)).map((v) => ({ id: v.version, time: v.uploaded, replaced: v.replaced, size: v.size, source: v.source, key: v.key }))
        if (!versions.length && !(await store.get(key))) throw new Refused(404, `No such object, and no history: ${key}`)
        return JSON.stringify({ path: key, ...(!(await store.get(key)) && { deleted: true }), versions })
      }
      const v = await store.version(key, String(args.version))
      if (!v) throw new Refused(404, `No version ${args.version} of ${key}`)
      const bytes = await bytesOf(v.body)
      if (!isText(bytes)) throw new Refused(415, 'That version isn’t text')
      return new TextDecoder().decode(bytes)
    }
    if (name === 'restore_version') {
      readOnly()
      const key = await keyOf(args.path)
      const info = await store.restore(key, String(args.version ?? ''), by)
      if (!info) throw new Refused(404, `No version ${args.version} of ${key}`)
      return JSON.stringify({ key: info.key, size: info.size, uploaded: info.uploaded, version: info.etag, restored: args.version })
    }
    if (name === 'delete_file')
      return operations(args.path === undefined ? undefined : { op: 'delete', path: args.path }, args.paths?.map((path) => ({ op: 'delete', path })))
    if (name === 'rename_file')
      return operations(
        args.from === undefined && args.to === undefined ? undefined : { op: 'rename', from: args.from, to: args.to, overwrite: args.overwrite },
        args.renames?.map((r) => ({ op: 'rename', ...r })),
      )
  }
}
