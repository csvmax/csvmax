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
// light line along its edge (.fs-frame in style.css). It is a manual popover so it is in the top layer, over
// modal dialogs too; a dialog opened later goes above it there, so the frame is shown again after each one opens.
// It takes no pointer events and leaves the page's layout alone.
const frame = document.createElement('div')
frame.className = 'fs-frame'
frame.popover = 'manual'
frame.setAttribute('aria-hidden', 'true')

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
    raise()
    dialogs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] })
  } else {
    dialogs.disconnect()
    frame.remove()
  }
}

if (supported) document.addEventListener('fullscreenchange', () => showFrame(!!document.fullscreenElement))
