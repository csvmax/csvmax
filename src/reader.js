/**
 * The rich Markdown reader (ComarkReader, with comark.js), fetched the first time something shows
 * Markdown as a document: the card popup, the grid's hover preview. Shiki, KaTeX and Pele come later
 * still, with the first document that needs them. Vue components use it with loadReader(); code that
 * builds DOM nodes (the grid) mounts it with mountReader().
 */
import { createApp, h } from 'vue'

let loading = null
/** The reader once fetched (synchronously), or null until then. */
export let Reader = null

/** Fetches the reader once; resolves to the component. Offline, say, the next call tries again. */
export function loadReader() {
  loading ??= import('./components/ComarkReader.vue').then(
    (m) => (Reader = m.default),
    (e) => {
      loading = null
      throw e
    }
  )
  return loading
}

/**
 * Draws source as a document into el (the reader must be loaded), with fallback (a node, optional)
 * shown until its first parse is done. Returns a function that takes it down again.
 */
export function mountReader(el, source, fallback = null) {
  const put = (div) => div && div.firstChild !== fallback && div.replaceChildren(fallback)
  const app = createApp({ render: () => h(Reader, { source }, () => (fallback ? h('div', { ref: put }) : null)) })
  app.mount(el)
  return () => app.unmount()
}
