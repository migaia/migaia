import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@migaia/part-plugin-router/runtime': resolve(import.meta.dirname, 'src/runtime.ts'),
      '@migaia/part-plugin-router/parts/link': resolve(import.meta.dirname, 'src/parts/link/index.tsx'),
      '@migaia/part-plugin-router/parts/outlet': resolve(import.meta.dirname, 'src/parts/outlet/index.tsx')
    }
  },
  test: { environment: 'node' }
})
