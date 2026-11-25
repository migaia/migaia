/**
 * Node tests for `@migaia/part-plugin-query-ahooks/codegen`: verifies `query:use-request` and
 * `query:use-requests` registration and `query-client.ts` emission.
 */
import { describe, expect, it } from 'vitest'
import { createPartHost } from '@migaia/part-host'
import { definePartTargetPlugin } from '@migaia/part-host/sdk'
import { ahooksQueryPlugin } from '../src/index.ts'

/** Minimal no-op codegen target plugin for isolated query-plugin `onEmit` tests. */
const stubTargetPlugin = definePartTargetPlugin({
  name: 'stub-target',
  target: {
    name: 'stub',
    emit: () => new Map()
  }
})

describe('@migaia/part-plugin-query-ahooks codegen', () => {
  it('registers query:use-request and query:use-requests and emits query-client.ts when engine is ahooks', async () => {
    /** Live PartHost with stub target and ahooks query plugin. */
    const host = await createPartHost({ plugins: [stubTargetPlugin, ahooksQueryPlugin()] })
    /** Registered definition IDs. */
    const ids = host.definitions().map((d) => d.id)
    expect(ids).toContain('query:use-request')
    expect(ids).toContain('query:use-requests')

    /** Project opting into `engines.resource = 'ahooks'`. */
    const project = {
      root: '/tmp/app',
      info: { org: 'acme', project: 'demo', engines: { resource: 'ahooks' as const } },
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
