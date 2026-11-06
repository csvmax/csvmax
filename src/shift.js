// Whether Shift is held down, for controls that change what they do with it ("+ Add row" adds to the top,
// "+ New card" at the beginning) and say so while it is.
import { ref } from 'vue'

export const shiftHeld = ref(false)
const update = (e) => (shiftHeld.value = e.shiftKey)
for (const type of ['keydown', 'keyup', 'pointermove', 'pointerdown']) window.addEventListener(type, update, true)
window.addEventListener('blur', () => (shiftHeld.value = false))
