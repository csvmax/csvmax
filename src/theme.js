import { ref, computed, watch } from 'vue'

const KEY = 'csvhaus:theme'
const MODES = ['auto', 'light', 'dark']

const read = () => {
  try {
    const v = localStorage.getItem(KEY)
    return MODES.includes(v) ? v : 'auto'
  } catch {
    return 'auto'
  }
}

const media = window.matchMedia('(prefers-color-scheme: dark)')

/** User preference: 'auto' | 'light' | 'dark' (persisted). */
export const mode = ref(read())
/** What the system currently asks for. */
const systemDark = ref(media.matches)
media.addEventListener('change', (e) => (systemDark.value = e.matches))

/** The theme actually rendered: 'light' | 'dark'. */
export const resolved = computed(() =>
  mode.value === 'auto' ? (systemDark.value ? 'dark' : 'light') : mode.value
)

export const modeLabel = computed(() =>
  mode.value === 'auto' ? `Auto · ${resolved.value === 'dark' ? 'Dark' : 'Light'}` : mode.value === 'dark' ? 'Dark' : 'Light'
)

export function cycleTheme() {
  mode.value = MODES[(MODES.indexOf(mode.value) + 1) % MODES.length]
}

watch(
  [mode, resolved],
  () => {
    document.documentElement.dataset.theme = resolved.value
    try {
      localStorage.setItem(KEY, mode.value)
    } catch {}
  },
  { immediate: true }
)
