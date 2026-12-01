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

// In the installed app (iOS 27), .ios-edge (index.html, style.css) is the element WebKit finds at the top edge, so it
// draws no blur there. On iPad WebKit keeps the element it found at the user's first tap for the rest of the page:
// the app opens at /app/ with the Open file dialog up, whose backdrop was found then, so picking a base (the dialog
// gone) brought the blur back until a reload, and so did replacing the strip with a copy after that tap. So the strip
// stays the same element and is kept above every dialog and popover: in the top layer as a manual popover, shown
// again after a dialog opens (its open attribute) or a popover does (its toggle). Hidden and shown again in one go,
// it is never without a renderer meanwhile (its display: block wins over the browser's display: none). Nothing else
// runs: no timer, nothing watches the page's content.
const edge = document.querySelector('.ios-edge')
if (edge?.showPopover && matchMedia('(display-mode: standalone)').matches) {
  edge.popover = 'manual'
  const raise = () => {
    if (edge.matches(':popover-open')) edge.hidePopover()
    edge.showPopover()
  }
  raise()
  new MutationObserver((list) => list.some((m) => m.target.open) && raise()).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['open'],
  })
  document.addEventListener('toggle', (e) => e.target.popover && e.target !== edge && e.newState === 'open' && raise(), true)

  // The status bar keeps the color the strip had at that first tap too (--bg), on iPad: on iPhone WebKit samples it
  // again as the page changes. Only a page load makes it look again, so on iPad, once the page's background is no
  // longer that color (the theme switched, a base with its own background opened or closed), the page reloads, at
  // its own URL: the base or file open now. Not at once: when it has settled, no dialog or popover is open (Edit
  // details changing the background), and nothing is unsaved (the pages' own beforeunload handlers, asked with a
  // made-up beforeunload: App's while a save waits or failed, BaseApp's while its tables, notepads or sealed file do).
  const ua = navigator.userAgent
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  const bgNow = () => getComputedStyle(root).getPropertyValue('--bg').trim()
  let sampled = ''
  let timer
  const busy = () => {
    if (document.hidden || document.querySelector('dialog[open], [popover]:popover-open:not(.ios-edge)')) return true
    const e = new Event('beforeunload', { cancelable: true })
    dispatchEvent(e)
    return e.defaultPrevented
  }
  const check = (wait) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (!sampled || bgNow() === sampled) return
      if (busy()) return check(1000)
      location.reload()
    }, wait)
  }
  if (iPad) {
    const first = () => (sampled ||= bgNow())
    addEventListener('pointerdown', first, { capture: true, once: true })
    addEventListener('keydown', first, { capture: true, once: true })
    new MutationObserver(() => check(600)).observe(root, { attributes: true, attributeFilter: ['data-theme', 'style'] })
    document.addEventListener('close', () => sampled && check(600), true)
    document.addEventListener('visibilitychange', () => sampled && check(600))
  }
}
