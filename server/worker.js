// csvmax on Cloudflare: one Worker serves the app (the Vite build in dist, as static assets), the file server API on
// an R2 bucket at /api/ (server/api.js) and public links at /p/<id>/…. Its admin key is the ADMIN_TOKEN secret; it
// makes the other keys (read-write or read-only) from the app. The page is told where its server is (a
// <meta name="csvmax-server"> put in its HTML), so the Connect form only asks for the key.
//
// The app's paths are as on Firebase Hosting (firebase.json): / redirects to /app/, /f/<path> to /app/f/<path>, every
// /app/ path that isn't a file is /app/index.html (except under /app/assets/, which the assets serve before this
// Worker runs), and every page is sent with frame-ancestors 'self' and, outside /app/assets/, Cache-Control: no-cache.
import { createApi } from './api.js'
import { r2Store } from './r2.js'

// Made once per isolate: a changed secret deploys a new version, which starts new ones. CORS lets csvmax.com (or a dev
// server) connect to it too; keys are bearer tokens, never cookies.
let api
const apiFor = (env) =>
  (api ??= createApi({
    store: r2Store(env.FILES),
    adminToken: env.ADMIN_TOKEN,
    publicBase: (request) => `${new URL(request.url).origin}/p`,
    cors: true,
  }))

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname
    if (path === '/api' || path.startsWith('/api/')) {
      if (!(env.ADMIN_TOKEN?.length >= 16))
        return Response.json({ error: 'Set the ADMIN_TOKEN secret (16 characters or more) in the Worker’s settings' }, { status: 503, headers: { 'Access-Control-Allow-Origin': '*' } })
      return apiFor(env).handle(request, path.slice('/api'.length))
    }
    if (path.startsWith('/p/')) return apiFor(env).servePublic(request, path.slice('/p'.length))
    if (path === '/') return Response.redirect(`${url.origin}/app/`, 302)
    if (path.startsWith('/f/')) return Response.redirect(`${url.origin}/app${path}${url.search}`, 301)
    if (path !== '/app' && !path.startsWith('/app/')) return new Response('Not found', { status: 404 })

    let res = await env.ASSETS.fetch(request)
    if (res.status === 404 && !path.startsWith('/app/assets/')) res = await env.ASSETS.fetch(new Request(`${url.origin}/app/`, request))
    res = new Response(res.body, res)
    res.headers.set('Content-Security-Policy', "frame-ancestors 'self'")
    if (!path.startsWith('/app/assets/')) res.headers.set('Cache-Control', 'no-cache')
    if (!res.headers.get('content-type')?.startsWith('text/html')) return res
    return new HTMLRewriter()
      .on('head', { element: (head) => head.prepend('<meta name="csvmax-server" content="/api">', { html: true }) })
      .transform(res)
  },
}
