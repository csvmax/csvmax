// How a base looks: a Lucide icon on a tile of its color (in the header, the Open file dialog's list of bases and
// the browser tab's favicon), and the page's background while it is open. The base keeps light-mode colors as
// #rrggbb; the dark theme's are worked out from them here. Loaded with base mode, not with the app.
// Icons: Lucide (https://lucide.dev), ISC License, Copyright (c) Lucide Contributors.
import { shallowRef } from 'vue'

// The icons the picker offers before anything is typed. Their drawings come with this module (a few KB); any other
// Lucide icon name works too, from the full set, which loads only when one is needed (loadIcons).
export const SUGGESTED_ICONS = [
  'database', 'table-2', 'book-open', 'library', 'notebook', 'graduation-cap', 'film', 'tv', 'clapperboard',
  'headphones', 'camera', 'gamepad-2', 'users', 'contact', 'briefcase', 'building', 'house', 'store',
  'shopping-cart', 'package', 'truck', 'plane', 'map-pin', 'globe', 'calendar', 'list-todo', 'kanban', 'target',
  'wallet', 'receipt', 'piggy-bank', 'chart-line', 'chart-pie', 'rocket', 'lightbulb', 'flask-conical', 'code',
  'heart', 'star', 'trophy', 'utensils', 'coffee', 'leaf', 'paw-print',
]
// The base's icon when its file names none.
export const DEFAULT_ICON = 'database'

// The suggested icons' SVG files, as their inner markup: the glob names them, so only these are bundled.
const suggested = Object.fromEntries(
  Object.entries(
    import.meta.glob(
      '/node_modules/lucide-static/icons/{database,table-2,book-open,library,notebook,graduation-cap,film,tv,clapperboard,headphones,camera,gamepad-2,users,contact,briefcase,building,house,store,shopping-cart,package,truck,plane,map-pin,globe,calendar,list-todo,kanban,target,wallet,receipt,piggy-bank,chart-line,chart-pie,rocket,lightbulb,flask-conical,code,heart,star,trophy,utensils,coffee,leaf,paw-print,app-window,hard-drive,notepad-text}.svg',
      { query: '?raw', import: 'default', eager: true }
    )
  ).map(([path, svg]) => [path.split('/').at(-1).slice(0, -4), svg.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '').trim()])
)

// Every Lucide icon ([[tag, attrs], …] by name) and its search tags: ~180 KB gzipped, so they load only when the
// picker's search is used or a base names an icon that isn't suggested.
export const iconNodes = shallowRef(null)
let iconTags = null
let loading = null
export function loadIcons() {
  loading ??= Promise.all([import('lucide-static/icon-nodes.json'), import('lucide-static/tags.json')]).then(
    ([nodes, tags]) => {
      iconTags = tags.default
      iconNodes.value = nodes.default
    },
    (e) => {
      loading = null
      throw e
    }
  )
  return loading
}

const escapeXml = (s) => String(s).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)

/**
 * An icon's inner SVG markup (24×24, stroked in currentColor), or null when the name isn't known yet: a name that
 * isn't suggested starts loading the full set, and iconNodes changes when it is there. A name Lucide doesn't have
 * draws DEFAULT_ICON.
 */
export function iconMarkup(name) {
  if (suggested[name]) return suggested[name]
  const nodes = iconNodes.value
  if (!nodes) {
    loadIcons().catch(() => {})
    return null
  }
  const node = nodes[name]
  if (!node) return suggested[DEFAULT_ICON]
  return node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${escapeXml(v)}"`).join(' ')}/>`).join('')
}

/** Whether name is a Lucide icon: true or false, or null while the full set loads (it starts loading). */
export function isIcon(name) {
  if (suggested[name]) return true
  if (!iconNodes.value) {
    loadIcons().catch(() => {})
    return null
  }
  return !!iconNodes.value[name]
}

/**
 * Icons whose name or tags match every word typed, best first: the name itself, then a word of the name, then a tag
 * (so "car" puts car and car-front ahead of cable-car, and those ahead of icons tagged "car"). Each word matches the
 * start of a word. Empty: the suggested icons. Needs the full set (loadIcons); [] until then.
 */
