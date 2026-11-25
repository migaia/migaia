import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/** Browser tests run in Chromium; codegen emitter tests run in Node. */
export default defineConfig({
  optimizeDeps: { ...FRESH_DEPENDENCY_SCAN },
  test: {
    projects: [
      {
        test: {
          name: 'browser',
          include: ['test/**/*.browser.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }]
          }
        }
      },
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['test/**/*.node.test.ts']
        }
      }
    ]
  }
})
