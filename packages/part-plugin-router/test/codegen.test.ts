/**
 * Node tests for `@migaia/part-plugin-router/codegen`: verifies unit definitions and
 * `routes.manifest.json` emission with dynamic `:param` route metadata.
 */
import { describe, expect, it } from 'vitest'
import { codegenUnitKey, createPartHost, type IPluginUnitDefinition } from '@migaia/part-host'
import { reactPlugin } from '@migaia/part-plugin-react'
import { routerPlugin } from '../src/index.ts'

/** Converts registered plugin definitions into the scanned `project.units` map. */
function unitsFromDefinitions(defs: readonly IPluginUnitDefinition[]) {
  /** Synthetic units map matching `scanCodegenProject`. */
  const map = new Map<string, unknown>()
  for (const def of defs) {
    map.set(codegenUnitKey(def.kind, def.id), {
      kind: def.kind,
      id: def.id,
      path: def.moduleSpecifier,
      moduleSpecifier: def.moduleSpecifier,
      config: def.config,
      exports: []
    })
  }
  return map
}

describe('@migaia/part-plugin-router codegen plugin', () => {
  it('registers router:use-params and router:use-context and emits route metadata in manifest', async () => {
    /** Live PartHost with react and router plugins. */
    const host = await createPartHost({ plugins: [reactPlugin(), routerPlugin()] })
    /** Registered definition IDs. */
    const ids = host.definitions().map((d) => d.id)
    expect(ids).toContain('router:outlet')
    expect(ids).toContain('router:link')
    expect(ids).toContain('router:navigate')
    expect(ids).toContain('router:use-location')
    expect(ids).toContain('router:use-params')
    expect(ids).toContain('router:use-context')

    /** Synthetic project payload with dynamic route metadata. */
    const project = {
      root: '/tmp/app',
      info: { org: 'acme', project: 'demo' },
      units: unitsFromDefinitions(host.definitions()),
      pages: [
        {
          id: 'project',
          path: 'pages/project.json',
          route: '/t/:tenant/w/:workspace/p/:project',
          parent: 'shell',
          guard: 'requireAuth',
          dynamic: true,
          root: { id: 'root', part: 'router:outlet' }
        }
      ],
      storeShapes: new Map()
    }
    /** Emitted files map. */
    const files = host.codegen.emit(
      project as never,
      { nodes: [], edges: [], problems: [] } as never,
      { outDir: '.generated', dev: false }
    )
    /** Parsed emitted route manifest. */
    const manifest = JSON.parse(files.get('.generated/routes.manifest.json') ?? '[]') as {
      id: string
      path: string
      parent?: string
      guard?: string
      dynamic?: boolean
    }[]
    expect(manifest).toEqual([
      {
        id: 'project',
        path: '/t/:tenant/w/:workspace/p/:project',
        module: './pages/project.tsx',
        parent: 'shell',
        guard: 'requireAuth',
        dynamic: true
      }
    ])
    await host.dispose()
  })
})
