import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { dropGplGrammars } from './scripts/drop-gpl-grammars.js'

// The app lives under /app/ (csvmax.com/app, csv-max.web.app/app), in dev too (localhost:5173/app/). The build
// goes to dist/app so that firebase.json's public dist serves it there; dist's root holds only redirects.
export default defineConfig({
  base: '/app/',
  plugins: [vue(), dropGplGrammars()],
  build: { target: 'es2020', outDir: 'dist/app', emptyOutDir: true },
  // Add image's codecs (src/image-worker.js): the worker splits them into chunks, each loaded when it's first needed, so
  // it is a module worker. Their Emscripten and wasm-bindgen glue finds its .wasm next to itself (new URL(…,
  // import.meta.url), emitted into assets/); pre-bundling for the dev server would move it.
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@jsquash/jpeg', '@jsquash/oxipng', '@jsquash/webp', '@jsquash/resize'] },
})
