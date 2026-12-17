import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildAppClientBundle,
  buildGraph,
  checkProject,
  queryImpact,
  queryNode,
  queryOverview,
  queryTrace,
  scanProject,
  type IProject,
  type IProjectConfig
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'
import { FormRuntime, Store } from '@migaia/part-runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { runCreateProject } from '../metadata/effects/create-project.ts'

/** Canonical root of `apps/part-console`. */
const CONSOLE_APP_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

/** Canonical root of `apps/part-console/src`. */
const CONSOLE_SRC_ROOT = resolve(CONSOLE_APP_ROOT, 'src')

/** Canonical root of `apps/part-console/metadata`. */
const CONSOLE_METADATA_ROOT = resolve(CONSOLE_APP_ROOT, 'metadata')

/** Canonical path to the workspace `partom` CLI entry script. */
const PARTOM_CLI = resolve(CONSOLE_APP_ROOT, '../../packages/partom-cli/src/cli.ts')

/** Interchangeable engine selection applied in-memory without editing page metadata JSON. */
type IConsoleEngineOverride = {
  readonly router?: IProjectConfig['router']
  readonly store?: 'builtin' | 'zustand'
  readonly resource?: 'builtin' | 'tanstack' | 'ahooks'
}

/** Temporary output directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Applies optional router/store/resource engine overrides in memory without mutating page JSONs. */
function applyEngineOverrides(project: IProject, engines?: IConsoleEngineOverride): IProject {
  if (engines === undefined) return project
  const units = new Map(project.units)
  if (engines.store !== undefined) {
    const storeEmit = engines.store === 'builtin' ? undefined : engines.store
    for (const [key, unit] of units) {
      if (unit.config.kind !== 'store') continue
      units.set(key, { ...unit, config: { ...unit.config, emit: storeEmit } })
    }
  }
  if (engines.resource !== undefined) {
    const resEmit = engines.resource === 'builtin' ? undefined : engines.resource
    for (const [key, unit] of units) {
      if (unit.config.kind !== 'resource') continue
      units.set(key, { ...unit, config: { ...unit.config, emit: resEmit } })
    }
  }
  return {
    ...project,
    config: {
      ...project.config,
      ...(engines.router !== undefined ? { router: engines.router } : {})
    },
    units
  }
}

/** Scans, graphs, checks, and emits `apps/part-console/metadata` via shared `reactTarget`. */
async function emitConsoleViaSharedTarget(options?: {
  readonly dev?: boolean
  readonly engines?: IConsoleEngineOverride
}) {
  const scanned = await scanProject(CONSOLE_METADATA_ROOT)
  const project = applyEngineOverrides(scanned, options?.engines)
  const graph = buildGraph(project)
  const findings = checkProject(project)
  const files = reactTarget.emit(project, graph, {
    outDir: resolve(CONSOLE_SRC_ROOT, 'generated'),
    dev: options?.dev ?? false
  })
  return { project, graph, findings, files }
}

