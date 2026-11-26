import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@migaia/part-runtime/shell': resolve(import.meta.dirname, 'src/shell/index.ts'),
      '@migaia/part-runtime': resolve(import.meta.dirname, 'src/index.ts')
    }
  },
  test: { environment: 'node' }
})
