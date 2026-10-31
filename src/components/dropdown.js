import { ref, nextTick, onMounted, onUnmounted } from 'vue'

/**
 * A toolbar dropdown whose rows have buttons of their own (SQL reports, formulas): open state that
 * closes on a press outside, on Escape (back to the trigger, .trigger) and when the focus leaves it.
 * Tab goes through every button; Up and Down move between the rows' main buttons (.item).
 */
export function useDropdown(root) {
  const open = ref(false)
  // Opened under the trigger's right end instead of its left one, when that would run off the page.
  const alignEnd = ref(false)
  const items = () => [...(root.value?.querySelectorAll('.item:not(:disabled)') ?? [])]

  async function toggle(focusFirst = false) {
    open.value = !open.value
    if (!open.value) return
    alignEnd.value = false
    await nextTick()
    const panel = root.value?.querySelector('.panel')
    if (panel && panel.getBoundingClientRect().right > document.documentElement.clientWidth - 8) alignEnd.value = true
    if (focusFirst) items()[0]?.focus()
  }

  function close(refocus = false) {
    open.value = false
    if (refocus) root.value?.querySelector('.trigger')?.focus()
  }

  function onKeydown(e) {
    if (e.key === 'Escape' && open.value) {
      e.preventDefault()
      return close(true)
    }
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.target.closest('textarea, input')) return
    e.preventDefault()
    if (!open.value) return toggle(true)
    const all = items()
    const i = all.indexOf(document.activeElement)
    const next = e.key === 'ArrowDown' ? (i + 1) % all.length : i <= 0 ? all.length - 1 : i - 1
    all[next]?.focus()
  }

  function onFocusout(e) {
    if (open.value && e.relatedTarget && !root.value?.contains(e.relatedTarget)) close()
  }

  const outside = (e) => {
    if (open.value && !root.value?.contains(e.target)) close()
  }
  onMounted(() => document.addEventListener('pointerdown', outside))
  onUnmounted(() => document.removeEventListener('pointerdown', outside))

  return { open, alignEnd, toggle, close, onKeydown, onFocusout }
}
