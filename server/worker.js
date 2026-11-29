// csvmax on Cloudflare: one Worker serves the app (the Vite build in dist, as static assets), the file server API on
// an R2 bucket at /api/ (server/api.js) and public links at /p/<id>/… (a Markdown file's page at /p-md/<id>/…). Its
// admin key is the ADMIN_TOKEN secret; it makes the other keys (read-write or read-only) from the app. The page is told
// where its server is (a <meta name="csvmax-server"> put in its HTML), so the Connect form only asks for the key.
//
// The app's paths are as on Firebase Hosting (firebase.json): / redirects to /app/, /f/<path> to /app/f/<path>, every
// /app/ path that isn't a file is /app/index.html (except under /app/assets/, which the assets serve before this
// Worker runs), and every page is sent with frame-ancestors 'self' and, outside /app/assets/, Cache-Control: no-cache.
import { createApi } from './api.js'
import { r2Store, HISTORY_DAYS } from './r2.js'
import { accessLogin } from './access.js'

// With Cloudflare Access in front (ACCESS_TEAM_DOMAIN and ACCESS_AUD set), its login stands in for a key (access.js):
// ACCESS_ADMINS are admins, ACCESS_READ_ONLY can only read, anyone else Access lets in can read and write. The page is
// told (data-access), and connects without asking.
const withAccess = (env) => !!(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD)

// Made once per isolate: a changed secret or variable deploys a new version, which starts new ones. CORS lets
// csvmax.com (or a dev server) connect to it too, with a key: an Access login is this origin's only.
let api
const apiFor = (env) =>
  (api ??= createApi({
    store: r2Store(env.FILES),
    adminToken: env.ADMIN_TOKEN,
    publicBase: (request) => `${new URL(request.url).origin}/p`,
    cors: true,
    mcp: true,
    // The MCP's csvmax_apps_guide: the guide this deploy serves (public/apps-guide.md, in the build).
    appsGuide: async (request) => {
      const res = await env.ASSETS.fetch(new Request(`${new URL(request.url).origin}/app/apps-guide.md`))
      if (!res.ok) throw new Error(`apps-guide.md answered ${res.status}`)
      return res.text()
    },
    identify: withAccess(env)
      ? accessLogin({ team: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD, admins: env.ACCESS_ADMINS, readOnly: env.ACCESS_READ_ONLY })
      : null,
  }))

export default {
  // Daily (wrangler.jsonc's cron): history copies older than HISTORY_DAYS (a variable, default 30) are deleted.
  async scheduled(event, env) {
    const days = Number(env.HISTORY_DAYS) > 0 ? Number(env.HISTORY_DAYS) : HISTORY_DAYS
    console.log(`History: ${await r2Store(env.FILES).prune(days)} copies older than ${days} days deleted`)
  },
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname
    if (path === '/api' || path.startsWith('/api/')) {
      if (!(env.ADMIN_TOKEN?.length >= 16))
        return Response.json({ error: 'Set the ADMIN_TOKEN secret (16 characters or more) in the Worker’s settings' }, { status: 503, headers: { 'Access-Control-Allow-Origin': '*' } })
      return apiFor(env).handle(request, path.slice('/api'.length))
    }
    if (path.startsWith('/p/')) return apiFor(env).servePublic(request, path.slice('/p'.length))
    if (path.startsWith('/p-md/')) return apiFor(env).servePage(request, path.slice('/p-md'.length))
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
      .on('head', { element: (head) => head.prepend(`<meta name="csvmax-server" content="/api"${withAccess(env) ? ' data-access' : ''}>`, { html: true }) })
      .transform(res)
  },
}
