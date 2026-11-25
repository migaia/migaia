import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/**
 * Tests run in real Chromium (charts draw into canvas and SVG). Files run one at a time: chart
 * libraries render asynchronously and each file clears the shared page between cases.
 */
export default defineConfig({
  optimizeDeps: { ...FRESH_DEPENDENCY_SCAN },
  test: {
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }]
    }
  }
})
