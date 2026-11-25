/**
 * Node tests for `@migaia/part-plugin-router-tanstack/codegen`: verifies runnable `router.tsx`
 * emission and `engines.router` / `engines.context` selection.
 */
import { describe, expect, it } from 'vitest'
import { codegenUnitKey, createPartHost, type IPluginUnitDefinition } from '@migaia/part-host'
import { definePartTargetPlugin } from '@migaia/part-host/sdk'
import { routerPlugin } from '@migaia/part-plugin-router'
import { tanstackRouterPlugin } from '../src/index.ts'

/** Minimal target plugin so `codegen.test.ts` tests `tanstackRouterPlugin` emission in isolation. */
const stubTargetPlugin = definePartTargetPlugin({
  name: 'stub-target',
  target: {
    name: 'stub',
    emit: () => new Map()
  }
})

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

describe('@migaia/part-plugin-router-tanstack codegen', () => {
  it('emits runnable router.tsx exporting the canonical router interface with dynamic routes', async () => {
    /** Host with stub target, core router, and tanstack router plugins. */
    const host = await createPartHost({
      plugins: [stubTargetPlugin, routerPlugin(), tanstackRouterPlugin()]
    })
    /** Synthetic project payload with dynamic route metadata. */
    const project = {
      root: '/tmp/app',
      info: {
        org: 'acme',
        project: 'demo',
        engines: { router: 'tanstack' as const, context: 'tanstack' as const }
      },
      units: unitsFromDefinitions(host.definitions()),
      pages: [
        {
          id: 'project',
          path: 'pages/project.json',
          route: '/t/:tenant/w/:workspace/p/:project',
          guard: 'require-auth',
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
    /** Emitted router source. */
    const routerSrc = files.get('.generated/router.tsx') ?? ''
    expect(routerSrc).toContain('@migaia/part-plugin-router-tanstack/runtime')
    expect(routerSrc).toContain("import { run_require_auth } from './wiring.ts'")
    expect(routerSrc).toContain('type IRouteGuard')
    expect(routerSrc).toContain('guard: (ctx) => run_require_auth(ctx) as ReturnType<IRouteGuard>')
    expect(routerSrc).toContain('export function AppRouter')
    expect(routerSrc).toContain('useRouteParams')
    expect(routerSrc).toContain('useRouteContext')
    expect(routerSrc).toContain('navigate')
    expect(routerSrc).toContain('RouterLink')
    expect(routerSrc).toContain('RouterOutlet')
    expect(routerSrc).toContain('/t/:tenant/w/:workspace/p/:project')
    expect(routerSrc).toContain('contextEngine={props.contextEngine ?? "tanstack"}')

    /** Skips emitting router.tsx when project explicitly selects react-router. */
    const skippedFiles = host.codegen.emit(
      {
        ...project,
        info: { ...project.info, engines: { router: 'react-router' as const } }
      } as never,
      { nodes: [], edges: [], problems: [] } as never,
      { outDir: '.generated', dev: false }
    )
    expect(skippedFiles.has('.generated/router.tsx')).toBe(false)
    await host.dispose()
  })
})
