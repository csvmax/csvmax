// A local stand-in for a "Connect to your server" file server, for development and testing.
// Follows the API in README's Connect to your server section; files live in memory.
//
//   node scripts/mock-server.mjs [port]      (default 8787)
//   TOKEN=secret  the bearer token it takes (default: test-token)
//   NO_CORS=1     answer without CORS headers, to see how the app reports a CORS failure
import { createServer } from 'node:http'

const port = Number(process.argv[2] ?? process.env.PORT ?? 8787)
const token = process.env.TOKEN ?? 'test-token'
const cors = !process.env.NO_CORS
const MAX = 10 * 1024 * 1024
const files = new Map() // key → { body: Buffer, uploaded }

const info = (key) => ({ key, size: files.get(key).body.length, uploaded: files.get(key).uploaded })

function send(res, status, body, type = 'application/json') {
  if (cors) {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  }
  res.writeHead(status, { 'Content-Type': type })
  res.end(type === 'application/json' ? JSON.stringify(body) : body)
}
const fail = (res, status, error) => send(res, status, { error })

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, '', 'text/plain')
  if (req.headers.authorization !== `Bearer ${token}`) return fail(res, 401, 'unauthorized')
  const key = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1))
  if (key === 'mcp' || key.startsWith('mcp/')) return fail(res, 400, 'mcp is reserved')

  if (req.method === 'GET') {
    if (!key) {
      const list = [...files.keys()].sort().map(info)
      return send(res, 200, { count: list.length, files: list })
    }
    if (!files.has(key)) return fail(res, 404, 'not found')
    return send(res, 200, files.get(key).body, 'text/plain; charset=utf-8')
  }

  if (req.method === 'POST') {
    if (!key || key.endsWith('/')) return fail(res, 400, 'missing key')
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX) return fail(res, 413, 'file too large (max 10 MB)')
      chunks.push(chunk)
    }
    const body = Buffer.concat(chunks)
    if (!body.length) return fail(res, 400, 'empty body')
    let text
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(body)
    } catch {
      return fail(res, 415, 'only UTF-8 text is accepted')
    }
    if (text.includes('\0')) return fail(res, 415, 'only UTF-8 text is accepted')
    files.set(key, { body, uploaded: new Date().toISOString() })
    return send(res, 200, info(key))
  }

  fail(res, 405, 'method not allowed')
}).listen(port, () => console.log(`mock file server on http://localhost:${port} (token ${token}${cors ? '' : ', no CORS'})`))
