// A local stand-in for a "Connect to your server" file server, for development and testing: the same API as the
// Cloudflare Worker and npx csvmax (server/api.js), with the files in memory (server/memory.js).
//
//   node scripts/mock-server.mjs [port]      (default 8787)
//   TOKEN=secret      the read-write key of the space "test" (default: test-token)
//   READ_ONLY_TOKEN=  a read-only key of the same space (default: read-only-token)
//   ADMIN_TOKEN=      the admin key of "test", which manages named keys as the Worker's does (default: admin-token)
//   DEMO_TOKEN=       the read-only key of a second space, "demo", as csvmax's demo (default: demo-token)
//   NO_CORS=1         answer without CORS headers, to see how the app reports a CORS failure
//   BINARY=0          text only, as a Highland space with its binary module off: other bytes are refused (403)
//   SEED=dir          start "test" with the files under dir (keys are their paths in it)
//   DEMO_SEED=dir     the same for "demo"
//   LOG=1             print each request (method, path, space), to see what writes
//   BASES=0           GET /?bases is a 404, as Highland's with its csvmax module off
//   THUMB_FAIL=regex  keys listed with "thumb": true whose ?thumb is a 404 anyway, as when an image changes between
//                     Highland's list and the request
// Thumbnails, as Highland's thumbnails module has them: a seed's .thumbs/<key> is <key>'s thumbnail, GET /<key>?thumb
// sends it (404 when there is none) and GET / lists <key> with "thumb": true. A write, move or delete of <key> drops it.
// Public links are served at /p/<id>/… (a Markdown file's page at /p-md/<id>/…), as on the Worker.
import { createServer } from 'node:http'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { createApi } from '../server/api.js'
import { memoryStore } from '../server/memory.js'
import { toRequest, send } from '../server/node.js'

const port = Number(process.argv[2] ?? process.env.PORT ?? 8787)
const env = process.env
const log = !!env.LOG
const thumbFail = env.THUMB_FAIL ? new RegExp(env.THUMB_FAIL) : null

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
/** A space's store, with the files (and thumbnails) under dir. */
function seeded(dir) {
  const files = new Map()
  const thumbs = new Map()
  if (dir)
    for (const path of walk(dir)) {
      const key = relative(dir, path).split('\\').join('/')
      const body = new Uint8Array(readFileSync(path))
      if (key.startsWith('.thumbs/')) thumbs.set(key.slice('.thumbs/'.length), body)
      else files.set(key, { body, uploaded: new Date().toISOString() })
    }
  return memoryStore({ files, thumbs, thumbFail })
}

const appsGuide = async () => readFileSync(new URL('../public/apps-guide.md', import.meta.url), 'utf8')
const options = { appsGuide, mcp: true, sql: true, binary: env.BINARY !== '0', bases: env.BASES !== '0', cors: !env.NO_CORS, publicBase: () => `http://localhost:${port}/p` }
const test = seeded(env.SEED)
const demo = seeded(env.DEMO_SEED)
const spaces = {
  test: createApi({
    ...options,
    store: test,
    space: 'test',
    adminToken: env.ADMIN_TOKEN ?? 'admin-token',
    tokens: new Map([
      [env.TOKEN ?? 'test-token', { key: 'main', access: 'read-write' }],
      [env.READ_ONLY_TOKEN ?? 'read-only-token', { key: 'reader', access: 'read-only' }],
    ]),
  }),
  demo: createApi({ ...options, store: demo, space: 'demo', tokens: new Map([[env.DEMO_TOKEN ?? 'demo-token', { key: 'demo', access: 'read-only' }]]) }),
}
const demoToken = env.DEMO_TOKEN ?? 'demo-token'

createServer(async (req, res) => {
  const token = req.headers.authorization?.replace(/^Bearer /, '')
  const space = token === demoToken ? 'demo' : 'test'
  if (log) console.log(`${req.method} ${req.url} (${token ? space : 'no key'})`)
  const request = toRequest(req)
  const path = new URL(request.url).pathname
  // Public links are the test space's (the demo's key is read-only, so it makes none).
  const answer = path.startsWith('/p/')
    ? spaces.test.servePublic(request, path.slice(3))
    : path.startsWith('/p-md/')
      ? spaces.test.servePage(request, path.slice(5))
      : spaces[space].handle(request, path)
  await send(res, await answer)
}).listen(port, () =>
  console.log(
    `mock file server on http://localhost:${port} (test-token, read-only-token, admin-token: test; demo-token: demo${options.cors ? '' : '; no CORS'}${options.binary ? '' : '; text only'}${options.bases ? '' : '; no ?bases'}; ${test.files.size} files in test, ${demo.files.size} in demo)`
  )
)
