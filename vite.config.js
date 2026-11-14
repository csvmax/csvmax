import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// The app lives under /app/ (csvmax.com/app, csv-max.web.app/app), in dev too (localhost:5173/app/). The build
// goes to dist/app so that firebase.json's public dist serves it there; dist's root holds only redirects.
export default defineConfig({
  base: '/app/',
  plugins: [vue()],
  build: { target: 'es2020', outDir: 'dist/app', emptyOutDir: true },
})
