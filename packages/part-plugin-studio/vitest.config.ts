import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/**
 * Two projects: `*.test.tsx` run in real Chromium (selection, sidebar, page edits);
 * `*.node.test.ts` run in Node and use the Bun binary for JSON5 round trips.
 */
export default defineConfig({
  test: {
    projects: [
      {
        // The harness imports the shadcn plugin source through a computed URL, which the dependency
        // scan cannot follow. Listing that source as a scan entry pre-bundles its packages (Radix,
        // lucide icons, the lazily imported shiki) up front; otherwise Vite finds them mid-run,
        // re-optimizes and reloads the page, failing every test still running in that file.
        optimizeDeps: { ...FRESH_DEPENDENCY_SCAN, entries: ['../part-plugin-shadcn/src/index.ts'] },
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
      { test: { name: 'node', include: ['test/**/*.node.test.ts'], environment: 'node' } }
    ]
  }
})
