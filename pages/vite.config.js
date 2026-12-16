import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from 'acorn'
import { defineConfig } from 'vite'
import { dropGplGrammars } from '../scripts/drop-gpl-grammars.js'

// The scripts, styles and fonts of the public pages the Worker renders (server/pages/pages.js, Highland's), built into dist/p-assets and
// served from static assets at /p-assets/. The entry keeps a fixed name: page.js, which a page links to load KaTeX,
// Pele and Shiki only when it has math, a diagram or code. folder.js, a public folder page's quick search, is plain
// ES5 for old browsers (the Kindle's), so it isn't built: it's copied from public/p-assets as it is, and the build
// fails if it doesn't parse as ES5.
// public/_headers gives these files CORS headers, since a sandboxed page has an opaque origin and asks for them with `Origin: null`.
const ES5 = ['p-assets/folder.js']

export default defineConfig({
  root: import.meta.dirname,
  base: '/',
  plugins: [
    dropGplGrammars(),
    {
      name: 'check-es5',
      closeBundle() {
        for (const file of ES5) {
          const path = resolve(import.meta.dirname, '../dist', file)
          try {
            parse(readFileSync(path, 'utf8'), { ecmaVersion: 5, sourceType: 'script' })
          } catch (e) {
            throw new Error(`${path} must be ES5 for old browsers: ${e.message}`)
          }
        }
      },
    },
  ],
  build: {
    target: 'es2022',
    outDir: '../dist',
    // dist/ui is the file manager's build; only dist/p-assets is this one's (cleared by `npm run build`).
    emptyOutDir: false,
    assetsDir: 'p-assets',
    // No data: URLs (Vite inlines small files, one of KaTeX's fonts among them): the pages' CSP allows fonts only from /p-assets/.
    assetsInlineLimit: 0,
    copyPublicDir: true,
    rollupOptions: {
      input: { page: resolve(import.meta.dirname, 'src/page.js') },
      output: { entryFileNames: 'p-assets/[name].js', chunkFileNames: 'p-assets/[name]-[hash].js', assetFileNames: 'p-assets/[name]-[hash][extname]' },
    },
  },
})
