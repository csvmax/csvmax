// The browser tab's favicon: the app's own icons (index.html's links: the penguin) unless something puts one in
// their place: the open file's kind (App, public/icons) or a base's tile (BaseApp). The one that set it last owns
// it; clearing it as anyone else does nothing (a component closing after another one took over).
const appIcons = [...document.querySelectorAll('link[rel~="icon"]')]
const link = Object.assign(document.createElement('link'), { rel: 'icon', type: 'image/svg+xml' })
let owner = null

/** The CSV or CSVY file icon's URL (public/icons). */
export const fileIcon = (csvy) => `${import.meta.env.BASE_URL}icons/file-${csvy ? 'csvy' : 'csv'}.svg`

/** Shows href (an SVG URL) as the favicon, for `by` (any object). */
export function setFavicon(by, href) {
  owner = by
  if (!link.isConnected) {
    for (const l of appIcons) l.remove()
    document.head.append(link)
  }
  if (link.getAttribute('href') !== href) link.href = href
}

/** Puts the app's own icons back, if `by` set the favicon last. */
export function clearFavicon(by) {
  if (owner !== by) return
  owner = null
  if (!link.isConnected) return
  link.remove()
  document.head.append(...appIcons)
}
