import { ref } from 'vue'

// Full screen (the header's button): the whole page, with the browser's Fullscreen API. Where it isn't there
// (iPhone Safari) the button isn't shown. Esc or the browser's own way out fire fullscreenchange, which keeps
// on, and so the button, right.
export const supported = !!document.fullscreenEnabled
export const on = ref(!!document.fullscreenElement)

export function toggle() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  else document.documentElement.requestFullscreen().catch(() => {})
}

// While full screen the page sits in a rounded frame, like a macOS window: black outside its corners and a faint
// light line along its edge (an SVG; .fs-frame in style.css). It is a manual popover so it is in the top layer, over
// modal dialogs too; a dialog opened later goes above it there, so the frame is shown again after each one opens.
// It takes no pointer events and leaves the page's layout alone.
const frame = document.createElement('div')
frame.className = 'fs-frame'
frame.popover = 'manual'
frame.setAttribute('aria-hidden', 'true')
frame.innerHTML = '<svg><path class="fs-black" fill-rule="evenodd"/><path class="fs-line" fill="none"/></svg>'

// The corners are continuous, as macOS and iOS draw them: the curve eases out of each edge over 1.528 × the radius
// instead of a circle's abrupt start. Unit points of one corner (along its first edge, along its second), from
// UIBezierPath's iOS 7 rounded rect: three cubic Béziers with short lines between. R = 16 fits the owner's
// macOS screenshot within half a device pixel.
const R = 16
const CORNER = [
  [[1.08849323, 0], [0.86840689, 0], [0.66993427, 0.065496]],
  [[0.63149399, 0.074911], [0.37282392, 0.16905899], [0.16906013, 0.37282401], [0.074911, 0.63149399]],
  [[0.065496, 0.66993427], [0, 0.86840689], [0, 1.08849323], [0, 1.52866483]],
]
/** The rounded outline of the box (o, o)–(w − o, h − o) as SVG path data. */
function outline(w, h, o) {
  const r = R - o
  const [x0, y0, x1, y1] = [o, o, w - o, h - o]
  // Each corner maps a unit point (a along its first edge, b along its second) onto the page, clockwise.
  const corners = [
    ([a, b]) => [x1 - a * r, y0 + b * r],
    ([a, b]) => [x1 - b * r, y1 - a * r],
    ([a, b]) => [x0 + a * r, y1 - b * r],
    ([a, b]) => [x0 + b * r, y0 + a * r],
  ]
  const pt = (p) => p.map((n) => n.toFixed(2)).join(' ')
  let d = `M${pt(corners[3]([0, 1.52866483]))}`
  for (const at of corners) {
    d += `L${pt(at([1.52866483, 0]))}`
    for (const seg of CORNER) d += (seg.length === 4 ? `L${pt(at(seg[0]))}` : '') + `C${seg.slice(-3).map((p) => pt(at(p))).join(' ')}`
  }
  return d + 'Z'
}
const draw = () => {
  const [w, h] = [innerWidth, innerHeight]
  const svg = frame.firstChild
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
  svg.children[0].setAttribute('d', `M0 0H${w}V${h}H0Z` + outline(w, h, 0))
  svg.children[1].setAttribute('d', outline(w, h, 0.5))
}

const raise = () => {
  if (!on.value) return
  if (frame.matches(':popover-open')) frame.hidePopover()
  frame.showPopover()
}
const dialogs = new MutationObserver((list) => {
  if (list.some((m) => m.target !== frame && m.target.open)) raise()
})

function showFrame(show) {
  on.value = show
  if (show) {
    if (!frame.isConnected) document.body.append(frame)
    draw()
    addEventListener('resize', draw)
    raise()
    dialogs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] })
  } else {
    dialogs.disconnect()
    removeEventListener('resize', draw)
    frame.remove()
  }
}

if (supported) document.addEventListener('fullscreenchange', () => showFrame(!!document.fullscreenElement))
