<script setup>
import { ref, shallowRef, watch, provide, defineAsyncComponent } from 'vue'
import App from './App.vue'
import DemoWelcome from './components/DemoWelcome.vue'
import AccessDialog from './components/AccessDialog.vue'
import * as server from './server.js'
import { welcome, DEMO, leftDemo } from './demo.js'

// Base mode, loaded with the first base opened: the app's own code stays as it was for a single file.
const BaseApp = defineAsyncComponent(() => import('./BaseApp.vue'))
// Server files (/app/server-files): the remote server's file manager in place of a file or a base.
const FileManager = defineAsyncComponent(() => import('./components/FileManager.vue'))
const filesPage = server.filesRoute(location.pathname) !== null
/** A table or a base opened from Server files: its page, loaded afresh (Back comes back to the file manager). */
const openFromFiles = (key) => location.assign(server.withLink(server.pagePath(key)))

// What the page shows: one file (App, as the URL names it), or a base (BaseApp) while one is open: { key, create },
// create for a new base not written yet. A link to a base while not connected opens App, which asks to connect
// and then hands the base over (open-base).
const base = shallowRef(null)
// The open base's welcome text for the demo's popup (BaseApp's welcome): null until the base is read, so the popup
// waits for it rather than showing csvmax's own intro first.
const baseWelcome = ref(null)
watch(() => base.value?.key, () => (baseWelcome.value = null))
function start() {
  const urlKey = server.keyFromPath(location.pathname)
  base.value = urlKey && server.isBase(urlKey) && server.connection.value ? { key: urlKey, create: false } : null
}
// After a base closes, App starts with nothing open (blank) at the root URL; key remounts it.
const blank = ref(false)
const appKey = ref(0)

// replaces: an encrypted base made from a plain one (Encrypt this base…), the plain one's files, which it offers to delete.
function openBase(key, { create = false, replaces = [] } = {}) {
  base.value = { key, create, replaces }
}
/** The base closed: to url (server.homePath, /app/, with nothing open, or a file's page, which then opens). */
function leaveBase(url, { empty = false } = {}) {
  // A demo base closed to the home page ends the demo: the app's own blank page, not one connected to the demo.
  if (url === server.homePath) server.leaveDemo()
  history.replaceState(history.state, '', server.withLink(url))
  base.value = null
  blank.value = empty
  appKey.value++
}
// Exit demo (DemoBadge, in App's and BaseApp's headers): as closing a demo base does, from a single file too, with no
// question (nothing in the demo is saved): the browser's own connection, or none, on the app's home.
provide('exitDemo', () => leaveBase(server.homePath, { empty: true }))

// --- ?open= links ------------------------------------------------------------------------------------------------
// /app/?open=<base64url of JSON { server?, key?, file, table?, view?, strip? }> connects to server with key for this
// browser tab only, the demo for this page only (server.js connectLink, which refuses a key that isn't read-only),
// then opens file: a CSV or CSVY file, or a base on its table, on view (table, gallery or text). Without server it is
// the demo's (DEMO), and the
// demo's server without key takes the demo's key; another server without key is refused, so the demo's key never
// goes anywhere else. The link stays in the address bar, so a reload
// opens it afresh, unless strip is true: then it is taken out as soon as it is read. Nothing shows until it is done.
const open = new URLSearchParams(location.search).get('open')
// Local mode: npx csvmax opens /app/#local=<base64url of JSON { server, key, name, root }> (bin/csvmax.mjs), which
// connects this tab to the folder it serves (server.js connectLocal). Taken out of the address bar at once: the key
// is for this run only, and the tab keeps the connection.
const local = location.hash.startsWith('#local=') ? location.hash.slice('#local='.length) : null
if (local !== null) history.replaceState(history.state, '', `${location.pathname}${location.search}`)
// Served by npx csvmax itself (http://127.0.0.1:<port>/app/): connected to its folder before anything shows, at each
// load (server.js connectSelf), unless a link says otherwise. Nothing is said while it asks: on another server at
// that address (Vite's) it answers at once that it isn't one. Not a page csvmax's own server serves (npm run cf:dev
// serves it at 127.0.0.1 too).
const selfServed = local === null && open === null && server.servedLocally && !server.hostedUrl
const folder = local !== null || selfServed
// On csvmax's own server behind Cloudflare Access, not connected yet: connected with the login before anything shows
// (server.js connectAccess). When it doesn't work, the page starts as it would without it, with the Connect form.
const accessFirst = local === null && open === null && server.hostedAccess && !server.connection.value
const linking = ref(open !== null || folder || accessFirst)
const linkError = ref('')
const withoutOpen = () => {
  const q = new URLSearchParams(location.search)
  q.delete('open')
  const s = q.toString()
  return `${location.pathname}${s ? `?${s}` : ''}`
}

/** The JSON in base64url (base64 with + and / and padding too), or null when it isn't any. */
function decode(raw) {
  try {
    const b64 = raw.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))))
  } catch {
    return null
  }
}
/** The link's JSON, or null when it isn't one. */
function readLink(raw) {
  try {
    const link = decode(raw)
    const text = (x) => typeof x === 'string' && x.trim() !== ''
    const optional = (x) => x === undefined || text(x)
    return link && optional(link.server) && optional(link.key) && text(link.file) ? link : null
  } catch {
    return null
  }
}

