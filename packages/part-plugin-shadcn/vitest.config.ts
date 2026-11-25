import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/**
 * Rendering tests (`*.test.tsx`) run in real Chromium: Radix focus, layers and the token stylesheet
 * need a real browser. Descriptor, coverage, source and bundle tests (`*.test.ts`) run in Node.
 */
export default defineConfig({
  test: {
    projects: [
      {
        optimizeDeps: { ...FRESH_DEPENDENCY_SCAN },
        test: {
          name: 'browser',
          include: ['test/**/*.test.tsx'],
          fileParallelism: false,
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            viewport: { width: 1024, height: 1200 },
            instances: [{ browser: 'chromium' }]
          }
        }
      },
      { test: { name: 'node', include: ['test/**/*.test.ts'], environment: 'node' } }
    ]
  }
})
