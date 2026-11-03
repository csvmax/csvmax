import { h } from 'vue'

// Shared inline SVG icons. All are drawn on a 24×24 grid with one stroke
// weight (2) in currentColor, so they take the text colour in both themes,
// and they are 1em square, so they follow the font size (and zoom).
//
// Use them as HTML strings (Tabulator menus, formatters) with icon('plus'),
// or in Vue templates with <Icon name="plus" />. Both give
// <span class="icon">…</span>; the .icon rule in style.css makes it a 1em
// flex box with the SVG centred in it. To centre an icon in a row or a
// button, make that container display: flex / inline-flex with
// align-items: center (don't rely on vertical-align on a text line).
//
// To add an icon: add an entry below with the inner SVG markup for a 24×24
// viewBox (paths, lines, circles; no fill unless it is part of the design,
// stroke is inherited), keep ~2 units of padding inside the box so all icons
// look the same size, then use it by its name.
const PATHS = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  'chevron-left': '<path d="m15 18-6-6 6-6"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  // Six dots; used as the row and card drag handle.
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/>' +
    '<circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  // Gallery card sizes: three, two or one card on a line.
  'cards-small': '<rect x="2" y="4" width="5" height="6" rx="1"/><rect x="9.5" y="4" width="5" height="6" rx="1"/>' +
    '<rect x="17" y="4" width="5" height="6" rx="1"/><rect x="2" y="14" width="5" height="6" rx="1"/>' +
    '<rect x="9.5" y="14" width="5" height="6" rx="1"/><rect x="17" y="14" width="5" height="6" rx="1"/>',
  'cards-medium': '<rect x="3" y="3" width="7.5" height="8" rx="1"/><rect x="13.5" y="3" width="7.5" height="8" rx="1"/>' +
    '<rect x="3" y="13.5" width="7.5" height="8" rx="1"/><rect x="13.5" y="13.5" width="7.5" height="8" rx="1"/>',
  'cards-large': '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M7 8h10M7 12h6"/>',
  // The app icon (public/favicon/favicon.svg): a 3×3 grid with the top-left
  // cell filled yellow. The fill is drawn first so the outline stays on top.
  'file-csv': '<rect x="2" y="3" width="6.67" height="6" fill="#f2c318" stroke="none"/>' +
    '<rect x="2" y="3" width="20" height="18"/><path d="M2 9h20M2 15h20M8.67 3v18M15.33 3v18"/>',
  // CSVY: the same grid under a solid bar (the YAML front matter).
  'file-csvy': '<rect x="1" y="1" width="22" height="4" rx="1" fill="currentColor" stroke="none"/>' +
    '<rect x="2" y="8" width="6.67" height="5" fill="#f2c318" stroke="none"/>' +
    '<rect x="2" y="8" width="20" height="15"/><path d="M2 13h20M2 18h20M8.67 8v15M15.33 8v15"/>',
}

export const ICON_NAMES = Object.keys(PATHS)

function svg(name) {
  return '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (PATHS[name] || '') + '</svg>'
}

// HTML string, for places that take markup (Tabulator menus, cell formatters).
export function icon(name, extraClass = '') {
  return `<span class="icon icon-${name}${extraClass ? ' ' + extraClass : ''}" aria-hidden="true">${svg(name)}</span>`
}

// Vue component: <Icon name="undo" />.
export const Icon = {
  name: 'Icon',
  props: { name: { type: String, required: true } },
  setup(props) {
    return () => h('span', { class: ['icon', 'icon-' + props.name], 'aria-hidden': 'true', innerHTML: svg(props.name) })
  },
}
