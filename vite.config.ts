import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'vite-plugin-electron'
import { notBundle } from 'vite-plugin-electron/plugin'
import path from 'node:path'

// Same shape as EZOffice's config. Native / CJS packages are externalised for the MAIN process only
// (scoped to that entry's own `vite.plugins`): externalising them for the renderer breaks bare-specifier
// resolution in the browser. See EZOffice's vite.config.ts for the full history of that pitfall.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    electron({
      entry: 'electron/main.ts',
      vite: {
        plugins: [notBundle({ filter: ['electron', 'better-sqlite3', 'koffi'] })],
      },
    }),
    electron({
      entry: 'electron/preload.ts',
      vite: {
        build: { rollupOptions: { external: ['electron'] } },
      },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
})
