import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/**
 * Engine cases (`*.test.tsx`) run in real Chromium: the engine renders ahooks `useRequest` in a
 * hidden React root and ahooks reads page focus and visibility. Files run one at a time because
 * several cases use short real timers (polling, debounce, retry). The case without a page
 * (`*.test.ts`) runs in Node.
 */
export default defineConfig({
  test: {
    fileParallelism: false,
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
            instances: [{ browser: 'chromium' }]
          }
        }
      },
      { test: { name: 'node', include: ['test/**/*.test.ts'], environment: 'node' } }
    ]
  }
})
