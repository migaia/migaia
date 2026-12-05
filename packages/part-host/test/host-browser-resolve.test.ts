/**
 * In a dev server, `@migaia/part-host` resolves to the package's `browser` export, the same module
 * a production browser build picks, so browser code that imports the graph query functions (the
 * editor graph panel) loads in dev as it does in a build.
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createWorkspaceDepResolverPlugin } from '../src/vite/index.ts'

/** Package directory of `@migaia/part-host`, also the project anchor. */
const HOST_DIR = resolve(import.meta.dirname, '..')

/** Browser entry the package manifest names. */
const BROWSER_ENTRY = (
  JSON.parse(readFileSync(join(HOST_DIR, 'package.json'), 'utf8')) as {
    readonly exports: { readonly '.': { readonly browser: string } }
  }
).exports['.'].browser

describe('dev resolution of the host package', () => {
  it('resolves the bare package to its browser export', async () => {
    /** Plugin under test. */
    const plugin = createWorkspaceDepResolverPlugin({ projectDir: HOST_DIR })
    /** Resolved id. */
    const result = await plugin.resolveId.call(
      { environment: { name: 'client' }, resolve: async () => null },
      '@migaia/part-host',
      '/somewhere/app.tsx',
      {}
    )
    expect(result).toBe(join(HOST_DIR, BROWSER_ENTRY))
  })
})
