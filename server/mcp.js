// The file server as an MCP server (Streamable HTTP, stateless): POST <api>/mcp with JSON-RPC, the same bearer keys as
// the rest of the API (api.js routes it there when created with mcp: true). Each request is answered with one JSON
// response; there are no sessions and no server-sent events (GET is a 405, as the spec allows). Tools work on the same
// store as the API: a read-only key gets only the reading tools. Files are text here: a binary file reads as an error.
import { Refused, isText, MAX, MAX_ENC } from './api.js'

// sql_query is Highland's csvmax module (server/sql/, AlaSQL with its generated code run through noeval.js, since Workers
// can't make code from strings), loaded on the tool's first call so other requests don't pay for it.
const SQL_MAX = 5 * 1024 * 1024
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

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05']
const INSTRUCTIONS = `Files of a csvmax workspace (csvmax.com): CSV tables, CSVY (CSV with YAML front matter between --- lines that keeps
column types and views: change it with care), *.base.yaml bases listing tables that open together, *.app.html apps, Markdown
and images. Paths are relative, such as data/books.csvy. Writes replace the whole file: read it first, and prefer
edit_file for small changes. Someone may have the file open in csvmax: it notices your change and reloads.`

const str = (description) => ({ type: 'string', description })
const TOOLS = [
  { name: 'list_files', read: true, description: 'List the files, with size and last change. Optionally only those under a folder.',
    inputSchema: { type: 'object', properties: { folder: str('Only files under this folder, such as data') } } },
  { name: 'read_file', read: true, description: 'Read a text file (CSV, CSVY, YAML, Markdown, HTML…) as it is stored.',
    inputSchema: { type: 'object', properties: { path: str('The file, such as data/books.csvy') }, required: ['path'] } },
  { name: 'write_file', description: 'Create a file, or replace one with new content (the whole file).',
    inputSchema: { type: 'object', properties: { path: str('The file'), content: str('Its whole new content') }, required: ['path', 'content'] } },
  { name: 'edit_file', description: 'Replace exact text in a file: old_text has to appear exactly once, unless replace_all.',
    inputSchema: { type: 'object', properties: { path: str('The file'), old_text: str('Text to find, exactly as in the file'), new_text: str('What it becomes'), replace_all: { type: 'boolean', description: 'Replace every occurrence' } }, required: ['path', 'old_text', 'new_text'] } },
  { name: 'move_file', description: 'Rename or move a file. Fails when the target exists, unless overwrite.',
    inputSchema: { type: 'object', properties: { path: str('The file'), to: str('Its new path'), overwrite: { type: 'boolean' } }, required: ['path', 'to'] } },
  { name: 'delete_file', description: 'Delete a file.',
    inputSchema: { type: 'object', properties: { path: str('The file') }, required: ['path'] } },
  { name: 'sql_query', read: true, description: SQL_QUERY,
    inputSchema: { type: 'object', properties: {
      file: str('The main CSV or CSVY file, such as books.csvy. In the query it is the table `data`.'),
      query: str('A SELECT query, such as SELECT * FROM data WHERE [Unit price] > 10. Leave out with `report`.'),
      report: str("The title of one of the CSVY file's saved reports, to run its query instead of `query`."),
    }, required: ['file'] }, annotations: { readOnlyHint: true } },
  { name: 'file_history', read: true, history: true, description: 'List the earlier versions of a file the server kept (newest first).',
    inputSchema: { type: 'object', properties: { path: str('The file') }, required: ['path'] } },
  { name: 'read_version', read: true, history: true, description: 'Read an earlier version of a file, by its version from file_history.',
    inputSchema: { type: 'object', properties: { path: str('The file'), version: str('A version from file_history') }, required: ['path', 'version'] } },
  { name: 'restore_version', history: true, description: 'Put an earlier version back as the file (the current one is kept in its history).',
    inputSchema: { type: 'object', properties: { path: str('The file'), version: str('A version from file_history') }, required: ['path', 'version'] } },
]