/** Engine matrix tested against the exact same console metadata with zero page JSON edits. */
const CONSOLE_ENGINE_MATRIX: readonly {
  readonly label: string
  readonly engines: IConsoleEngineOverride
  readonly expectedRouterImport: string
  readonly expectedStoreMarker: string
  readonly expectedResourceMarker: string
}[] = [
  {
    label: 'tanstack-router + zustand + tanstack-query',
    engines: {
      router: 'tanstack',
      store: 'zustand',
      resource: 'tanstack'
    },
    expectedRouterImport: '@migaia/part-plugin-router-tanstack',
    expectedStoreMarker: '@migaia/part-plugin-store-zustand',
    expectedResourceMarker: '@migaia/part-plugin-query-tanstack'
  },
  {
    label: 'react-router + builtin-store + ahooks',
    engines: {
      router: 'react-router',
      store: 'builtin',
      resource: 'ahooks'
    },
    expectedRouterImport: '@migaia/part-plugin-router-react-router',
    expectedStoreMarker: 'new Store(',
    expectedResourceMarker: '@migaia/part-plugin-query-ahooks'
  },
  {
    label: 'tanstack-router + builtin-store + builtin-resource',
    engines: {
      router: 'tanstack',
      store: 'builtin',
      resource: 'builtin'
    },
    expectedRouterImport: '@migaia/part-plugin-router-tanstack',
    expectedStoreMarker: 'new Store(',
    expectedResourceMarker: 'new ResourceRead('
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
    for (const entry of readdirSync(dir)) {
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

/** Finds an emitted virtual file by its POSIX suffix inside a generated file map. */
function emittedBySuffix(files: ReadonlyMap<string, string>, suffix: string): string {
  for (const [file, content] of files) {
    if (file.replace(/\\/g, '/').endsWith(suffix)) return content
  }
  return ''
}

describe('apps/part-console 100% metadata-driven codegen & cross-engine equivalence', () => {
  it('contains ZERO hand-written UI page TSX in apps/part-console/src/', () => {
    /** Non-generated `.tsx` files in `apps/part-console/src/`. */
    const tsxFiles = collectTsxFiles(CONSOLE_SRC_ROOT)
    expect(tsxFiles).toEqual(['client/main.tsx'])

    /** Thin bootstrap source of `src/client/main.tsx`. */
    const mainSource = readFileSync(join(CONSOLE_SRC_ROOT, 'client', 'main.tsx'), 'utf8')
    expect(mainSource).toContain("from '../generated/app.tsx'")
    expect(mainSource).toContain("from '../generated/boot.ts'")
    expect(mainSource).toContain('bootApp()')
    expect(mainSource).toContain('createRoot(')
    expect(mainSource).toContain('<App />')
    expect(mainSource).not.toContain('document.createElement(')
    expect(mainSource).not.toMatch(/<(div|main|section|form|button|input|table|h1|h2|p)\b/)
  })

  it('scans, graphs, checks, and emits all console pages plus declarative boot.ts via shared reactTarget', async () => {
    /** Prod-mode emission of the console metadata project. */
    const result = await emitConsoleViaSharedTarget({ dev: false })

    expect(result.graph.problems).toEqual([])
    expect(result.findings.filter((f) => f.level === 'error')).toEqual([])

    /** Overview summary across points, lines, and surfaces. */
    const overview = queryOverview(result.graph)
    expect([...overview.surfaces.pages].sort()).toEqual([
      'assets',
      'builds-envs',
      'console-layout',
      'data',
      'dev-gallery',
      'forgot-reset',
      'governance',
      'history',
      'invite-accept',
      'login',
      'materials-delivery',
      'members',
      'not-found',
      'platform-admin',
      'presets',
      'profile-outbox',
      'reset-link',
      'root-redirect',
      'select-tenant',
      'signup',
      'tenant-audit',
      'tenant-settings',
      'tenants',
      'workspace',
      'workspaces-projects'
    ])

    /** Ensure retired `workbench:*` namespace is completely absent from the console graph. */
    const retiredNodes = result.graph.nodes.filter((n) => n.key.includes('workbench:'))
    expect(retiredNodes).toEqual([])

    /** Verify every expected page TSX + wiring + app + declarative boot.ts was emitted cleanly. */
    expect(emittedBySuffix(result.files, '/devmap.json')).toBe('')
    expect(emittedBySuffix(result.files, '/app.tsx')).toContain(
      '/t/:tenant/w/:workspace/p/:project'
    )
    expect(emittedBySuffix(result.files, '/app.tsx')).toContain('/invite/:token')
    // The bare address opens the last-used organization (or sign-in) through the console's own
    // navigation, never account creation.
    expect(emittedBySuffix(result.files, '/app.tsx')).toMatch(
      /id: ["']root-redirect["'], path: ["']\/["']/
    )
    expect(emittedBySuffix(result.files, '/app.tsx')).not.toMatch(/redirect: ["']\/signup["']/)
    expect(emittedBySuffix(result.files, '/pages/root-redirect.tsx')).toContain(
      'run_navigate_home()'
    )
    expect(emittedBySuffix(result.files, '/wiring.ts')).toContain('store_session')
    const bootTs = emittedBySuffix(result.files, '/boot.ts')
    expect(bootTs).toContain('export function bootApp(): void')
    expect(bootTs).toContain('mirrorResourceRead')
    expect(bootTs).toContain('startConsoleClientSync')
    expect(bootTs).not.toContain('startDevAutoReload')
    expect(emittedBySuffix(result.files, '/pages/login.tsx')).toContain('ConsoleFormBox')
    expect(emittedBySuffix(result.files, '/pages/materials-delivery.tsx')).toContain(
      'ShadcnTableCell'
    )
    expect(emittedBySuffix(result.files, '/pages/workspaces-projects.tsx')).not.toContain(
      'data-node='
    )
    expect(emittedBySuffix(result.files, '/pages/builds-envs.tsx')).toContain('ts-pipeline')

    /**
     * Persistent fragment shell node lives on `console-layout`; materials page mounts its content
     * tree.
     */
    const layoutShell = queryNode(result.graph, 'console-layout', 'console-layout-shell')
    expect(layoutShell).toBeDefined()
    const matContent = queryNode(result.graph, 'materials-delivery', 'materials-delivery-content')
    expect(matContent).toBeDefined()
  })

  it('supports Agent point-line-surface trace & impact queries across copy-project and auth flows', async () => {
    /** Dev-mode emission verifying devmap & causal trace. */
    const result = await emitConsoleViaSharedTarget({ dev: true })

    /** Dev TSX should carry `data-node=` for Studio/Inspector reverse lookup. */
    const loginTsx = emittedBySuffix(result.files, '/pages/login.tsx')
    expect(loginTsx).toContain('data-node="login-submit-btn"')

    /** Point localization for the Login form on `/login`. */
    const loginForm = queryNode(result.graph, 'login', 'login-form')
    expect(loginForm?.part?.key).toBe('part:console-form-box')
    expect(loginForm?.events.map((e) => e.target.key)).toContain('effect:auth-login')

    /**
     * End-to-end causal trace: submitting `login-form` -> `effect:auth-login` -> `resource:catalog`
     * & `store:session`.
     */
    const trace = queryTrace(result.graph, 'login', 'login-form', 'submit')
    expect(trace).toBeDefined()
    expect(trace?.effects.map((e) => e.effect.key)).toContain('effect:auth-login')
    expect(trace?.calledResources.map((r) => r.key)).toEqual(['resource:catalog'])
    expect(trace?.mutatedStores.map((s) => s.key)).toContain('store:session')

    /** Blast-radius impact query on `store:session`. */
    const impact = queryImpact(result.graph, 'store:session')
    expect(impact).toBeDefined()
    expect(impact?.direct.some((d) => d.unit.key === 'derive:session-summary')).toBe(true)
  })

  it('switches Router, Store (Zustand/Builtin), and Resource (TanStack/ahooks/Builtin) with ZERO page JSON changes and generates via partom', async () => {
    /** Emitted page lists collected per engine matrix entry to assert identical page sets. */
    const emittedPageLists: string[][] = []
    for (const entry of CONSOLE_ENGINE_MATRIX) {
      /** Emission result for this engine combination. */
      const res = await emitConsoleViaSharedTarget({
        dev: false,
        engines: entry.engines
      })
      expect(res.graph.problems, entry.label).toEqual([])
      expect(
        res.findings.filter((f) => f.level === 'error'),
        entry.label
      ).toEqual([])

      /** Emitted wiring, app, boot, and page sources. */
      const wiring = emittedBySuffix(res.files, '/wiring.ts')
      const appTsx = emittedBySuffix(res.files, '/app.tsx')
      const bootTs = emittedBySuffix(res.files, '/boot.ts')
      const wpTsx = emittedBySuffix(res.files, '/pages/workspaces-projects.tsx')

      expect(appTsx, entry.label).toContain(entry.expectedRouterImport)
      expect(wiring, entry.label).toContain(entry.expectedStoreMarker)
      expect(appTsx + wiring + wpTsx, entry.label).toContain(entry.expectedResourceMarker)
      expect(bootTs, entry.label).toContain('export function bootApp(): void')

      emittedPageLists.push(
        [...res.files.keys()]
          .map((k) => k.replace(/\\/g, '/'))
          .filter((k) => k.includes('/pages/'))
          .sort()
      )
    }

    /** Every engine combination emits the exact same page modules. */
    expect(emittedPageLists[0]).toEqual(emittedPageLists[1])
    expect(emittedPageLists[1]).toEqual(emittedPageLists[2])

    /** Runtime store and model validation checks. */
    const store = new Store({ layoutMode: 'grid', gridColumns: 3, viewMode: 'table' })
    store.setField('layoutMode', 'list')
    expect(store.get().layoutMode).toBe('list')

    const form = new FormRuntime('login-model', {
      kind: 'model',
      fields: {
        loginEmail: {
          type: 'string',
          default: '',
          required: true,
          pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
          message: 'Enter a valid email address'
        },
        loginPassword: {
          type: 'string',
          default: '',
          required: true,
          minLength: 6,
          message: 'Password must be at least 6 characters'
        }
      }
    })
    expect(await form.submit()).toBe(false)
    form.setValue('loginEmail', 'ops@migaia.dev')
    form.setValue('loginPassword', 'secret123')
    expect(await form.submit()).toBe(true)

    /** Console action mutation test (`create-project`). */
    const sessionState: Record<string, unknown> = {
      activeTenant: 'acme',
      activeWorkspace: 'main',
      statusMessage: '',
      errorMessage: ''
    }
    const formsState: Record<string, unknown> = {
      newProjectId: 'billing-app',
      newProjectTitle: 'Billing App',
      newProjectPreset: 'nova-zinc',
      newProjectScope: '@billing',
      newProjectThemeMode: 'hybrid',
      newProjectEntryCss: 'main.css',
      projectIdError: ''
    }
    const mutations: {
      readonly path: string
      readonly payload: Readonly<Record<string, unknown>>
    }[] = []
    await runCreateProject({
      detail: { newProjectId: 'billing-app' },
      raise: (code: string): never => {
        throw new Error(code)
      },
      stores: {
        session: {
          get: () => sessionState,
          set: (next) => Object.assign(sessionState, next),
          update: (fn) => Object.assign(sessionState, fn(sessionState)),
          setField: (k, v) => {
            sessionState[k] = v
          }
        },
        forms: {
          get: () => formsState as never,
          set: (next) => Object.assign(formsState, next),
          update: (fn) => Object.assign(formsState, fn(formsState as never)),
          setField: (k, v) => {
            formsState[k as string] = v
          }
        },
        ui: { get: () => ({ newProjectKind: 'app' }), setField: () => undefined },
        catalog: { get: () => ({ workspaces: [{ id: 'main' }] }), setField: () => undefined }
      },
      resources: {
        catalog: {
          mutate: async (args?: {
            readonly path: string
            readonly payload: Readonly<Record<string, unknown>>
          }) => {
            if (args !== undefined) mutations.push(args)
            return {}
          }
        } as never
      }
    })
    expect(mutations).toHaveLength(2)
    expect(mutations[0]?.path).toBe('/api/t/acme/w/main/cmd/org.createProject')
    expect(mutations[1]?.path).toBe('/api/t/acme/w/main/p/billing-app/cmd/project.applyScaffold')
    // The scaffold payload uses the service contract: `packageScope` and a theme strategy object.
    expect(mutations[1]?.payload.packageScope).toBe('billing')
    expect(mutations[1]?.payload.themeStrategy).toEqual({ mode: 'hybrid', entryCss: 'main.css' })
    expect(sessionState.statusMessage).toBe('项目已创建')

    /** Generated console app written cleanly via canonical `partom generate` CLI. */
    const tmpOut = mkdtempSync(join(tmpdir(), 'part-console-partom-out-'))
    tempDirs.push(tmpOut)
    const cliRaw = execFileSync(
      'bun',
      [PARTOM_CLI, 'generate', '--project', CONSOLE_METADATA_ROOT, '--out', tmpOut, '--prod'],
      { encoding: 'utf8' }
    )
    const generated = JSON.parse(cliRaw) as {
      readonly ok: boolean
      readonly written: readonly string[]
    }
    expect(generated.ok).toBe(true)
    expect(generated.written.length).toBeGreaterThanOrEqual(12)
    expect(existsSync(join(tmpOut, 'boot.ts'))).toBe(true)

    /** Browser bundle of `src/client/main.tsx` via canonical `@migaia/part-host` Vite pipeline. */
    const built = await buildAppClientBundle({
      appDir: CONSOLE_APP_ROOT,
      entry: join(CONSOLE_SRC_ROOT, 'client', 'main.tsx'),
      dev: false
    })
    /** Bundled browser JavaScript source text. */
    const bundleText = new TextDecoder().decode(built.js)
    expect(bundleText.length).toBeGreaterThan(0)
    expect(bundleText).not.toContain('oxc-parser')
  }, 30_000)
})
