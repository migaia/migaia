import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/**
 * Every case runs in real Chromium: the hooks are real ahooks hooks called by the React renderer,
 * and many of them read the page (observers, pointer, focus, storage, fullscreen, selection). Files
 * run one at a time because several cases install fake timers or replace page globals.
 */
export default defineConfig({
  // The ahooks hooks are imported through `src/index.ts`, and the deep `EventEmitter` import of the
  // shared-channel hook sits behind a path the dependency scan does not follow up front; listing the
  // entry pre-bundles ahooks (and its lodash, dayjs and js-cookie) instead of re-optimizing and
  // reloading the page mid-run.
  optimizeDeps: {
    ...FRESH_DEPENDENCY_SCAN,
    entries: ['src/index.ts']
  },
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
