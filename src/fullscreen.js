import { ref } from 'vue'

// Full screen (the header's button): the whole page, with the browser's Fullscreen API. Where it isn't there
// (iPhone Safari) the button isn't shown. on (the button and the frame) is whether the page is full screen and its
// window is as big as it has been since it went full screen, checked on fullscreenchange and on every resize:
// leaving with macOS's green button can leave the browser saying the page is full screen while the window shrinks
// back, with no fullscreenchange. Going full screen the window only grows. Not the screen's size: on a Mac with a
// notch the full-screen window is shorter than the screen.
export const supported = !!document.fullscreenEnabled
export const on = ref(false)

let peak = null // the largest window size [w, h] since the page went full screen
const atPeak = () => {
  const [w, h] = [outerWidth, outerHeight]
  peak = peak ? [Math.max(peak[0], w), Math.max(peak[1], h)] : [w, h]
  return w >= peak[0] - 1 && h >= peak[1] - 1
}

export function toggle() {
  if (on.value) document.exitFullscreen().catch(() => {})
  // Still full screen to the browser (see above): leave that first, so asking again takes the screen.
  else if (document.fullscreenElement)
    document.exitFullscreen().then(() => document.documentElement.requestFullscreen()).catch(() => {})
  else document.documentElement.requestFullscreen().catch(() => {})
}

// While full screen the page sits in a rounded frame, like a macOS window: black outside its corners and a lit rim
// inside its edge (an SVG; .fs-frame in style.css). It is a manual popover so it is in the top layer, over
// modal dialogs too; a dialog opened later goes above it there, so the frame is shown again after each one opens.
// It takes no pointer events and leaves the page's layout alone.
const frame = document.createElement('div')
frame.className = 'fs-frame'
frame.popover = 'manual'
frame.setAttribute('aria-hidden', 'true')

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
// The rim, as measured on macOS windows over a black menu bar (2x): a line one CSS pixel wide all around, curves
// included, at the sides' light (dark: ~20% of the way to white; light: ~12%), and a brighter band along the top,
// in the window's top CSS pixel and a half (dark: ~36% then ~28%; light: ~60% then ~25%), cut off by the corners'
// curve. So two rings, white at an opacity (any background works): the outer one (1 CSS px) at the top's light
// down to y = 1 and the sides' below, and the inner one (the next half pixel) at the top only. The bands step at
// whole and half pixels, not a fade: the band is the top's, not the corner's. It is a pixel and a half, not one,
// because on the owner's Mac the page's top device pixel is hidden: the band then shows as macOS's two rows.
const RING = (cls, grad) =>
  `<linearGradient id="${grad}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="3">` +
  '<stop offset="0" class="top"/><stop offset="BAND" class="top"/><stop offset="BAND" class="side"/></linearGradient>' +
  `<path class="${cls}" fill="url(#${grad})" fill-rule="evenodd"/>`
frame.innerHTML = '<svg><path class="fs-black" fill-rule="evenodd"/>' + RING('fs-rim', 'fs-rim').replaceAll('BAND', 1 / 3) + RING('fs-rim2', 'fs-rim2').replaceAll('BAND', 1.5 / 3) + '</svg>'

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
  const [black, rim, rim2] = svg.querySelectorAll('path')
  black.setAttribute('d', `M0 0H${w}V${h}H0Z` + outline(w, h, 0))
  rim.setAttribute('d', outline(w, h, 0) + outline(w, h, 1))
  rim2.setAttribute('d', outline(w, h, 1) + outline(w, h, 1.5))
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
    raise()
    dialogs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] })
  } else {
    dialogs.disconnect()
    frame.remove()
  }
}

const sync = (e) => {
  if (e?.type === 'fullscreenchange' || !document.fullscreenElement) peak = null
  const full = !!document.fullscreenElement && atPeak()
  if (full !== on.value) showFrame(full)
  else if (full) draw()
}
if (supported) {
  document.addEventListener('fullscreenchange', sync)
  addEventListener('resize', sync)
  sync()
}
