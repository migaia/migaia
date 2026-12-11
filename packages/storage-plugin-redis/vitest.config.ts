import { configDefaults, defineConfig } from 'vitest/config'

/** Bun's real test harness is invoked explicitly by its native runtime. */
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'test/runtime/**'],
    /**
     * Tests talk to real Redis servers; under a full parallel CI run a 100-way concurrent counter
     * case needed more than the 5 s default while it takes about 1 s on an idle machine.
     */
    testTimeout: 20_000,
    /** Release every Redis namespace a test file allocated (test/helpers/namespaces.ts). */
    setupFiles: ['test/helpers/release-namespaces.ts']
  }
})