/** Answer one MCP request. ctx: { store, checked(key), followLinks(from, to), binary }; who: the key's { access }. */
export async function handleMcp(request, who, { store, checked, followLinks }) {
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
  const tools = TOOLS.filter((t) => (t.read || writable) && (!t.history || store.history))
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
      return out(msg.id, { result: { tools: tools.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, ...(annotations && { annotations }) })) } })
    case 'tools/call': {
      const { name, arguments: args = {} } = msg.params ?? {}
      if (!tools.some((t) => t.name === name))
        return fail(msg.id, -32602, TOOLS.some((t) => t.name === name) ? `${name} isn't available with this key` : `Unknown tool: ${name}`)
      try {
        return out(msg.id, { result: { content: [{ type: 'text', text: await call(name, args) }] } })
      } catch (e) {
        if (!(e instanceof Refused)) console.error(e)
        return out(msg.id, { result: { isError: true, content: [{ type: 'text', text: e instanceof Refused ? e.message : 'Server error' }] } })
      }
    }
    default:
      return fail(msg.id, -32601, `Method not found: ${msg.method}`)
  }

  // A path as given: no slashes around it, then what the API refuses (checked).
  async function pathOf(value, what = 'path') {
    if (typeof value !== 'string' || !value.trim()) throw new Refused(400, `"${what}" has to be a file path`)
    const key = value.trim().replace(/^\/+|\/+$/g, '')
    await checked(key)
    return key
  }
  async function text(key) {
    const file = await store.get(key)
    if (!file) throw new Refused(404, `No file ${key}`)
    const bytes = file.body instanceof Uint8Array ? file.body : new Uint8Array(await new Response(file.body).arrayBuffer())
    if (!isText(bytes)) throw new Refused(415, `${key} isn't a text file (${bytes.length} bytes)`)
    return new TextDecoder().decode(bytes)
  }
  async function write(key, content) {
    if (typeof content !== 'string') throw new Refused(400, '"content" has to be text')
    const bytes = new TextEncoder().encode(content)
    if (!bytes.length) throw new Refused(400, 'The server can’t keep an empty file')
    const max = /\.base\.enc$/i.test(key) ? MAX_ENC : MAX
    if (bytes.length > max) throw new Refused(413, `File over ${max / 1024 / 1024} MB`)
    const info = await store.put(key, bytes)
    return `Saved ${info.key} (${info.size} bytes)`
  }

  async function call(name, args) {
    if (name === 'list_files') {
      const folder = typeof args.folder === 'string' ? args.folder.trim().replace(/^\/+|\/+$/g, '') : ''
      const files = (await store.list()).filter((f) => !folder || f.key.startsWith(`${folder}/`)).sort((a, b) => (a.key < b.key ? -1 : 1))
      return files.length ? files.map((f) => `${f.key}\t${f.size} bytes\t${f.uploaded}`).join('\n') : folder ? `No files under ${folder}` : 'No files yet'
    }
    if (name === 'read_file') return text(await pathOf(args.path))
    if (name === 'write_file') return write(await pathOf(args.path), args.content)
    if (name === 'edit_file') {
      const key = await pathOf(args.path)
      if (typeof args.old_text !== 'string' || !args.old_text) throw new Refused(400, '"old_text" has to be the text to replace')
      if (typeof args.new_text !== 'string') throw new Refused(400, '"new_text" has to be text')
      const before = await text(key)
      const count = before.split(args.old_text).length - 1
      if (!count) throw new Refused(400, `old_text isn't in ${key}: read the file and copy the text exactly`)
      if (count > 1 && !args.replace_all) throw new Refused(400, `old_text is in ${key} ${count} times: give more of it, or set replace_all`)
      await write(key, before.split(args.old_text).join(args.new_text))
      return `Replaced ${count === 1 ? 'it' : `${count} occurrences`} in ${key}`
    }
    if (name === 'move_file') {
      const key = await pathOf(args.path)
      const to = await pathOf(args.to, 'to')
      if (key === to) throw new Refused(400, 'The file is there already')
      if (!(await store.get(key))) throw new Refused(404, `No file ${key}`)
      if (args.overwrite !== true && (await store.taken(to, key))) throw new Refused(409, `${to} exists already: set overwrite to replace it`)
      await store.move(key, to)
      await followLinks(key, to)
      return `Moved ${key} to ${to}`
    }
    if (name === 'delete_file') {
      const key = await pathOf(args.path)
      if (!(await store.get(key))) throw new Refused(404, `No file ${key}`)
      await store.remove(key)
      await followLinks(key, null)
      return `Deleted ${key}`
    }
    if (name === 'sql_query') {
      const sql = await import('./sql/index.js')
      // A path the API would refuse, a binary or a file over SQL_MAX is an error; a missing file is null (404).
      const readText = async (path) => {
        const key = await pathOf(path, 'file')
        const file = await store.get(key)
        if (!file) return null
        const bytes = file.body instanceof Uint8Array ? file.body : new Uint8Array(await new Response(file.body).arrayBuffer())
        if (bytes.length > SQL_MAX) throw new Refused(413, `${key} is ${bytes.length} bytes; sql_query reads files up to ${SQL_MAX}`)
        if (!isText(bytes)) throw new Refused(400, `${key} isn’t a text file, so it can’t be read as CSV`)
        return new TextDecoder().decode(bytes)
      }
      try {
        return sql.forAgent(await sql.execute(readText, { file: args.file, query: args.query, report: args.report }))
      } catch (e) {
        if (e instanceof sql.FileError) throw new Refused(e.status, e.message)
        if (e instanceof sql.QueryError) throw new Refused(400, e.message)
        throw e
      }
    }
    if (name === 'file_history') {
      const key = await pathOf(args.path)
      const versions = await store.history(key)
      return versions.length ? versions.map((v) => `${v.version}\t${v.size} bytes`).join('\n') : `No earlier versions of ${key}`
    }
    if (name === 'read_version') {
      const key = await pathOf(args.path)
      const file = await store.version(key, String(args.version ?? ''))
      if (!file) throw new Refused(404, `No version ${args.version} of ${key}`)
      const bytes = file.body instanceof Uint8Array ? file.body : new Uint8Array(await new Response(file.body).arrayBuffer())
      if (!isText(bytes)) throw new Refused(415, 'That version isn’t text')
      return new TextDecoder().decode(bytes)
    }
    if (name === 'restore_version') {
      const key = await pathOf(args.path)
      const info = await store.restore(key, String(args.version ?? ''))
      if (!info) throw new Refused(404, `No version ${args.version} of ${key}`)
      return `Restored ${key} to ${args.version}`
    }
  }
}
