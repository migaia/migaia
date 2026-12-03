import { describe, expect, it } from 'vitest'
import { createWorkspaceDepResolverPlugin } from '../src/vite/index.ts'
import { resolve } from 'node:path'

/** Package directory used as the project anchor; `react` resolves from it. */
const HOST_DIR = resolve(import.meta.dirname, '..')

/** One `this.resolve` call the plugin made. */
type IResolveCall = {
  readonly source: string
  readonly importer: string | undefined
  readonly options: Readonly<Record<string, unknown>>
}

/** Runs the plugin's `resolveId` for `source` in `environment` and records `this.resolve` calls. */
async function resolveThrough(
  source: string,
  environment: string,
  options: Readonly<Record<string, unknown>>
): Promise<{ readonly result: unknown; readonly calls: readonly IResolveCall[] }> {
  /** Calls made to the fake `this.resolve`. */
  const calls: IResolveCall[] = []
  /** Plugin under test. */
  const plugin = createWorkspaceDepResolverPlugin({ projectDir: HOST_DIR })
  /** Result of the hook. */
  const result = await plugin.resolveId.call(
    {
      environment: { name: environment },
      resolve: async (s, importer, opts) => {
        calls.push({ source: s, importer, options: opts })
        return { id: `resolved:${s}` }
      }
    },
    source,
    '/somewhere/app.tsx',
    options
  )
  return { result, calls }
}

describe('browser React deduplication in the workspace resolver', () => {
  it('re-resolves a browser React import from the shared copy and keeps the hook options', async () => {
    const { result, calls } = await resolveThrough('react/jsx-runtime', 'client', {
      scan: true,
      isEntry: false
    })
    expect(result).toEqual({ id: 'resolved:react/jsx-runtime' })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.importer).toMatch(/[\\/]react[\\/]package\.json$/)
    expect(calls[0]!.options).toEqual({ scan: true, isEntry: false, skipSelf: true })
  })

  it('leaves React imports of the server graph to Vite so they stay external', async () => {
    const { result, calls } = await resolveThrough('react', 'ssr', {})
    expect(result).toBeNull()
    expect(calls).toEqual([])
  })
})
