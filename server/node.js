// Node's http server and api.js's fetch-style handler: a request as a Request, a Response sent as the answer.
import { Readable } from 'node:stream'

/** The Request for a Node request (its body streamed, not read yet). */
export function toRequest(req) {
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req)
  return new Request(new URL(req.url, `http://${req.headers.host ?? 'localhost'}`), { method: req.method, headers, body, duplex: 'half' })
}

/** Send response as res's answer (headers already set on res, such as CORS, are kept). */
export async function send(res, response) {
  const headers = {}
  response.headers.forEach((v, k) => (headers[k] = v))
  res.writeHead(response.status, headers)
  if (!response.body) return res.end()
  Readable.fromWeb(response.body).pipe(res)
}
