import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  cacheDir: fileURLToPath(
    new URL('../../../node_modules/.vite/storage-plugin-browser-e2e', import.meta.url)
  ),
  server: {
    host: '127.0.0.1',
    port: 4180,
    strictPort: true,
    hmr: false
  }
})
