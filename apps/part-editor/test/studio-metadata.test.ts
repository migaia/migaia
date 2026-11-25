import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { queryNode, queryTrace, type IProjectEngines } from '@migaia/part-host'
import { createStoreEngine, FormRuntime, Store, type IStoreEngineKind } from '@migaia/part-runtime'
import { describe, expect, it } from 'vitest'
import {
  emitStudioMetadata,
  generateStudioMetadata,
  STUDIO_METADATA_ROOT
} from '../src/codegen-studio.ts'
import { runStudioAction } from '../metadata/effects/studio-action.ts'

/** Canonical root of `apps/part-editor/src`. */
const EDITOR_SRC_ROOT = resolve(fileURLToPath(new URL('../src', import.meta.url)))

/** Cross-engine matrix exercised against the self-hosted Studio metadata with zero page JSON edits. */
const STUDIO_ENGINE_MATRIX: readonly {
  readonly label: string
  readonly engines: IProjectEngines
  readonly expectedRouterImport: string
  readonly expectedStoreMarker: string
  readonly expectedResourceMarker: string
}[] = [
  {
    label: 'tanstack-router + tanstack-context + zustand + tanstack-query',
    engines: {
      router: 'tanstack',
      context: 'tanstack',
      store: 'zustand',
      resource: 'tanstack'
    },
    expectedRouterImport: '@migaia/part-plugin-router-tanstack',
    expectedStoreMarker: 'createZustandStoreEngine',
    expectedResourceMarker: '@migaia/part-plugin-query-tanstack'
  },
  {
    label: 'react-router + react-context + jotai + ahooks',
    engines: {
      router: 'react-router',
      context: 'react',
      store: 'jotai',
      resource: 'ahooks'
    },
    expectedRouterImport: '@migaia/part-plugin-router-react-router',
    expectedStoreMarker: 'createJotaiStoreEngine',
    expectedResourceMarker: '@migaia/part-plugin-query-ahooks'
  },
  {
    label: 'tanstack-router + react-context + builtin-store + builtin-resource',
    engines: {
      router: 'tanstack',
      context: 'react',
      store: 'builtin',
      resource: 'builtin'
    },
    expectedRouterImport: '@migaia/part-plugin-router-tanstack',
    expectedStoreMarker: 'new Store(',
    expectedResourceMarker: 'ResourceRead'
  }
]

/** Iteratively lists all non-generated `.tsx` files under `rootDir` in O(N). */
function collectNonGeneratedTsx(rootDir: string): readonly string[] {
  /** Stack of directories to visit. */
  const stack: string[] = [rootDir]
  /** Relative `.tsx` paths found. */
  const found: string[] = []
  while (stack.length > 0) {
    /** Directory currently visited. */
    const dir = stack.pop()!
    for (const entry of readdirSync(dir).sort()) {
      /** Full entry path. */
      const full = join(dir, entry)
      /** Filesystem stat for entry. */
      const st = statSync(full)
      if (st.isDirectory()) {
        if (entry === 'generated') continue
        stack.push(full)
      } else if (entry.endsWith('.tsx')) {
        found.push(relative(rootDir, full).replace(/\\/g, '/'))
      }
    }
  }
  return found
}

