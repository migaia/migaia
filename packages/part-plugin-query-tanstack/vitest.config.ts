import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/**
 * Browser runtime cases (`*.test.tsx`) run in real Chromium; codegen cases (`*.test.ts`) run in
 * Node.
 */
export default defineConfig({
  test: {
    projects: [
      {
        optimizeDeps: {
          ...FRESH_DEPENDENCY_SCAN,
          entries: ['../part-plugin-query-ahooks/src/runtime.tsx'],
          include: [
            '@tanstack/query-core',
            '@tanstack/query-persist-client-core',
            '@tanstack/react-query',
            'react',
            'react-dom',
            'react-dom/client'
          ]
        },
        test: {
          name: 'browser',
          include: ['test/**/*.test.tsx'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }]
          }
        }
      },
      { test: { name: 'node', include: ['test/**/*.test.ts'], environment: 'node' } }
    ]
  }
})
