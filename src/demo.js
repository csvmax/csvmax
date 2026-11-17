// The csvmax demo: Highland's space named "demo", reached with a read-only key (server.js demo has what it changes).
import { ref, watch, nextTick } from 'vue'
import { demo } from './server.js'

// The demo's server and read-only key, for Try the demo (ServerConnect). The key only reads the demo space, so it
// can be public (it is in the page anyway). The button shows only while both are set; a build can set them with
// VITE_DEMO_SERVER and VITE_DEMO_KEY.
export const DEMO = {
  server: import.meta.env.VITE_DEMO_SERVER ?? 'https://demo.csvmax.com',
  key: import.meta.env.VITE_DEMO_KEY ?? 'hl_ThlwmaGoJrlx_3mvTaLqQzu9p1NDYFJNimJJgjeeQP8',
}

// The demo's welcome, up whenever the demo connects and again from the Demo badge: with a base open, its welcome popup
// (DemoWelcome, in Root); without one, the picker of the demo's bases (DemoPicker, in App).
export const welcome = ref(demo.value)
watch(demo, (on) => (welcome.value = on))
/** The popup, over whatever dialog opened just before (a dialog opened later is on top). */
export async function showWelcome() {
  welcome.value = false
  await nextTick()
  welcome.value = true
}

// The demo's connection is kept nowhere (server.js use), so a tab reloaded without the demo's ?open= link isn't in the
// demo any more, while its URL may still name a demo file, which the browser's own connection doesn't have. This mark
// (sessionStorage, this tab only; never the server or key) says the tab was in the demo, so Root opens the app's home
// instead.
const PAGE_KEY = 'csvmax:demo-tab'
watch(demo, (on) => {
  try {
    if (on) sessionStorage.setItem(PAGE_KEY, '1')
    else sessionStorage.removeItem(PAGE_KEY)
  } catch {}
})
/** Whether this tab was in the demo before the page loaded; the mark goes. */
export function leftDemo() {
  try {
    const was = sessionStorage.getItem(PAGE_KEY) === '1'
    sessionStorage.removeItem(PAGE_KEY)
    return was
  } catch {
    return false
  }
}
