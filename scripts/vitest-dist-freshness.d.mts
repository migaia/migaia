/**
 * Declarations of `vitest-dist-freshness.mjs` for the TypeScript Vitest configs that import it (a
 * package's `tsconfig.test.json` may include its `vitest.config.ts`).
 */

/** Absolute path of the dist-freshness global setup module. */
export declare const distFreshnessGlobalSetup: string

/** Copy of a Vitest/Vite config with the dist-freshness global setup appended. */
export declare const withDistFreshness: <TConfig extends Record<string, unknown>>(
  config?: TConfig
) => TConfig & { test: Record<string, unknown> }

/** Optimizer options of every browser test project: re-scan dependencies on each start. */
export declare const FRESH_DEPENDENCY_SCAN: Readonly<{ force: true }>