const sameUrl = (a, b) => {
  try {
    return server.normalUrl(a) === server.normalUrl(b)
  } catch {
    return false
  }
}
const hostOf = (url) => {
  try {
    return new URL(url.trim()).host
  } catch {
    return url
  }
}

async function openLink() {
  const link = readLink(open)
  if (!link) return (linkError.value = 'This link is broken: its ?open= part isn’t a csvmax link. Check that it was copied whole.')
  if (link.strip === true) history.replaceState(history.state, '', withoutOpen())
  try {
    const url = link.server ?? DEMO.server
    if (!url) throw new Error('This link names no server, and this csvmax has no demo to open it on.')
    const key = link.key ?? (!!DEMO.server && sameUrl(url, DEMO.server) && DEMO.key)
    if (!key) throw new Error(`This link has no key for ${hostOf(url)}. Only links to the csvmax demo can leave the key out.`)
    await server.connectLink(url, key)
  } catch (e) {
    linkError.value = e.message
    return
  }
  if (link.strip !== true) server.keepLink(open.replace(/ /g, '+').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''))
  const q = new URLSearchParams()
  if (typeof link.table === 'string' && link.table) q.set('table', link.table)
  // view=table too: a base's table without view opens on its own saved tab.
  if (['table', 'gallery', 'text'].includes(link.view)) q.set('view', link.view)
  const s = q.toString()
  history.replaceState(history.state, '', server.withLink(`${server.pagePath(server.pathKey(link.file))}${s ? `?${s}` : ''}`))
  start()
  linking.value = false
}
/** Local mode's #local=: this tab connected to the folder, then the app with nothing open. */
async function openLocal() {
  try {
    const link = decode(local)
    if (typeof link?.server !== 'string' || typeof link.key !== 'string') throw new Error('This local link is broken. Run npx csvmax again.')
    await server.connectLocal(link.server, link.key, { name: link.name, root: link.root })
  } catch (e) {
    linkError.value = e.message
    return
  }
  start()
  linking.value = false
}
/** Past a link that couldn't open: the page as it would be without it, on the browser's own connection. */
function skipLink() {
  history.replaceState(history.state, '', withoutOpen())
  start()
  linking.value = false
}

// A tab reloaded after the demo, without its link: the app's home, not the demo file its URL may name.
if (!linking.value && leftDemo()) history.replaceState(history.state, '', server.homePath)
async function openSelf() {
  try {
    await server.connectSelf()
  } catch (e) {
    linkError.value = e.message
    return
  }
  start()
  linking.value = false
}
async function openAccess() {
  await server.connectAccess().catch(() => {})
  start()
  linking.value = false
}
if (local !== null) openLocal()
else if (selfServed) openSelf()
else if (accessFirst) openAccess()
else if (linking.value) openLink()
else start()
</script>

<template>
  <div v-if="linking" class="link-page">
    <template v-if="linkError">
      <p class="lead">{{ folder ? 'Couldn’t open the folder' : 'Couldn’t open the link' }}</p>
      <p class="error" role="alert"><span class="dot" />{{ linkError }}</p>
      <p>Nothing was connected or saved.</p>
      <div class="actions">
        <button class="primary" @click="skipLink">Continue to csvmax</button>
      </div>
    </template>
    <p v-else class="lead" role="status">{{ selfServed || accessFirst ? '' : local !== null ? 'Opening the folder…' : 'Opening the link…' }}</p>
  </div>
  <template v-else>
    <FileManager v-if="filesPage" page @open="openFromFiles" />
    <BaseApp
      v-else-if="base"
      :key="base.key"
      :base-key="base.key"
      :create="base.create"
      :replaces="base.replaces ?? []"
      @open-base="openBase"
      @leave="leaveBase"
      @welcome="(text) => (baseWelcome = text)"
    />
    <App v-else :key="appKey" :blank="blank" @open-base="openBase" />
  </template>
  <!-- With no base open, App shows the demo's picker of bases instead. -->
  <DemoWelcome v-if="welcome && !linking && base && baseWelcome !== null" :text="baseWelcome" />
  <!-- The Cloudflare Access sign-in ran out: over everything, a file or a base. -->
  <AccessDialog v-if="server.accessEnded.value" />
</template>

<style scoped>
.link-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 100%;
  padding: 24px;
  background: var(--bg);
  color: var(--muted-2);
  text-align: center;
}
.link-page p { margin: 0; max-width: 560px; }
.lead { margin-bottom: 4px; color: var(--ink); font-size: 18px; font-weight: 600; }
.error { display: flex; align-items: baseline; gap: 8px; color: var(--red); text-align: left; }
.dot { flex: none; width: 10px; height: 10px; background: var(--red); }
.actions { display: flex; gap: 8px; margin-top: 18px; }
.actions button { padding: 7px 16px; border: 1px solid var(--edge); background: transparent; color: var(--ink); font: inherit; }
.actions button.primary { font-weight: 600; background: var(--fill); border-color: var(--fill); color: var(--fill-ink); }
.actions button.primary:hover { background: var(--red); border-color: var(--red); color: #fff; }
</style>