describe('apps/part-editor self-hosted Studio metadata (100% metadata-driven)', () => {
  it('contains ZERO hand-written UI page TSX in apps/part-editor/src/', () => {
    /** Non-generated `.tsx` files in `apps/part-editor/src/`. */
    const tsxFiles = collectNonGeneratedTsx(EDITOR_SRC_ROOT)
    expect(tsxFiles).toEqual(['client/main.tsx'])

    /** Thin bootstrap source of `src/client/main.tsx`. */
    const mainSource = readFileSync(join(EDITOR_SRC_ROOT, 'client', 'main.tsx'), 'utf8')
    expect(mainSource).toContain("from '../generated/app.tsx'")
    expect(mainSource).toContain('createRoot(')
    expect(mainSource).toContain('<App />')
    expect(mainSource).not.toContain('document.createElement(')
    expect(mainSource).not.toMatch(/<(div|main|section|form|button|input|table|h1|h2|p)\b/)
  })

  it('models dynamic route, dynamic layout (split/free-canvas), 4-library chart switcher, conditional inspector, and inspector form validation', async () => {
    /** Emitted self-hosted Studio project. */
    const result = await emitStudioMetadata({
      metadataRoot: STUDIO_METADATA_ROOT,
      outDir: 'src/generated',
      dev: true
    })

    expect(result.project.info.studio).toBe(true)
    expect(result.graph.problems).toEqual([])
    expect(result.findings.filter((f) => f.level === 'error')).toEqual([])

    /** Dynamic route manifest must declare `/t/:tenant/w/:workspace/p/:project/studio`. */
    const manifest = result.files.get('src/generated/routes.manifest.json') ?? ''
    expect(manifest).toContain('/t/:tenant/w/:workspace/p/:project/studio')
    expect(manifest).toContain('/t/:tenant/w/:workspace/p/:project/studio/palette')

    /**
     * Dynamic layout switcher (`layout:split` <-> `layout:free-canvas`) must record both targets in
     * graph.
     */
    const stageLayout = queryNode(result.graph, 'studio-workbench', 'studio-stage-layout')
    expect((stageLayout?.dynamicParts ?? []).map((p) => p.id).sort()).toEqual([
      'layout:free-canvas',
      'layout:split'
    ])

    /**
     * Dynamic chart switcher (`chart:echarts` | `chart:lightweight` | `chart:vega` |
     * `chart:recharts`).
     */
    const chartSwitch = queryNode(result.graph, 'studio-workbench', 'studio-chart-preview')
    expect((chartSwitch?.dynamicParts ?? []).map((p) => p.id).sort()).toEqual([
      'chart:echarts',
      'chart:lightweight',
      'chart:recharts',
      'chart:vega'
    ])

    /**
     * Causal trace from Save Draft button -> `effect:studio-action` -> `resource:studio-api` &
     * `store:editor`.
     */
    const trace = queryTrace(result.graph, 'studio-workbench', 'studio-save-draft-btn', 'press')
    expect(trace).toBeDefined()
    expect(trace?.effects.map((e) => e.effect.id)).toEqual(['studio-action'])
    expect(trace?.calledResources.map((r) => r.id)).toEqual(['studio-api'])
    expect(trace?.mutatedStores.map((s) => s.id)).toEqual(['editor'])

    /**
     * Emitted Studio workbench TSX wires all 4 chart subpaths, graphics shader, conditional
     * inspector, `$route`, and validation.
     */
    const workbenchTsx = result.files.get('src/generated/pages/studio-workbench.tsx') ?? ''
    expect(workbenchTsx).toContain('@migaia/part-plugin-chart/echarts')
    expect(workbenchTsx).toContain('@migaia/part-plugin-chart/lightweight')
    expect(workbenchTsx).toContain('@migaia/part-plugin-chart/vega')
    expect(workbenchTsx).toContain('@migaia/part-plugin-chart/recharts')
    expect(workbenchTsx).toContain('@migaia/part-plugin-graphics')
    expect(workbenchTsx).toContain('@migaia/part-plugin-studio')
    expect(workbenchTsx).toContain('useRouteParams')
    expect(workbenchTsx).toContain('/t/acme/w/main/p/demo-app/studio/palette')
    expect(workbenchTsx).not.toContain("position: 'absolute'")
    /** Emitted palette page links back to a valid studio route. */
    const paletteTsx = result.files.get('src/generated/pages/studio-palette.tsx') ?? ''
    expect(paletteTsx).toContain('/t/acme/w/main/p/demo-app/studio')
  })

  it('switches Studio engines across TanStack/React Router, Zustand/Jotai/Builtin, and TanStack/ahooks with zero page JSON edits and generates src/generated/', async () => {
    /** Emitted page lists per matrix entry. */
    const pageLists: string[][] = []
    for (const entry of STUDIO_ENGINE_MATRIX) {
      /** Emission result for this Studio engine combination. */
      const res = await emitStudioMetadata({
        metadataRoot: STUDIO_METADATA_ROOT,
        outDir: 'src/generated',
        dev: false,
        engines: entry.engines
      })
      expect(res.graph.problems, entry.label).toEqual([])
      expect(
        res.findings.filter((f) => f.level === 'error'),
        entry.label
      ).toEqual([])

      /** Emitted router source. */
      const routerTsx = res.files.get('src/generated/router.tsx') ?? ''
      /** Emitted wiring source. */
      const wiring = res.files.get('src/generated/wiring.ts') ?? ''
      /** Emitted app source. */
      const appTsx = res.files.get('src/generated/app.tsx') ?? ''
      /** Emitted studio workbench page. */
      const wbTsx = res.files.get('src/generated/pages/studio-workbench.tsx') ?? ''

      expect(routerTsx, entry.label).toContain(entry.expectedRouterImport)
      expect(wiring, entry.label).toContain(entry.expectedStoreMarker)
      if (entry.engines.resource === 'tanstack' || entry.engines.resource === 'ahooks') {
        expect(appTsx + wiring + wbTsx, entry.label).toContain(entry.expectedResourceMarker)
      } else {
        expect(wiring, entry.label).toContain(entry.expectedResourceMarker)
      }
      pageLists.push(
        [...res.files.keys()].filter((k) => k.startsWith('src/generated/pages/')).sort()
      )
    }
    expect(pageLists[0]).toEqual(pageLists[1])
    expect(pageLists[1]).toEqual(pageLists[2])

    /** Runtime store equivalence across `builtin`, `zustand`, and `jotai` for Studio state. */
    const engineKinds: readonly IStoreEngineKind[] = ['builtin', 'zustand', 'jotai']
    /** Recorded traces per store engine. */
    const traces: string[] = []
    for (const kind of engineKinds) {
      /** Studio state store on selected engine. */
      const store = new Store(
        { layoutMode: 'split', chartEngine: 'echarts', showInspector: true },
        {
          engine: createStoreEngine(kind, {
            layoutMode: 'split',
            chartEngine: 'echarts',
            showInspector: true
          })
        }
      )
      /** Observed snapshots. */
      const snaps: string[] = []
      const unsub = store.subscribe(() => {
        snaps.push(JSON.stringify(store.get()))
      })
      store.setField('layoutMode', 'free')
      store.setField('chartEngine', 'lightweight')
      store.setField('showInspector', false)
      unsub()
      traces.push(JSON.stringify({ final: store.get(), snaps }))
    }
    expect(traces[0]).toBe(traces[1])
    expect(traces[1]).toBe(traces[2])

    /** Runtime form validation proof matching `inspector-form` rules. */
    const inspectorForm = new FormRuntime({
      fields: [
        {
          name: 'propNodeId',
          defaultValue: '',
          rules: { required: 'Node ID is required', pattern: '^[a-z0-9][a-z0-9-]*$' }
        },
        {
          name: 'propTitle',
          defaultValue: '',
          rules: { required: 'Title is required', minLength: 2 }
        },
        {
          name: 'propHeight',
          defaultValue: '40',
          rules: { required: 'Height is required', min: 80, max: 2000 }
        }
      ]
    })
    /** Count of valid submits. */
    let applied = 0
    expect(
      await inspectorForm.submit(() => {
        applied += 1
      })
    ).toBe(false)
    expect(applied).toBe(0)
    expect(inspectorForm.get().errors.propNodeId).toBe('Node ID is required')
    expect(inspectorForm.get().errors.propHeight).toBeDefined()

    inspectorForm.setValue('propNodeId', 'hero-chart')
    inspectorForm.setValue('propTitle', 'Revenue Telemetry')
    inspectorForm.setValue('propHeight', '320')
    expect(
      await inspectorForm.submit(() => {
        applied += 1
      })
    ).toBe(true)
    expect(applied).toBe(1)
    inspectorForm.dispose()

    /** Validated `<form>` submit payload (no `action` field) must execute `save-prop` cleanly. */
    const editorState: Record<string, unknown> = {
      propNodeId: 'hero-chart',
      propTitle: 'Revenue Telemetry',
      propHeight: '320',
      propError: '',
      statusMessage: ''
    }
    /** Recorded Studio API mutations. */
    const studioMutations: {
      readonly path: string
      readonly payload: Readonly<Record<string, unknown>>
    }[] = []
    await runStudioAction({
      detail: { propNodeId: 'hero-chart', propTitle: 'Revenue Telemetry', propHeight: '320' },
      stores: {
        editor: {
          get: () => editorState,
          setField: (k, v) => {
            editorState[k] = v
          }
        }
      },
      resources: {
        'studio-api': {
          mutate: async (args) => {
            studioMutations.push(args)
            return { ok: true }
          }
        }
      }
    })
    expect(studioMutations).toHaveLength(1)
    expect(studioMutations[0]?.path).toBe('/api/cmd/draft.save')
    expect(editorState.statusMessage).toBe('prop-saved')

    /** Write generated Studio app to `apps/part-editor/src/generated/`. */
    const generated = await generateStudioMetadata({ dev: false })
    expect(generated.written.length).toBeGreaterThanOrEqual(5)

    /** Browser bundle of `src/client/main.tsx` mounting the generated Studio `App`. */
    const built = await Bun.build({
      entrypoints: [join(EDITOR_SRC_ROOT, 'client', 'main.tsx')],
      target: 'browser',
      format: 'esm',
      define: { 'process.env.NODE_ENV': '"production"' }
    })
    expect(built.success).toBe(true)
    /** Bundled browser JavaScript source text. */
    const bundleText = await built.outputs[0]!.text()
    expect(bundleText.length).toBeGreaterThan(0)
    expect(bundleText).not.toContain('oxc-parser')
  })
})