export function searchIcons(query, limit = 160) {
  const words = query.toLowerCase().trim().split(/[\s-]+/).filter(Boolean)
  if (!words.length) return SUGGESTED_ICONS
  const nodes = iconNodes.value
  if (!nodes) return []
  const scored = []
  for (const name of Object.keys(nodes)) {
    const parts = name.split('-')
    const tags = (iconTags?.[name] ?? []).flatMap((t) => t.toLowerCase().split(/[\s-]+/))
    let total = 0
    for (const w of words) {
      const s =
        name === w ? 0
        : parts[0] === w ? 1
        : parts.includes(w) ? 2
        : tags.includes(w) ? 3
        : parts.some((p) => p.startsWith(w)) ? 4
        : tags.some((t) => t.startsWith(w)) ? 5
        : -1
      if (s < 0) {
        total = -1
        break
      }
      total += s
    }
    if (total >= 0) scored.push([total, name])
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].length - b[1].length || a[1].localeCompare(b[1]))
  return scored.slice(0, limit).map(([, name]) => name)
}

// --- Colors ---------------------------------------------------------------
// The pickers' palettes (light-mode values); any other #rrggbb can be typed. The icon's are csvmax's own ink,
// red, blue and yellow first; the background's are pale tints, with the app's own as the default.
export const ICON_COLORS = [
  { name: 'Ink', hex: '#141414' },
  { name: 'Red', hex: '#d62a1e' },
  { name: 'Blue', hex: '#1f49a6' },
  { name: 'Yellow', hex: '#f2c318' },
  { name: 'Green', hex: '#2f9e44' },
  { name: 'Teal', hex: '#0f8a7e' },
  { name: 'Orange', hex: '#e8590c' },
  { name: 'Purple', hex: '#7048e8' },
  { name: 'Pink', hex: '#d6336c' },
  { name: 'Gray', hex: '#868e96' },
]
export const BACKGROUNDS = [
  { name: 'Blue', hex: '#e2ecf5' },
  { name: 'Teal', hex: '#dcefec' },
  { name: 'Green', hex: '#e3efdc' },
  { name: 'Yellow', hex: '#f6efd2' },
  { name: 'Orange', hex: '#f7e5d6' },
  { name: 'Red', hex: '#f6dfdc' },
  { name: 'Pink', hex: '#f4e0ea' },
  { name: 'Purple', hex: '#e9e2f4' },
  { name: 'Gray', hex: '#e7e7e4' },
]
export const DEFAULT_ICON_COLOR = '#141414'

/** '#rrggbb' in lower case, or null: a color as a base file may write it (#abc too). */
export function hexColor(value) {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map((c) => c + c).join('')}`
  return null
}

function toHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
function toHex([h, s, l]) {
  const a = s * Math.min(l, 1 - l)
  const f = (n) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

/** The dark theme's page background for a light one: the same hue, muted and near the theme's own #161616. */
export function darkBackground(hex) {
  const [h, s] = toHsl(hex)
  return toHex([h, Math.min(s, 0.6) * 0.4, 0.105])
}

/** The icon's tile in the dark theme: as it is, only lifted off the dark page when it is near black, toned down when pale. */
export function darkTile(hex) {
  const [h, s, l] = toHsl(hex)
  return toHex([h, s * 0.9, Math.min(Math.max(l, 0.24), 0.56)])
}

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** The icon's own color on a tile: dark on a light tile, csvmax yellow on a near-black one, else white. */
export function inkOn(tile) {
  if (luminance(tile) > 0.5) return '#141414'
  const [, s, l] = toHsl(tile)
  return s < 0.15 && l < 0.3 ? '#f2c318' : '#ffffff'
}

/** The tile's colors in a theme: { tile, ink }. */
export function tileColors(color, theme) {
  const tile = theme === 'dark' ? darkTile(color) : color
  return { tile, ink: inkOn(tile) }
}

/** The tile as an SVG data URL, for the browser tab's favicon; null while its icon loads. */
export function faviconFor(icon, color) {
  const glyph = iconMarkup(icon)
  if (glyph === null) return null
  const ink = inkOn(color)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${color}"/>` +
    `<g transform="translate(5 5) scale(0.9167)" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${glyph}</g></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
