import { ref } from 'vue'

const KEY = 'csvhaus:theme'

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
