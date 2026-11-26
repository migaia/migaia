import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { FRESH_DEPENDENCY_SCAN } from '../../scripts/vitest-dist-freshness.mjs'

/** Node-side browser command reading `examples/product-admin/pages/product-detail.json`. */
function readProductDetailMetadata(): string {
  /** Product detail page metadata path relative to `packages/part-plugin-graphics`. */
  const detailPath = resolve(
    import.meta.dirname,
    '../../examples/product-admin/pages/product-detail.json'
  )
  return readFileSync(detailPath, 'utf8')
}

/** Browser tests run in real Chromium (WebGL); Node-only tests run in Node. */
export default defineConfig({
  optimizeDeps: { ...FRESH_DEPENDENCY_SCAN },
  test: {
    projects: [
      {
        test: {
          name: 'browser',
          include: ['test/**/*.test.tsx'],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
            commands: {
              readProductDetailMetadata
            }
          }
        }
      },
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['test/**/*.test.ts']
        }
      }
    ]
  }
})
