import { ref } from 'vue'

const KEY = 'csvmax:theme'

// A saved 'light' or 'dark' wins. Without one (new users, or the old 'auto'),
// the OS preference picks the theme once at start; later OS changes don't
// switch it. index.html does the same before first paint.
const read = () => {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'light' || v === 'dark') return v
  } catch {}
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** The rendered theme: 'light' | 'dark'. */
export const theme = ref(read())
document.documentElement.dataset.theme = theme.value

/** Flip the theme and remember the choice. */
export function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme.value
  try {
    localStorage.setItem(KEY, theme.value)
  } catch {}
}

// The browser's color around the page (theme-color: the installed app's title bar, Chrome's toolbar on Android) is
// the page's background, --bg: the theme's, or a base's while one is open (BaseApp sets --bg on the root). It
// follows the theme and that style as they change.
const root = document.documentElement
const themeColor = document.querySelector('meta[name="theme-color"]')
const syncThemeColor = () => {
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
  if (themeColor && bg && themeColor.content !== bg) themeColor.content = bg
}
new MutationObserver(syncThemeColor).observe(root, { attributes: true, attributeFilter: ['data-theme', 'style'] })
syncThemeColor()

// In the installed app (iOS 27), .ios-edge (index.html, style.css) keeps the system's blur off the top edge. iOS reads
// it when the page changes under it and doesn't always read it again: after a modal dialog (above every z-index)
// covered the edge, or a base was opened again, the blur came back until a reload. So the strip is put back as a new
// element, which iOS reads again, once the page has settled: a quarter second after the last change to its content,
// the theme or the background; also when the app comes back from the background.
if (matchMedia('(display-mode: standalone)').matches) {
  let timer
  const renewEdge = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const edge = document.querySelector('.ios-edge')
      edge?.replaceWith(edge.cloneNode())
    }, 250)
  }
  document.addEventListener('close', renewEdge, true)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && renewEdge())
  new MutationObserver(renewEdge).observe(root, { attributes: true, attributeFilter: ['data-theme', 'style'] })
  const app = document.getElementById('app')
  if (app) new MutationObserver(renewEdge).observe(app, { childList: true, subtree: true })
}
