import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/**
 * Marker of the window errors `native-errors.test.ts` dispatches on purpose; the runner ignores
 * them as unhandled errors so the capture can be tested with real window events.
 */
const NATIVE_CAPTURE_MARK = 'native-capture:'

/** Tests run in real Chromium: focus, top layer and adopted style sheets need a real browser. */
export default defineConfig({
  optimizeDeps: { ...FRESH_DEPENDENCY_SCAN },
  test: {
    onUnhandledError: (error) => !String(error.message).includes(NATIVE_CAPTURE_MARK),
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }]
    }
  }
})
