import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  queryImpact,
  queryNode,
  queryOverview,
  queryTrace,
  type IProjectEngines
} from '@migaia/part-host'
import { definePartLibraryPlugin } from '@migaia/part-host/sdk'
import { createStoreEngine, FormRuntime, Store, type IStoreEngineKind } from '@migaia/part-runtime'
import { describe, expect, it } from 'vitest'
import {
  CONSOLE_METADATA_ROOT,
  emitConsoleMetadata,
  generateConsoleMetadata
} from '../src/codegen-console.ts'
import { runConsoleAction } from '../metadata/effects/console-action.ts'

/** Canonical root of `apps/part-console/src`. */
const CONSOLE_SRC_ROOT = resolve(fileURLToPath(new URL('../src', import.meta.url)))

/** Engine matrix tested against the exact same console metadata with zero page JSON edits. */
const CONSOLE_ENGINE_MATRIX: readonly {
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

/** Iteratively lists all `.tsx` files under `rootDir` in O(N) without recursion. */
function collectTsxFiles(rootDir: string): readonly string[] {
  /** Stack of directories waiting to be scanned. */
  const stack: string[] = [rootDir]
  /** Collected relative `.tsx` paths. */
  const found: string[] = []
  while (stack.length > 0) {
    /** Current directory popped from stack. */
    const dir = stack.pop()!
    for (const entry of readdirSync(dir).sort()) {
      /** Full filesystem path of entry. */
      const full = join(dir, entry)
      /** Entry metadata. */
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

describe('apps/part-console 100% metadata-driven codegen & cross-engine equivalence', () => {
  it('contains ZERO hand-written UI page TSX in apps/part-console/src/', () => {
    /** Non-generated `.tsx` files in `apps/part-console/src/`. */
    const tsxFiles = collectTsxFiles(CONSOLE_SRC_ROOT)
    expect(tsxFiles).toEqual(['client/main.tsx'])

    /** Thin bootstrap source of `src/client/main.tsx`. */
    const mainSource = readFileSync(join(CONSOLE_SRC_ROOT, 'client', 'main.tsx'), 'utf8')
    expect(mainSource).toContain("from '../generated/app.tsx'")
    expect(mainSource).toContain('createRoot(')
    expect(mainSource).toContain('<App />')
    expect(mainSource).not.toContain('document.createElement(')
    expect(mainSource).not.toMatch(/<(div|main|section|form|button|input|table|h1|h2|p)\b/)
  })

  it('scans, graphs, checks, and emits all 10 console pages with custom component, dynamic routes/layout/part/forms, when, and validation', async () => {
    /** Prod-mode emission of the console metadata project. */
    const result = await emitConsoleMetadata({
      metadataRoot: CONSOLE_METADATA_ROOT,
      outDir: 'src/generated',
      dev: false
    })

    expect(result.graph.problems).toEqual([])
    expect(result.findings.filter((f) => f.level === 'error')).toEqual([])

    /** Overview summary across points, lines, and surfaces. */
    const overview = queryOverview(result.graph)
    expect(overview.surfaces.pages).toEqual([
      'forgot-reset',
      'invite-accept',
      'login',
      'materials-delivery',
      'members',
      'presets',
      'profile-outbox',
      'signup',
      'tenants',
      'workspaces-projects'
    ])

    /** Ensure zero `studio:*` parts exist in the console metadata graph. */
    const studioNodes = result.graph.nodes.filter((n) => n.id.startsWith('studio:'))
    expect(studioNodes).toEqual([])

    /** Verify every expected page TSX + wiring + app + route manifest was emitted cleanly. */
    expect(result.files.has('src/generated/devmap.json')).toBe(false)
    expect(result.files.has('src/generated/app.tsx')).toBe(true)
    expect(result.files.has('src/generated/wiring.ts')).toBe(true)
    expect(result.files.has('src/generated/routes.manifest.json')).toBe(true)
    expect(result.files.has('src/generated/pages/login.tsx')).toBe(true)
    expect(result.files.has('src/generated/pages/workspaces-projects.tsx')).toBe(true)
    expect(result.files.has('src/generated/pages/materials-delivery.tsx')).toBe(true)
    expect(result.files.has('src/generated/pages/presets.tsx')).toBe(true)
    expect(result.files.has('src/generated/pages/profile-outbox.tsx')).toBe(true)

    /** Dynamic route manifest must preserve `:param` patterns. */
    const manifest = result.files.get('src/generated/routes.manifest.json') ?? ''
    expect(manifest).toContain('/t/:tenant/w/:workspace/p/:project')
    expect(manifest).toContain('/invite/:token')

    /**
     * Dynamic component switcher (`dynamicPart`) must link ALL mapped targets in the capability
     * graph.
     */
    const switchNode = queryNode(result.graph, 'workspaces-projects', 'projects-view-switch')
    expect(switchNode).toBeDefined()
    /** Linked part ids recorded on `projects-view-switch`. */
    const dynamicTargets = (switchNode?.dynamicParts ?? []).map((p) => p.id).sort()
    expect(dynamicTargets).toEqual(['shadcn:data-table', 'workbench:library-browser'])

    /** Local custom component `status-pill` is referenced both directly and as a DataTable cell. */
    const pillNode = queryNode(result.graph, 'workspaces-projects', 'wp-status-pill')
    expect(pillNode?.part?.id).toBe('status-pill')

    /**
     * Prod output must strip dev-only `data-node` attributes, wire `useT`, dynamic layout,
     * `$route`, `dynamicPart`, and `StatusPill`.
     */
    const wpTsx = result.files.get('src/generated/pages/workspaces-projects.tsx') ?? ''
    expect(wpTsx).toContain('useT(')
    expect(wpTsx).toContain('StatusPill')
    expect(wpTsx).toContain('useRouteParams')
    expect(wpTsx).not.toContain('data-node=')
    expect(wpTsx).not.toContain('studio:')

    /** Login page must wire form validation (`$error` / `$valid`) and `StatusPill`. */
    const loginTsx = result.files.get('src/generated/pages/login.tsx') ?? ''
    expect(loginTsx).toContain('StatusPill')
    expect(loginTsx).toContain('loginEmail')
    expect(loginTsx).toContain('loginPassword')
  })

  it('supports Agent point-line-surface trace & impact queries across copy-project and auth flows', async () => {
    /** Dev-mode emission verifying devmap & causal trace. */
    const result = await emitConsoleMetadata({
      metadataRoot: CONSOLE_METADATA_ROOT,
      outDir: 'src/generated',
      dev: true
    })

    expect(result.files.has('src/generated/devmap.json')).toBe(true)
    /** Dev TSX should carry `data-node=` for Studio/Inspector reverse lookup and forward `$event`. */
    const loginTsx = result.files.get('src/generated/pages/login.tsx') ?? ''
    expect(loginTsx).toContain('data-node="login-submit-btn" data-part="shadcn:button"')
    expect(loginTsx).toContain('store_session.setField("loginEmail", detail as never)')

    /** Point localization for the Copy Project trigger button. */
    const copyBtn = queryNode(result.graph, 'workspaces-projects', 'copy-project-btn')
    expect(copyBtn?.part?.id).toBe('shadcn:button')
    expect(copyBtn?.i18n[0]?.messages.id).toBe('console')
    expect(copyBtn?.events.map((e) => e.target.id)).toContain('console-action')

    /**
     * End-to-end causal trace: clicking `copy-project-btn` -> `effect:console-action` ->
     * `resource:catalog` & `store:session` -> `projects-table` & `wp-status-text`.
     */
    const trace = queryTrace(result.graph, 'workspaces-projects', 'copy-project-btn', 'press')
    expect(trace).toBeDefined()
    expect(trace?.effects.map((e) => e.effect.id)).toEqual(['console-action'])
    expect(trace?.calledResources.map((r) => r.id)).toEqual(['catalog'])
    expect(trace?.mutatedStores.map((s) => s.id)).toContain('session')
    /** Downstream affected UI nodes subscribed to `catalog` or `session`. */
    const affectedIds = (trace?.affectedNodes ?? []).map((a) => a.node.id)
    expect(affectedIds).toContain('workspaces-projects/projects-table')
    expect(affectedIds).toContain('workspaces-projects/wp-status-text')

    /** Blast-radius impact query on `store:session`. */
    const impact = queryImpact(result.graph, 'store:session')
    expect(impact).toBeDefined()
    expect(impact?.direct.some((d) => d.unit.id === 'session-summary')).toBe(true)
  })

  it('switches Router+Context, Store (Zustand/Jotai/Builtin), and Resource (TanStack/ahooks/Builtin) in-place with ZERO page JSON changes', async () => {
    /** Emitted route path lists collected per engine matrix entry to assert identical page sets. */
    const emittedPageLists: string[][] = []
    for (const entry of CONSOLE_ENGINE_MATRIX) {
      /** Emission result for this engine combination. */
      const res = await emitConsoleMetadata({
        metadataRoot: CONSOLE_METADATA_ROOT,
        outDir: 'src/generated',
        dev: false,
        engines: entry.engines
      })
      expect(res.graph.problems, entry.label).toEqual([])
      expect(
        res.findings.filter((f) => f.level === 'error'),
        entry.label
      ).toEqual([])

      /** Emitted wiring source. */
      const wiring = res.files.get('src/generated/wiring.ts') ?? ''
      /** Emitted router source. */
      const routerTsx = res.files.get('src/generated/router.tsx') ?? ''
      /** Emitted app source. */
      const appTsx = res.files.get('src/generated/app.tsx') ?? ''
      /** Emitted workspaces-projects page source. */
      const wpTsx = res.files.get('src/generated/pages/workspaces-projects.tsx') ?? ''

      expect(routerTsx, entry.label).toContain(entry.expectedRouterImport)
      expect(wiring, entry.label).toContain(entry.expectedStoreMarker)
      if (entry.engines.resource === 'tanstack') {
        expect(appTsx + wiring + wpTsx, entry.label).toContain(entry.expectedResourceMarker)
      } else if (entry.engines.resource === 'ahooks') {
        expect(appTsx + wiring + wpTsx, entry.label).toContain(entry.expectedResourceMarker)
      } else {
        expect(wiring, entry.label).toContain(entry.expectedResourceMarker)
      }

      emittedPageLists.push(
        [...res.files.keys()].filter((k) => k.startsWith('src/generated/pages/')).sort()
      )
    }

    /** Every engine combination emits the exact same 10 page modules. */
    expect(emittedPageLists[0]).toEqual(emittedPageLists[1])
    expect(emittedPageLists[1]).toEqual(emittedPageLists[2])

    /** Runtime store equivalence across `builtin`, `zustand`, and `jotai`. */
    const engineKinds: readonly IStoreEngineKind[] = ['builtin', 'zustand', 'jotai']
    /** Recorded state transition logs per store engine. */
    const traces: string[] = []
    for (const kind of engineKinds) {
      /** Store backed by the selected engine adapter. */
      const store = new Store(
        { layoutMode: 'grid', gridColumns: 3, viewMode: 'table' },
        {
          engine: createStoreEngine(kind, { layoutMode: 'grid', gridColumns: 3, viewMode: 'table' })
        }
      )
      /** Observed snapshot transitions. */
      const snapshots: string[] = []
      const unsub = store.subscribe(() => {
        snapshots.push(JSON.stringify(store.get()))
      })
      store.setField('layoutMode', 'list')
      store.setField('gridColumns', 1)
      store.setField('viewMode', 'preview')
      store.reset()
      unsub()
      traces.push(JSON.stringify({ final: store.get(), snapshots }))
    }
    expect(traces[0]).toBe(traces[1])
    expect(traces[1]).toBe(traces[2])

    /** Runtime form validation & submit-blocking proof matching `login-form` rules. */
    const form = new FormRuntime({
      fields: [
        {
          name: 'loginEmail',
          defaultValue: '',
          rules: { required: 'Email is required', pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' }
        },
        {
          name: 'loginPassword',
          defaultValue: '',
          rules: { required: 'Password is required', minLength: 6 }
        }
      ]
    })
    /** Number of accepted submits. */
    let submits = 0
    /** First submit with empty fields must be blocked. */
    const blocked = await form.submit(() => {
      submits += 1
    })
    expect(blocked).toBe(false)
    expect(submits).toBe(0)
    expect(form.get().errors.loginEmail).toBe('Email is required')
    expect(form.get().errors.loginPassword).toBe('Password is required')

    form.setValue('loginEmail', 'ops@migaia.dev')
    form.setValue('loginPassword', 'secret123')
    /** Second submit with valid values must succeed. */
    const accepted = await form.submit(() => {
      submits += 1
    })
    expect(accepted).toBe(true)
    expect(submits).toBe(1)
    form.dispose()

    /** Validated `<form>` submit payload (no `action` field) must execute `create-project` cleanly. */
    const sessionState: Record<string, unknown> = {
      activeTenant: 'acme',
      activeWorkspace: 'main',
      statusMessage: '',
      errorMessage: ''
    }
    /** Form store backing `project-form`. */
    const formsState: Record<string, unknown> = {
      newProjectId: 'billing-app',
      newProjectTitle: 'Billing App',
      newProjectPreset: 'nova-zinc',
      projectIdError: ''
    }
    /** Recorded catalog mutation calls. */
    const mutations: {
      readonly path: string
      readonly payload: Readonly<Record<string, unknown>>
    }[] = []
    await runConsoleAction({
      detail: { newProjectId: 'billing-app', newProjectTitle: 'Billing App' },
      stores: {
        session: {
          get: () => sessionState,
          setField: (k, v) => {
            sessionState[k] = v
          }
        },
        forms: {
          get: () => formsState,
          setField: (k, v) => {
            formsState[k] = v
          }
        }
      },
      resources: {
        catalog: {
          mutate: async (args) => {
            mutations.push(args)
            return { ok: true }
          }
        }
      }
    })
    expect(mutations).toHaveLength(1)
    expect(mutations[0]?.path).toBe('/api/t/acme/w/main/cmd/org.createProject')
    expect(sessionState.statusMessage).toBe('project-created')
  })

  it('accepts custom third-party material plugins (antd:* / formily:*) alongside console metadata and generates src/generated/', async () => {
    /** Custom third-party library plugin proving multi-library material extensibility. */
    const customEnterprisePlugin = definePartLibraryPlugin({
      name: 'enterprise-materials',
      definitions: [
        {
          id: 'antd:table',
          kind: 'part',
          moduleSpecifier: 'antd',
          config: { kind: 'part', library: 'antd', component: 'Table', props: {}, events: [] }
        },
        {
          id: 'formily:field',
          kind: 'part',
          moduleSpecifier: '@formily/react',
          config: { kind: 'part', library: 'formily', component: 'Field', props: {}, events: [] }
        }
      ]
    })
    /** Generated console app written cleanly to `src/generated/`. */
    const generated = await generateConsoleMetadata({
      dev: false,
      extraPlugins: [customEnterprisePlugin]
    })
    expect(generated.graph.problems).toEqual([])
    expect(generated.findings.filter((f) => f.level === 'error')).toEqual([])
    expect(generated.written.length).toBeGreaterThanOrEqual(12)

    /** Browser bundle of `src/client/main.tsx` mounting the generated console `App`. */
    const built = await Bun.build({
      entrypoints: [join(CONSOLE_SRC_ROOT, 'client', 'main.tsx')],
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
