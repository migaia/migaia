/**
 * A production build resolves `@migaia/*` plugin packages from the workspace. Generated modules
 * live in a temporary folder, so their bare imports of a plugin's runtime library (for example
 * `@tanstack/react-query` emitted by the TanStack Query plugin) fall back to package anchors. They
 * must reach the same copy the plugin runtime uses; a project that has its own installed copy (a
 * catalog build sandbox) would otherwise get two copies, and the runtime's React context is missing
 * in the generated hooks.
 */
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createWorkspaceResolvePlugins } from '../src/prod-build.ts'

/** Project folder standing in for a build sandbox with its own installed packages. */
const PROJECT_DIR = resolve(import.meta.dirname, '..', '..', '..', 'examples', 'product-admin')

/** Workspace packages folder. */
const PACKAGES_DIR = resolve(import.meta.dirname, '..', '..')

/** Fallback resolve hook of the production resolver plugins. */
type IFallbackHook = (
  this: { resolve: (source: string, importer?: string) => Promise<{ id: string } | null> },
  source: string
) => Promise<string | null>

describe('production build shared plugin dependencies', () => {
  it('resolves a generated bare import through workspace packages before the project', async () => {
    /** Fallback plugin of the pair. */
    const fallback = createWorkspaceResolvePlugins(PROJECT_DIR)[1] as { resolveId: IFallbackHook }
    /** Anchors the fallback tried, in order. */
    const anchors: string[] = []
    /** Resolved id. */
    const id = await fallback.resolveId.call(
      {
        resolve: async (source, importer) => {
          anchors.push(importer ?? '')
          return importer === join(PROJECT_DIR, 'package.json') ? null : { id: `hit:${source}` }
        }
      },
      '@tanstack/react-query'
    )
    expect(id).toBe('hit:@tanstack/react-query')
    expect(anchors).toHaveLength(1)
    expect(anchors[0]!.startsWith(PACKAGES_DIR)).toBe(true)
  })
})
