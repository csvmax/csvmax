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

// The welcome popup (DemoWelcome, in Root): up at each load in the demo, and again from the Demo badge.
export const welcome = ref(demo.value)
watch(demo, (on) => (welcome.value = on))
/** The popup, over whatever dialog opened just before (a dialog opened later is on top). */
export async function showWelcome() {
  welcome.value = false
  await nextTick()
  welcome.value = true
}
