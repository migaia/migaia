/**
 * Single owner of the dist-freshness Vitest wiring. Package configs call `withDistFreshness`
 * instead of repeating the global setup path, so the guard cannot be registered inconsistently.
 */
import { fileURLToPath } from 'node:url'

/** Absolute path of the global setup module, stable regardless of which package loads it. */
export const distFreshnessGlobalSetup = fileURLToPath(
  new URL('./dist-freshness.global-setup.mjs', import.meta.url)
)

/**
 * Returns a copy of a Vitest/Vite config with the dist-freshness global setup appended, preserving
 * every existing field and any global setup the package already declares.
 *
 * @template {Record<string, any>} TConfig
 * @param {TConfig} [config]
 * @returns {TConfig & { test: Record<string, any> }}
 */
export const withDistFreshness = (config = /** @type {TConfig} */ ({})) => {
  /** Existing global setup entries, normalised to an array. */
  const existing = config.test?.globalSetup
  return {
    ...config,
    test: {
      ...config.test,
      globalSetup: [...(existing === undefined ? [] : [existing].flat()), distFreshnessGlobalSetup]
    }
  }
}

/**
 * Dependency optimizer options of every browser test project: re-scan on each start. Browser suites
 * load linked workspace packages from their `dist/`. A rebuilt dist can add a bare import (the
 * React renderer's `react-dom` in the hooks program) while Vite's cache key (lockfile and config)
 * stays the same, so a warm cache never saw it: Vite discovers it mid-run, re-optimizes and reloads
 * the page. Every test file still loading then fails with "Failed to fetch dynamically imported
 * module", and lazily loaded chunks of the old optimization (icons) 404, so screenshots differ. A
 * fresh scan crawls the current dists before any test runs; it costs the cold optimization time
 * only. Spread it into a browser project's `optimizeDeps`.
 */
export const FRESH_DEPENDENCY_SCAN = Object.freeze({ force: true })
