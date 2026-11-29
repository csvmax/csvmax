// The file server as an MCP server (Streamable HTTP, stateless): POST <api>/mcp with JSON-RPC, the same bearer keys as
// the rest of the API (api.js routes it there when created with mcp: true). Each request is answered with one JSON
// response; there are no sessions and no server-sent events (GET is a 405, as the spec allows). Tools work on the same
// store as the API: a read-only key gets only the reading tools. Files are text here: a binary file reads as an error.
import { Refused, isText, MAX, MAX_ENC } from './api.js'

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
      return out(msg.id, { result: { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) } })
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
