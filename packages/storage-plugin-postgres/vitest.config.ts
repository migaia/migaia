import { defineConfig } from 'vitest/config'
import { withDistFreshness } from '../../scripts/vitest-dist-freshness.mjs'
/** Native service tests retain the repository's original package freshness boundary. */
export default defineConfig(
  withDistFreshness({
    test: {
      environment: 'node',
      /**
       * Tests talk to a real PostgreSQL server; under a full parallel CI run the 100-way concurrent
       * counter case needed more than the 5 s default.
       */
      testTimeout: 20_000
    }
  })
)
