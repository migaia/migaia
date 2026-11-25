/**
 * Node tests for `@migaia/part-plugin-query-tanstack/codegen`: verifies `query:use-query`,
 * `query:use-mutation`, `query:use-queries` registration and `query-client.ts` emission.
 */
import { describe, expect, it } from 'vitest'
import { createPartHost } from '@migaia/part-host'
import { definePartTargetPlugin } from '@migaia/part-host/sdk'
import { tanstackQueryPlugin } from '../src/index.ts'

/** Minimal no-op codegen target plugin for isolated query-plugin `onEmit` tests. */
const stubTargetPlugin = definePartTargetPlugin({
  name: 'stub-target',
  target: {
    name: 'stub',
    emit: () => new Map()
  }
})

describe('@migaia/part-plugin-query-tanstack codegen', () => {
  it('registers query:use-query, query:use-mutation, query:use-queries and emits query-client.ts', async () => {
    /** Live PartHost with stub target and tanstack query plugin. */
    const host = await createPartHost({ plugins: [stubTargetPlugin, tanstackQueryPlugin()] })
    /** Registered hook definition IDs. */
    const ids = host.definitions().map((d) => d.id)
    expect(ids).toContain('query:use-query')
    expect(ids).toContain('query:use-mutation')
    expect(ids).toContain('query:use-queries')

    /** Project opting into `engines.resource = 'tanstack'`. */
    const project = {
      root: '/tmp/app',
      info: { org: 'acme', project: 'demo', engines: { resource: 'tanstack' as const } },
      units: new Map(),
      pages: [],
      storeShapes: new Map()
    }
    /** Emitted files map. */
    const files = host.codegen.emit(
      project as never,
      { nodes: [], edges: [], problems: [] } as never,
      { outDir: '.generated', dev: false }
    )
    /** Emitted query client source. */
    const clientSrc = files.get('.generated/query-client.ts') ?? ''
    expect(clientSrc).toContain('queryClient')
    expect(clientSrc).toContain('QueryEngineProvider')
    await host.dispose()
  })
})
