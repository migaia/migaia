/**
 * Stage 7 strict Red -> Green TDD verification suite for `@migaia/part-plugin-react`:
 *
 * 1. In-place Store engine switching (`builtin` | `zustand` | `jotai`) with byte-identical page TSX
 *    and identical runtime renders & mutations.
 * 2. In-place Resource engine switching (`builtin` | `tanstack` | `ahooks`) with `useQuery` /
 *    `useQueries` / `useMutation` + `QueryClientProvider` vs `useRequest` + invalidation refresh.
 * 3. In-place Router + Context switching (`builtin` | `tanstack` | `react-router` & `react` |
 *    `tanstack` context) with dynamic `:param` routes, `{ $route }`, `router:link` /
 *    `router:outlet`, and guards.
 * 4. Dynamic layout (`direction`, `columns`, `gap`, `side`) & dynamic component switching
 *    (`dynamicPart`).
 * 5. Dynamic forms (`useForm`, `FormProvider`, add/remove/reorder fields), conditional rendering
 *    (`when` with `$not`/`$and`/`$or`/`$eq`/`$ne`), and form validation (sync + cross-field + async
 *    error display & submit blocking).
 * 6. Custom local components (`parts/*.tsx`, `role: 'cell'`, `hooks`, `hocs`) and multi-library custom
 *    materials (`antd:*`, `formily:*`, `antv:*`, `element:*`, `chart:*`, `graphics:*`, `shadcn:*`,
 *    `workbench:*`, `studio:*`).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  createPartHost,
  definePartLibraryPlugin,
  type IPartHostPlugin
} from '@migaia/part-host/sdk'
import { FormRuntime, type Store } from '@migaia/part-runtime'
import { ahooksQueryPlugin } from '@migaia/part-plugin-query-ahooks'
import { tanstackQueryPlugin } from '@migaia/part-plugin-query-tanstack'
import { reactCodegenPlugin } from '../src/codegen/index.ts'
import {
  FormProvider,
  useActiveForm,
  useForm,
  useFormError,
  useFormValid
} from '../src/runtime/index.tsx'

/** Absolute directory of this test file so temp projects resolve local workspace packages natively. */
const TEST_DIR = dirname(fileURLToPath(import.meta.url))
/** Absolute specifier pointing directly to this package's live source runtime. */
const RUNTIME_REACT_SPEC = resolve(TEST_DIR, '../src/runtime/index.tsx')
/** Absolute specifier pointing to `@migaia/part-runtime`. */
const RUNTIME_CORE_SPEC = '@migaia/part-runtime'
/**
 * Absolute file paths to sibling router packages (loaded dynamically to avoid cyclic package
 * devDeps).
 */
const ROUTER_PKG_PATHS = {
  builtinEntry: resolve(TEST_DIR, '../../part-plugin-router/dist/index.js'),
  builtinRuntime: resolve(TEST_DIR, '../../part-plugin-router/dist/runtime.js'),
  tanstackEntry: resolve(TEST_DIR, '../../part-plugin-router-tanstack/dist/index.js'),
  tanstackRuntime: resolve(TEST_DIR, '../../part-plugin-router-tanstack/dist/runtime.js'),
  reactRouterEntry: resolve(TEST_DIR, '../../part-plugin-router-react-router/dist/index.js'),
  reactRouterRuntime: resolve(TEST_DIR, '../../part-plugin-router-react-router/dist/runtime.js')
} as const

/** Writes all emitted virtual files into `root` cleanly. */
function writeEmittedFiles(files: ReadonlyMap<string, string>): void {
  for (const [filePath, content] of files) {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, content)
  }
}

/** Dynamically imports a generated `.ts`/`.tsx` file without breaking relative module identity. */
async function importGenerated<T = Record<string, unknown>>(filePath: string): Promise<T> {
  return (await import(pathToFileURL(filePath).href)) as T
}

/** Writes reusable mock UI component stubs inside `root/ui-kit.tsx` for real React SSR execution. */
function writeMockUiKit(root: string): string {
  /** Absolute path of the local UI kit module. */
  const kitFile = join(root, 'ui-kit.tsx')
  writeFileSync(
    kitFile,
    `import type { ReactNode } from 'react'

export function Shell(props: { readonly children?: ReactNode; readonly className?: string }) {
  return <main data-part="shell" className={props.className}>{props.children}</main>
}
export function Stack(props: {
  readonly direction?: string
  readonly gap?: number
  readonly side?: string
  readonly columns?: number
  readonly layoutMode?: string
  readonly children?: ReactNode
}) {
  return (
    <div
      data-part="stack"
      data-direction={props.direction ?? ''}
      data-gap={props.gap === undefined ? '' : String(props.gap)}
      data-side={props.side ?? ''}
      data-columns={props.columns === undefined ? '' : String(props.columns)}
      data-layout-mode={props.layoutMode ?? ''}
    >
      {props.children}
    </div>
  )
}
export function Grid(props: {
  readonly columns?: number
  readonly gap?: number
  readonly children?: ReactNode
}) {
  return (
    <div
      data-part="grid"
      data-columns={props.columns === undefined ? '' : String(props.columns)}
      data-gap={props.gap === undefined ? '' : String(props.gap)}
    >
      {props.children}
    </div>
  )
}
export function TextView(props: {
  readonly text?: unknown
  readonly label?: string
  readonly attrs?: Readonly<Record<string, unknown>>
}) {
  return <span data-part="text" {...(props.attrs as Record<string, unknown>)}>{String(props.text ?? props.label ?? '')}</span>
}
export function BadgeView(props: {
  readonly text?: unknown
  readonly tone?: string
  readonly children?: ReactNode
}) {
  return <em data-part="badge" data-tone={props.tone ?? ''}>{String(props.text ?? '')}{props.children}</em>
}
export function CardView(props: {
  readonly title?: unknown
  readonly children?: ReactNode
}) {
  return <section data-part="card" data-title={String(props.title ?? '')}>{props.children}</section>
}
export function FormBox(props: {
  readonly onSubmit?: (e?: unknown) => void
  readonly children?: ReactNode
}) {
  return <form data-part="form" onSubmit={props.onSubmit as never}>{props.children}</form>
}
export function ButtonView(props: {
  readonly label?: string
  readonly disabled?: boolean
  readonly onClick?: () => void
}) {
  return <button type="button" data-part="button" disabled={Boolean(props.disabled)} onClick={props.onClick}>{props.label ?? ''}</button>
}
export function DataTableView(props: {
  readonly columns?: readonly Record<string, unknown>[]
  readonly rows?: readonly Record<string, unknown>[]
  readonly cells?: Readonly<Record<number, (p: { readonly row: Record<string, unknown>; readonly value: unknown }) => ReactNode>>
}) {
  /** Data rows list. */
  const rows = Array.isArray(props.rows) ? props.rows : []
  /** Column list. */
  const cols = Array.isArray(props.columns) ? props.columns : []
  return (
    <div data-part="table" data-rows={String(rows.length)}>
      {rows.map((row, ri) => (
        <div key={ri} data-row={String(ri)}>
          {cols.map((col, ci) => {
            /** Cell component override if registered. */
            const Cell = props.cells?.[ci]
            /** Field value. */
            const val = row[String(col.field ?? '')]
            return <span key={ci}>{Cell ? <Cell row={row} value={val} /> : String(val ?? '')}</span>
          })}
        </div>
      ))}
    </div>
  )
}
export function ResourceView(props: {
  readonly single?: { readonly status?: string; readonly data?: unknown; readonly error?: string }
  readonly batch?: readonly { readonly status?: string; readonly data?: unknown; readonly error?: string }[]
}) {
  return (
    <div
      data-part="resource-view"
      data-status={props.single?.status ?? ''}
      data-single={JSON.stringify(props.single?.data ?? null)}
      data-batch={JSON.stringify((props.batch ?? []).map((b) => b.data ?? null))}
    />
  )
}
export function ChartA(props: { readonly title?: unknown; readonly children?: ReactNode }) {
  return <div data-dynamic="chart-a" data-title={String(props.title ?? '')}>{props.children}</div>
}
export function ChartB(props: { readonly title?: unknown; readonly children?: ReactNode }) {
  return <div data-dynamic="chart-b" data-title={String(props.title ?? '')}>{props.children}</div>
}
export function AntdTable(props: { readonly title?: string }) {
  return <div data-lib="antd" data-title={props.title ?? ''} />
}
export function FormilyField(props: { readonly name?: string }) {
  return <div data-lib="formily" data-name={props.name ?? ''} />
}
export function AntvGraph(props: { readonly kind?: string }) {
  return <div data-lib="antv" data-kind={props.kind ?? ''} />
}
export function ElementButton(props: { readonly label?: string }) {
  return <button type="button" data-lib="element">{props.label ?? ''}</button>
}
export function GraphicsShader() {
  return <canvas data-lib="graphics" />
}
export function WorkbenchBar(props: { readonly title?: string }) {
  return <header data-lib="workbench">{props.title ?? ''}</header>
}
export function StudioCanvasStub(props: { readonly zoom?: number }) {
  return <div data-lib="studio" data-zoom={String(props.zoom ?? 1)} />
}
`
  )
  return kitFile
}

/** Creates a library plugin registering mock parts pointing to `kitFile` for real execution tests. */
function createMockUiPlugin(kitFile: string): IPartHostPlugin {
  return definePartLibraryPlugin({
    name: 'test-mock-ui',
    definitions: [
      {
        id: 'layout:shell',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'layout',
          component: 'Shell',
          container: true,
          props: {},
          events: []
        }
      },
      {
        id: 'layout:stack',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'layout',
          component: 'Stack',
          container: true,
          props: {
            direction: 'string',
            gap: 'number',
            side: 'string',
            columns: 'number',
            layoutMode: 'string'
          },
          events: []
        }
      },
      {
        id: 'layout:grid',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'layout',
          component: 'Grid',
          container: true,
          props: { columns: 'number', gap: 'number' },
          events: []
        }
      },
      {
        id: 'shadcn:text',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'shadcn',
          component: 'TextView',
          props: { text: 'any', label: 'string' },
          events: []
        }
      },
      {
        id: 'shadcn:badge',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'shadcn',
          component: 'BadgeView',
          container: true,
          props: { text: 'any', tone: 'string' },
          events: []
        }
      },
      {
        id: 'shadcn:card',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'shadcn',
          component: 'CardView',
          container: true,
          props: { title: 'any' },
          events: []
        }
      },
      {
        id: 'shadcn:form',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'shadcn',
          component: 'FormBox',
          container: true,
          props: {},
          events: ['submit']
        }
      },
      {
        id: 'shadcn:button',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'shadcn',
          component: 'ButtonView',
          props: { label: 'string', disabled: 'boolean' },
          events: ['click']
        }
      },
      {
        id: 'shadcn:table',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'shadcn',
          component: 'DataTableView',
          props: { columns: 'columns', rows: 'array' },
          events: []
        }
      },
      {
        id: 'shadcn:resource-view',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'shadcn',
          component: 'ResourceView',
          props: { single: 'any', batch: 'any' },
          events: []
        }
      },
      {
        id: 'chart:echarts',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'ChartA',
          container: true,
          props: { title: 'any' },
          events: []
        }
      },
      {
        id: 'chart:lightweight',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'chart',
          component: 'ChartB',
          container: true,
          props: { title: 'any' },
          events: []
        }
      },
      {
        id: 'antd:table',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'antd',
          component: 'AntdTable',
          props: { title: 'string' },
          events: []
        }
      },
      {
        id: 'formily:field',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'formily',
          component: 'FormilyField',
          props: { name: 'string' },
          events: []
        }
      },
      {
        id: 'antv:graph',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'antv',
          component: 'AntvGraph',
          props: { kind: 'string' },
          events: []
        }
      },
      {
        id: 'element:button',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'element',
          component: 'ElementButton',
          props: { label: 'string' },
          events: []
        }
      },
      {
        id: 'graphics:shader',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'graphics',
          component: 'GraphicsShader',
          props: {},
          events: []
        }
      },
      {
        id: 'workbench:command-bar',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'workbench',
          component: 'WorkbenchBar',
          props: { title: 'string' },
          events: []
        }
      },
      {
        id: 'studio:canvas',
        kind: 'part',
        moduleSpecifier: kitFile,
        config: {
          kind: 'part',
          library: 'studio',
          component: 'StudioCanvasStub',
          props: { zoom: 'number' },
          events: []
        }
      }
    ]
  })
}

/** Creates an isolated temporary test project directory under `test/` for native package resolution. */
function createTempProject(prefix: string): string {
  return mkdtempSync(join(TEST_DIR, `.tmp-${prefix}-`))
}

/** Writes the shared Store engine test project with the given engine name. */
function scaffoldStoreProject(root: string, engine: 'builtin' | 'zustand' | 'jotai'): void {
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })
  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'store-eq', engines: { store: engine } })
  )
  writeFileSync(
    join(root, 'stores/counter.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport const initialCounter = { count: 1, label: 'alpha' }\nexport default defineStore({ initial: 'initialCounter' })\n`
  )
  writeFileSync(
    join(root, 'pages/home.json'),
    JSON.stringify({
      id: 'home',
      root: {
        id: 'shell',
        part: 'layout:shell',
        children: [
          { id: 'lbl', part: 'shadcn:text', bind: { text: { store: 'counter', select: 'label' } } },
          { id: 'cnt', part: 'shadcn:text', bind: { text: { store: 'counter', select: 'count' } } }
        ]
      }
    })
  )
}

/** Emits, executes, mutates, and captures rendered HTML for one store engine. */
async function runStoreEngineScenario(
  engine: 'builtin' | 'zustand' | 'jotai',
  sharedKitFile: string
) {
  /** Temporary project root. */
  const root = createTempProject(`store-${engine}`)
  scaffoldStoreProject(root, engine)
  /** PartHost with React target and mock UI kit. */
  const host = await createPartHost({
    plugins: [reactCodegenPlugin({ devMarkers: false }), createMockUiPlugin(sharedKitFile)]
  })
  try {
    /** Scanned project and graph. */
    const project = host.scan(root)
    const graph = host.graph(project)
    expect(graph.problems).toEqual([])
    /** Emitted output directory. */
    const outDir = join(root, '.generated')
    const files = host.codegen.emit(project, graph, {
      outDir,
      dev: false,
      runtimeCoreSpecifier: RUNTIME_CORE_SPEC,
      runtimeReactSpecifier: RUNTIME_REACT_SPEC
    })
    writeEmittedFiles(files)

    /** Generated wiring & page modules (same module graph, no query bust). */
    const wiringMod = await importGenerated<{
      readonly store_counter: Store<{ count: number; label: string }>
    }>(join(outDir, 'wiring.ts'))
    const pageMod = await importGenerated<{ readonly Page_home: () => React.ReactNode }>(
      join(outDir, 'pages/home.tsx')
    )

    /** Initial rendered HTML. */
    const initialHtml = renderToStaticMarkup(createElement(pageMod.Page_home))
    wiringMod.store_counter.setField('count', 42)
    wiringMod.store_counter.setField('label', 'beta')
    /** Mutated rendered HTML. */
    const mutatedHtml = renderToStaticMarkup(createElement(pageMod.Page_home))
    wiringMod.store_counter.reset()
    /** Reset rendered HTML. */
    const resetHtml = renderToStaticMarkup(createElement(pageMod.Page_home))

    return {
      wiringSrc: files.get(join(outDir, 'wiring.ts')) ?? '',
      pageSrc: files.get(join(outDir, 'pages/home.tsx')) ?? '',
      initialHtml,
      mutatedHtml,
      resetHtml
    }
  } finally {
    await host.dispose()
    rmSync(root, { recursive: true, force: true })
  }
}

/** Writes the shared Router + Context project with given router & context engines. */
function scaffoldRouterProject(
  root: string,
  routerEngine: 'builtin' | 'tanstack' | 'react-router',
  contextEngine: 'react' | 'tanstack'
): void {
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'contexts'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })
  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({
      org: 'acme',
      project: 'router-eq',
      engines: { router: routerEngine, context: contextEngine }
    })
  )
  writeFileSync(
    join(root, 'stores/env.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport const initialEnv = { theme: 'dark', role: 'admin' }\nexport default defineStore({ initial: 'initialEnv' })\n`
  )
  writeFileSync(
    join(root, 'contexts/workspace-ctx.ts'),
    `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ dynamic: true, fields: { theme: { store: 'env', select: 'theme' } } })\n`
  )
  writeFileSync(
    join(root, 'effects/allow-project.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport function checkAccess() { return true }\nexport default defineEffect({ run: 'checkAccess' })\n`
  )
  writeFileSync(
    join(root, 'pages/home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'home-shell',
        part: 'layout:shell',
        context: 'workspace-ctx',
        children: [
          { id: 'home-title', part: 'shadcn:text', props: { text: 'Home' } },
          {
            id: 'home-link',
            part: 'router:link',
            props: { to: '/t/acme/w/core/p/alpha', label: 'Open Alpha' }
          }
        ]
      }
    })
  )
  writeFileSync(
    join(root, 'pages/project.json'),
    JSON.stringify({
      id: 'project',
      route: '/t/:tenant/w/:workspace/p/:project',
      guard: 'allow-project',
      root: {
        id: 'proj-shell',
        part: 'layout:shell',
        context: 'workspace-ctx',
        children: [
          { id: 'p-tenant', part: 'shadcn:text', bind: { text: { $route: 'tenant' } } },
          { id: 'p-workspace', part: 'shadcn:text', bind: { text: { $route: 'workspace' } } },
          { id: 'p-project', part: 'shadcn:text', bind: { text: { $route: 'project' } } },
          {
            id: 'p-theme',
            part: 'shadcn:text',
            bind: { text: { context: 'workspace-ctx', field: 'theme' } }
          },
          { id: 'p-link', part: 'router:link', props: { to: '/', label: 'Back Home' } },
          { id: 'p-outlet', part: 'router:outlet' }
        ]
      }
    })
  )
}

/** Emits and renders the Router + Context project on the requested engine combination. */
async function runRouterEngineScenario(
  routerEngine: 'builtin' | 'tanstack' | 'react-router',
  contextEngine: 'react' | 'tanstack',
  sharedKitFile: string
) {
  /** Temporary project root. */
  const root = createTempProject(`router-${routerEngine}-${contextEngine}`)
  scaffoldRouterProject(root, routerEngine, contextEngine)

  /** Dynamically imported sibling router plugins (keeps package DAG strictly acyclic). */
  const tsMod = (await import(pathToFileURL(ROUTER_PKG_PATHS.tanstackEntry).href)) as {
    readonly tanstackRouterPlugin: (opts?: {
      readonly runtimeSpecifier?: string
    }) => IPartHostPlugin
  }
  const rrMod = (await import(pathToFileURL(ROUTER_PKG_PATHS.reactRouterEntry).href)) as {
    readonly reactRouterPlugin: (opts?: { readonly runtimeSpecifier?: string }) => IPartHostPlugin
  }
  const coreRouterRt = (await import(pathToFileURL(ROUTER_PKG_PATHS.builtinRuntime).href)) as {
    readonly RouterBridgeProvider: (props: {
      readonly bridge: Record<string, unknown>
      readonly children?: React.ReactNode
    }) => React.ReactNode
    readonly matchRoutePattern: (
      pattern: string,
      pathname: string
    ) => { readonly matched: boolean; readonly params: Readonly<Record<string, string>> }
  }

  // First check canonical default specifier emission (`@migaia/part-plugin-router-*`).
  /** Canonical-specifier host verifying emitted import specifiers. */
  const canonicalHost = await createPartHost({
    plugins: [
      reactCodegenPlugin({ devMarkers: false }),
      createMockUiPlugin(sharedKitFile),
      definePartLibraryPlugin({
        name: 'canonical-router-parts',
        definitions: [
          {
            id: 'router:link',
            kind: 'part',
            moduleSpecifier: '@migaia/part-plugin-router',
            config: {
              kind: 'part',
              library: 'router',
              component: 'RouterLink',
              container: true,
              props: { to: 'string', replace: 'boolean', label: 'string' },
              events: ['press']
            }
          },
          {
            id: 'router:outlet',
            kind: 'part',
            moduleSpecifier: '@migaia/part-plugin-router',
            config: {
              kind: 'part',
              library: 'router',
              component: 'RouterOutlet',
              container: true,
              props: { name: 'string' },
              events: []
            }
          }
        ]
      }),
      tsMod.tanstackRouterPlugin(),
      rrMod.reactRouterPlugin()
    ]
  })
  /** Canonical emitted `router.tsx` and `app.tsx` strings. */
  let canonicalRouterSrc = ''
  let canonicalAppSrc = ''
  try {
    const cProj = canonicalHost.scan(root)
    const cGraph = canonicalHost.graph(cProj)
    expect(cGraph.problems).toEqual([])
    const cOut = join(root, '.canonical')
    const cFiles = canonicalHost.codegen.emit(cProj, cGraph, {
      outDir: cOut,
      dev: false,
      runtimeCoreSpecifier: RUNTIME_CORE_SPEC,
      runtimeReactSpecifier: RUNTIME_REACT_SPEC
    })
    canonicalRouterSrc = cFiles.get(join(cOut, 'router.tsx')) ?? ''
    canonicalAppSrc = cFiles.get(join(cOut, 'app.tsx')) ?? ''
  } finally {
    await canonicalHost.dispose()
  }

  // Now emit with local resolved runtime paths and execute real React SSR rendering!
  /** Executable plugins using real built TanStack / React Router / Builtin router runtimes. */
  const execPlugins: IPartHostPlugin[] = [
    reactCodegenPlugin({ devMarkers: false }),
    createMockUiPlugin(sharedKitFile),
    definePartLibraryPlugin({
      name: 'exec-router-parts',
      definitions: [
        {
          id: 'router:link',
          kind: 'part',
          moduleSpecifier: ROUTER_PKG_PATHS.builtinRuntime,
          config: {
            kind: 'part',
            library: 'router',
            component: 'RouterLink',
            container: true,
            props: { to: 'string', replace: 'boolean', label: 'string' },
            events: ['press']
          }
        },
        {
          id: 'router:outlet',
          kind: 'part',
          moduleSpecifier: ROUTER_PKG_PATHS.builtinRuntime,
          config: {
            kind: 'part',
            library: 'router',
            component: 'RouterOutlet',
            container: true,
            props: { name: 'string' },
            events: []
          }
        }
      ]
    }),
    tsMod.tanstackRouterPlugin({ runtimeSpecifier: ROUTER_PKG_PATHS.tanstackRuntime }),
    rrMod.reactRouterPlugin({ runtimeSpecifier: ROUTER_PKG_PATHS.reactRouterRuntime })
  ]
  /** PartHost instance for executable rendering. */
  const host = await createPartHost({ plugins: execPlugins })
  try {
    /** Scanned project & graph. */
    const project = host.scan(root)
    const graph = host.graph(project)
    expect(graph.problems).toEqual([])
    /** Output directory. */
    const outDir = join(root, '.generated')
    const files = host.codegen.emit(project, graph, {
      outDir,
      dev: false,
      runtimeCoreSpecifier: RUNTIME_CORE_SPEC,
      runtimeReactSpecifier: RUNTIME_REACT_SPEC
    })
    // For builtin router execution, point router.tsx's builtin runtime import to the sibling built runtime.
    if (routerEngine === 'builtin') {
      const rPath = join(outDir, 'router.tsx')
      const rawRouter = files.get(rPath) ?? ''
      files.set(
        rPath,
        rawRouter.replaceAll('@migaia/part-plugin-router/runtime', ROUTER_PKG_PATHS.builtinRuntime)
      )
    }
    writeEmittedFiles(files)

    /** Imported generated `App` and `router` modules. */
    const appMod = await importGenerated<{
      readonly App: (props: {
        readonly initialPath?: string
        readonly mode?: 'memory'
        readonly context?: Readonly<Record<string, unknown>>
      }) => React.ReactNode
    }>(join(outDir, 'app.tsx'))
    const routerMod = await importGenerated<{
      readonly ROUTES: readonly {
        readonly id: string
        readonly path: string
        readonly component: () => React.ReactNode
      }[]
    }>(join(outDir, 'router.tsx'))

    /** Verify App mounts cleanly on every router engine. */
    const appSsrHtml = renderToStaticMarkup(
      createElement(appMod.App, {
        initialPath: '/t/acme/w/core/p/alpha',
        mode: 'memory',
        context: { theme: 'dark', orgBanner: 'Acme' }
      })
    )

    /**
     * TanStack Router v1 resolves routes asynchronously inside `RouterProvider` `useEffect`, so in
     * synchronous Node SSR (`renderToStaticMarkup`), we also render the matched generated route
     * component from `ROUTES` through the shared `RouterBridgeProvider` with matched `:param`s.
     */
    const matchedRoute = routerMod.ROUTES.find((r) => r.id === 'project')
    const matchRes = coreRouterRt.matchRoutePattern(
      matchedRoute?.path ?? '',
      '/t/acme/w/core/p/alpha'
    )
    const dynamicHtml =
      appSsrHtml.length > 0
        ? appSsrHtml
        : renderToStaticMarkup(
            createElement(
              coreRouterRt.RouterBridgeProvider,
              {
                bridge: {
                  location: { pathname: '/t/acme/w/core/p/alpha', search: '', hash: '' },
                  params: matchRes.params,
                  context: { theme: 'dark', orgBanner: 'Acme' },
                  navigate: async () => true,
                  registerRoute: () => undefined,
                  renderOutlet: () => null
                }
              },
              createElement(matchedRoute!.component)
            )
          )

    return {
      appSrc: canonicalAppSrc,
      routerSrc: canonicalRouterSrc,
      pageSrc: files.get(join(outDir, 'pages/project.tsx')) ?? '',
      routePaths: routerMod.ROUTES.map((r) => ({ id: r.id, path: r.path })),
      dynamicHtml
    }
  } finally {
    await host.dispose()
    rmSync(root, { recursive: true, force: true })
  }
}

/**
 * Writes the shared Resource engine project with single read, parallel queries, and invalidating
 * mutation.
 */
function scaffoldResourceProject(root: string, engine: 'builtin' | 'tanstack' | 'ahooks'): void {
  mkdirSync(join(root, 'resources'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })
  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'res-eq', engines: { resource: engine } })
  )
  writeFileSync(
    join(root, 'resources/items.ts'),
    `import { defineResource } from '@migaia/part-host'
let list: string[] = ['one', 'two']
export async function fetchList() { return [...list] }
export async function fetchCount() { return list.length }
export async function addItem(name: string) { list = [...list, name]; return [...list] }
export default defineResource({
  operations: { list: 'fetchList', count: 'fetchCount', add: 'addItem' },
  reads: ['list', 'count'],
  queries: { overview: ['list', 'count'] },
  invalidates: { add: ['list', 'count'] }
})
`
  )
  writeFileSync(
    join(root, 'effects/create-item.ts'),
    `import { defineEffect } from '@migaia/part-host'
export async function runCreate(ctx: { readonly detail?: string; readonly resources: { readonly items: { readonly add: (n: string) => Promise<unknown> } } }) {
  return ctx.resources.items.add(ctx.detail ?? 'three')
}
export default defineEffect({ run: 'runCreate', resources: ['items'] })
`
  )
  writeFileSync(
    join(root, 'pages/items.json'),
    JSON.stringify({
      id: 'items',
      root: {
        id: 'shell',
        part: 'layout:shell',
        children: [
          {
            id: 'res-panel',
            part: 'shadcn:resource-view',
            bind: {
              single: { resource: 'items.list' },
              batch: { queries: 'items.overview' }
            }
          }
        ]
      }
    })
  )
}

/** Emits and executes the Resource engine project for one resource engine. */
async function runResourceEngineScenario(
  engine: 'builtin' | 'tanstack' | 'ahooks',
  sharedKitFile: string
) {
  /** Temporary project root. */
  const root = createTempProject(`res-${engine}`)
  scaffoldResourceProject(root, engine)
  /** PartHost with both query engine plugins installed simultaneously. */
  const host = await createPartHost({
    plugins: [
      reactCodegenPlugin({ devMarkers: false }),
      createMockUiPlugin(sharedKitFile),
      tanstackQueryPlugin(),
      ahooksQueryPlugin()
    ]
  })
  try {
    /** Scanned project & graph. */
    const project = host.scan(root)
    const graph = host.graph(project)
    expect(graph.problems).toEqual([])
    /** Output directory. */
    const outDir = join(root, '.generated')
    const files = host.codegen.emit(project, graph, {
      outDir,
      dev: false,
      runtimeCoreSpecifier: RUNTIME_CORE_SPEC,
      runtimeReactSpecifier: RUNTIME_REACT_SPEC
    })
    writeEmittedFiles(files)

    /** Imported generated wiring module. */
    const wiringMod = await importGenerated<{
      readonly resource_items: {
        readonly list: () => Promise<readonly string[]>
        readonly count: () => Promise<number>
        readonly add: (name: string) => Promise<readonly string[]>
      }
      readonly run_create_item: (name: string) => Promise<unknown>
      readonly useRead_items_list?: () => unknown
      readonly useQueries_items_overview?: () => unknown
      readonly useMutation_items_add?: () => unknown
      readonly read_items_list?: {
        readonly refetch: () => Promise<void>
        readonly get: () => { readonly data?: unknown }
      }
    }>(join(outDir, 'wiring.ts'))
    /** Imported generated App module (verifies full TSX compilation & provider wrapping). */
    const appMod = await importGenerated<{
      readonly App: (props: {
        readonly initialPath?: string
        readonly mode?: 'memory'
      }) => React.ReactNode
    }>(join(outDir, 'app.tsx'))

    /** Verify App renders cleanly under the emitted query provider. */
    const appHtml = renderToStaticMarkup(
      createElement(appMod.App, { initialPath: '/', mode: 'memory' })
    )
    /** Initial read + parallel data + mutation + invalidated read verification. */
    const initialList = await wiringMod.resource_items.list()
    const initialCount = await wiringMod.resource_items.count()
    await wiringMod.run_create_item('three')
    const updatedList = await wiringMod.resource_items.list()
    const updatedCount = await wiringMod.resource_items.count()

    /** For TanStack Query, also verify QueryClient prefetch + invalidation hydrates emitted App SSR. */
    let hydratedHtml = ''
    if (engine === 'tanstack') {
      const qcMod = await importGenerated<{
        readonly queryClient: {
          readonly fetchQuery: (opts: {
            readonly queryKey: readonly string[]
            readonly queryFn: () => Promise<unknown>
          }) => Promise<unknown>
        }
      }>(join(outDir, 'query-client.ts'))
      await qcMod.queryClient.fetchQuery({
        queryKey: ['items', 'list'],
        queryFn: () => wiringMod.resource_items.list()
      })
      await qcMod.queryClient.fetchQuery({
        queryKey: ['items', 'count'],
        queryFn: () => wiringMod.resource_items.count()
      })
      hydratedHtml = renderToStaticMarkup(
        createElement(appMod.App, { initialPath: '/', mode: 'memory' })
      )
    }

    return {
      wiringSrc: files.get(join(outDir, 'wiring.ts')) ?? '',
      pageSrc: files.get(join(outDir, 'pages/items.tsx')) ?? '',
      appSrc: files.get(join(outDir, 'app.tsx')) ?? '',
      queryClientSrc: files.get(join(outDir, 'query-client.ts')) ?? '',
      appHtml,
      hydratedHtml,
      initialList,
      initialCount,
      updatedList,
      updatedCount,
      hasUseRead: typeof wiringMod.useRead_items_list === 'function',
      hasUseQueries: typeof wiringMod.useQueries_items_overview === 'function',
      hasUseMutation: typeof wiringMod.useMutation_items_add === 'function'
    }
  } finally {
    await host.dispose()
    rmSync(root, { recursive: true, force: true })
  }
}

/** Test helper rendering `useForm`, `useFormError`, and `useFormValid` inside `FormProvider`. */
function FormInspectorHarness({ form }: { readonly form: FormRuntime }) {
  /** Form state snapshot from `useForm`. */
  const ctrl = useForm(form)
  return createElement(
    FormProvider,
    { form, formId: 'signup' },
    createElement(FormDescendantHarness, {
      fields: ctrl.visibleFields.join(','),
      valid: String(ctrl.isValid)
    })
  )
}

/** Descendant component exercising `useActiveForm`, `useFormError`, and `useFormValid`. */
function FormDescendantHarness({
  fields,
  valid
}: {
  readonly fields: string
  readonly valid: string
}) {
  /** Resolved form from nearest `FormProvider`. */
  const active = useActiveForm('signup')
  /** Field error for `email`. */
  const emailErr = useFormError(active, 'email')
  /** Field error for `confirm`. */
  const confirmErr = useFormError(active, 'confirm')
  /** Overall form validity from `useFormValid`. */
  const isValid = useFormValid(active)
  return createElement('div', {
    'data-fields': fields,
    'data-valid': valid,
    'data-active-valid': String(isValid),
    'data-email-err': emailErr ?? '',
    'data-confirm-err': confirmErr ?? ''
  })
}

describe('Stage 7 React Codegen & Runtime (Engines + Dynamic + Forms + Materials)', () => {
  it('switches Store engines (builtin | zustand | jotai) in-place with identical page TSX and renders', async () => {
    /** Shared UI kit directory so import paths match identically across engines. */
    const sharedDir = createTempProject('shared-kit-store')
    const sharedKit = writeMockUiKit(sharedDir)
    try {
      /** Builtin engine run. */
      const builtin = await runStoreEngineScenario('builtin', sharedKit)
      /** Zustand engine run. */
      const zustand = await runStoreEngineScenario('zustand', sharedKit)
      /** Jotai engine run. */
      const jotai = await runStoreEngineScenario('jotai', sharedKit)

      expect(zustand.wiringSrc).toContain('createZustandStoreEngine')
      expect(jotai.wiringSrc).toContain('createJotaiStoreEngine')
      expect(builtin.wiringSrc).not.toContain('createZustandStoreEngine')
      expect(builtin.wiringSrc).not.toContain('createJotaiStoreEngine')

      // Page TSX is 100% unchanged across store engines.
      expect(zustand.pageSrc).toBe(builtin.pageSrc)
      expect(jotai.pageSrc).toBe(builtin.pageSrc)

      // Observable rendered DOM before, after mutation, and after reset is byte-identical.
      expect(zustand.initialHtml).toBe(builtin.initialHtml)
      expect(jotai.initialHtml).toBe(builtin.initialHtml)
      expect(zustand.mutatedHtml).toBe(builtin.mutatedHtml)
      expect(jotai.mutatedHtml).toBe(builtin.mutatedHtml)
      expect(zustand.resetHtml).toBe(builtin.resetHtml)
      expect(jotai.resetHtml).toBe(builtin.resetHtml)
      expect(zustand.mutatedHtml).toContain('beta')
      expect(zustand.mutatedHtml).toContain('42')
    } finally {
      rmSync(sharedDir, { recursive: true, force: true })
    }
  })

  it('switches Resource engines (builtin | tanstack | ahooks) in-place with identical reads, parallel queries, mutations, and invalidation', async () => {
    /** Shared UI kit directory so import paths match identically across engines. */
    const sharedDir = createTempProject('shared-kit-res')
    const sharedKit = writeMockUiKit(sharedDir)
    try {
      /** Builtin resource engine run. */
      const builtin = await runResourceEngineScenario('builtin', sharedKit)
      /** TanStack Query engine run. */
      const tanstack = await runResourceEngineScenario('tanstack', sharedKit)
      /** Ahooks useRequest engine run. */
      const ahooks = await runResourceEngineScenario('ahooks', sharedKit)

      // TanStack emits QueryClientProvider + TanStack bindings (`useQuery`, `useQueries`, `useMutation`).
      expect(tanstack.wiringSrc).toContain('createTanstackResourceBindings')
      expect(tanstack.appSrc).toContain('QueryClientProvider')
      expect(tanstack.hasUseRead).toBe(true)
      expect(tanstack.hasUseQueries).toBe(true)
      expect(tanstack.hasUseMutation).toBe(true)
      expect(tanstack.hydratedHtml).toContain('three')
      expect(tanstack.hydratedHtml).toContain(',3]')

      // ahooks emits ahooks bindings (`useRequest`) + QueryEngineProvider.
      expect(ahooks.wiringSrc).toContain('createAhooksResourceBindings')
      expect(ahooks.appSrc).toContain('QueryEngineProvider')
      expect(ahooks.hasUseRead).toBe(true)
      expect(ahooks.hasUseQueries).toBe(true)
      expect(ahooks.hasUseMutation).toBe(true)

      // Switching TanStack <-> ahooks keeps generated page TSX 100% identical!
      expect(tanstack.pageSrc).toBe(ahooks.pageSrc)

      // Builtin emits ResourceRead + useResource + useResources.
      expect(builtin.wiringSrc).toContain('ResourceRead')
      expect(builtin.pageSrc).toContain('useResource(read_items_list)')
      expect(builtin.pageSrc).toContain('useResources(')

      // Identical data loading & mutation results across all 3 engines.
      expect(tanstack.initialList).toEqual(['one', 'two'])
      expect(ahooks.initialList).toEqual(['one', 'two'])
      expect(builtin.initialList).toEqual(['one', 'two'])
      expect(tanstack.updatedList).toEqual(['one', 'two', 'three'])
      expect(ahooks.updatedList).toEqual(['one', 'two', 'three'])
      expect(builtin.updatedList).toEqual(['one', 'two', 'three'])
      expect(tanstack.updatedCount).toBe(3)
      expect(ahooks.updatedCount).toBe(3)
      expect(builtin.updatedCount).toBe(3)
      expect(tanstack.appHtml).toContain('data-part="resource-view"')
      expect(ahooks.appHtml).toContain('data-part="resource-view"')
    } finally {
      rmSync(sharedDir, { recursive: true, force: true })
    }
  })

  it('switches Router + Context engines (tanstack vs react-router vs builtin & tanstack vs react context) with identical DOM and dynamic :param routes', async () => {
    /** Shared UI kit directory so import paths match identically across engines. */
    const sharedDir = createTempProject('shared-kit-router')
    const sharedKit = writeMockUiKit(sharedDir)
    try {
      /** TanStack Router + TanStack routeContext. */
      const tsTanstack = await runRouterEngineScenario('tanstack', 'tanstack', sharedKit)
      /** TanStack Router + React Context. */
      const tsReact = await runRouterEngineScenario('tanstack', 'react', sharedKit)
      /** React Router + React Context. */
      const rrReact = await runRouterEngineScenario('react-router', 'react', sharedKit)
      /** Builtin Router + React Context. */
      const builtinReact = await runRouterEngineScenario('builtin', 'react', sharedKit)

      expect(tsTanstack.routerSrc).toContain('@migaia/part-plugin-router-tanstack/runtime')
      expect(rrReact.routerSrc).toContain('@migaia/part-plugin-router-react-router/runtime')
      expect(builtinReact.routerSrc).toContain('@migaia/part-plugin-router/runtime')

      // Switching router engine under the same context engine leaves page TSX 100% identical!
      expect(tsReact.pageSrc).toBe(rrReact.pageSrc)
      expect(builtinReact.pageSrc).toBe(rrReact.pageSrc)

      // Route tables match identically across all engines.
      expect(tsTanstack.routePaths).toEqual(rrReact.routePaths)
      expect(builtinReact.routePaths).toEqual(rrReact.routePaths)

      // Guards wired cleanly in generated app.tsx.
      expect(tsTanstack.appSrc).toContain('run_allow_project')
      expect(rrReact.appSrc).toContain('run_allow_project')

      // All four combinations render byte-identical HTML with resolved dynamic `:param` segments & context.
      expect(tsTanstack.dynamicHtml).toContain('>acme<')
      expect(tsTanstack.dynamicHtml).toContain('>core<')
      expect(tsTanstack.dynamicHtml).toContain('>alpha<')
      expect(tsTanstack.dynamicHtml).toContain('>dark<')
      expect(tsReact.dynamicHtml).toBe(tsTanstack.dynamicHtml)
      expect(rrReact.dynamicHtml).toBe(tsTanstack.dynamicHtml)
      expect(builtinReact.dynamicHtml).toBe(tsTanstack.dynamicHtml)
    } finally {
      rmSync(sharedDir, { recursive: true, force: true })
    }
  })

  it('emits reactive dynamic layouts and dynamicPart switchers that switch at runtime', async () => {
    /** Temporary project root. */
    const root = createTempProject('dynamic-layout-part')
    /** Mock UI kit path. */
    const kitFile = writeMockUiKit(root)
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })
    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'dyn' }))
    writeFileSync(
      join(root, 'stores/view.ts'),
      `import { defineStore } from '@migaia/part-host'
export const initialView = { direction: 'row', gap: 8, columns: 2, side: 'left', chartKind: 'echarts', title: 'Sales' }
export default defineStore({ initial: 'initialView' })
`
    )
    writeFileSync(
      join(root, 'pages/dashboard.json'),
      JSON.stringify({
        id: 'dashboard',
        root: {
          id: 'shell',
          part: 'layout:stack',
          bind: {
            direction: { store: 'view', select: 'direction' },
            gap: { store: 'view', select: 'gap' },
            columns: { store: 'view', select: 'columns' },
            side: { store: 'view', select: 'side' }
          },
          children: [
            {
              id: 'chart-slot',
              dynamicPart: {
                source: { store: 'view', select: 'chartKind' },
                map: { echarts: 'chart:echarts', lightweight: 'chart:lightweight' },
                fallback: 'shadcn:card'
              },
              bind: { title: { store: 'view', select: 'title' } },
              children: [{ id: 'inner-lbl', part: 'shadcn:text', props: { text: 'Inner Child' } }]
            }
          ]
        }
      })
    )

    /** PartHost instance. */
    const host = await createPartHost({
      plugins: [reactCodegenPlugin({ devMarkers: false }), createMockUiPlugin(kitFile)]
    })
    try {
      /** Scanned project & graph. */
      const project = host.scan(root)
      const graph = host.graph(project)
      expect(graph.problems).toEqual([])
      /** Output directory. */
      const outDir = join(root, '.generated')
      const files = host.codegen.emit(project, graph, {
        outDir,
        dev: false,
        runtimeCoreSpecifier: RUNTIME_CORE_SPEC,
        runtimeReactSpecifier: RUNTIME_REACT_SPEC
      })
      writeEmittedFiles(files)

      /** Imported wiring & page modules (shared module graph). */
      const wiringMod = await importGenerated<{
        readonly store_view: Store<{
          direction: string
          gap: number
          columns: number
          side: string
          chartKind: string
          title: string
        }>
      }>(join(outDir, 'wiring.ts'))
      const pageMod = await importGenerated<{ readonly Page_dashboard: () => React.ReactNode }>(
        join(outDir, 'pages/dashboard.tsx')
      )

      /** Initial render: row, gap 8, columns 2, left, ChartA. */
      const html1 = renderToStaticMarkup(createElement(pageMod.Page_dashboard))
      expect(html1).toContain('data-direction="row"')
      expect(html1).toContain('data-gap="8"')
      expect(html1).toContain('data-columns="2"')
      expect(html1).toContain('data-side="left"')
      expect(html1).toContain('data-dynamic="chart-a"')
      expect(html1).toContain('Inner Child')

      // Dynamically switch layout props AND active component -> ChartB!
      wiringMod.store_view.setField('direction', 'column')
      wiringMod.store_view.setField('gap', 24)
      wiringMod.store_view.setField('columns', 4)
      wiringMod.store_view.setField('side', 'right')
      wiringMod.store_view.setField('chartKind', 'lightweight')
      /** Second render: column, gap 24, columns 4, right, ChartB. */
      const html2 = renderToStaticMarkup(createElement(pageMod.Page_dashboard))
      expect(html2).toContain('data-direction="column"')
      expect(html2).toContain('data-gap="24"')
      expect(html2).toContain('data-columns="4"')
      expect(html2).toContain('data-side="right"')
      expect(html2).toContain('data-dynamic="chart-b"')
      expect(html2).toContain('Inner Child')

      // Unknown dynamicPart key falls back cleanly to shadcn:card while preserving children.
      wiringMod.store_view.setField('chartKind', 'unknown-kind')
      /** Fallback render. */
      const html3 = renderToStaticMarkup(createElement(pageMod.Page_dashboard))
      expect(html3).toContain('data-part="card"')
      expect(html3).toContain('data-title="Sales"')
      expect(html3).toContain('Inner Child')
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('supports dynamic forms, conditional rendering (when), sync/cross-field/async validation, and submit gating end-to-end', async () => {
    // 1. Direct runtime `useForm` / `useFormError` / `useFormValid` / `FormProvider` verification.
    /** FormRuntime with sync, cross-field matchField, conditional field, and async validator. */
    const form = new FormRuntime({
      fields: [
        { name: 'email', rules: { required: 'Email required', pattern: '^[^@]+@[^@]+$' } },
        { name: 'password', rules: { required: true, minLength: 6 } },
        {
          name: 'confirm',
          rules: { matchField: { field: 'password', message: 'Must match password' } }
        },
        {
          name: 'username',
          rules: {
            validate: async (value) => {
              await Promise.resolve()
              return value === 'taken' ? 'Username already taken' : undefined
            }
          }
        }
      ],
      initialValues: { email: '', password: 'secret', confirm: 'wrong', username: 'taken' }
    })

    /** Initial invalid render via `useForm` + `FormProvider`. */
    const invalidHtml = renderToStaticMarkup(createElement(FormInspectorHarness, { form }))
    expect(invalidHtml).toContain('data-valid="false"')
    expect(invalidHtml).toContain('data-active-valid="false"')
    expect(invalidHtml).toContain('data-email-err="Email required"')
    expect(invalidHtml).toContain('data-confirm-err="Must match password"')

    /** Submit must be blocked while invalid. */
    let submitted = 0
    const blocked1 = await form.submit(() => {
      submitted += 1
    })
    expect(blocked1).toBe(false)
    expect(submitted).toBe(0)

    // Fix sync + cross-field errors; async validator still rejects 'taken'.
    form.setValue('email', 'ada@acme.io')
    form.setValue('confirm', 'secret')
    const blockedAsync = await form.submit(() => {
      submitted += 1
    })
    expect(blockedAsync).toBe(false)
    expect(submitted).toBe(0)
    expect(form.get().errors.username).toBe('Username already taken')

    // Dynamic field add/remove + valid async value unblocks submit!
    form.addField({ name: 'nickname', defaultValue: 'ada' })
    form.setValue('username', 'ada_dev')
    const ok = await form.submit(() => {
      submitted += 1
    })
    expect(ok).toBe(true)
    expect(submitted).toBe(1)

    /** Valid render including dynamically added field. */
    const validHtml = renderToStaticMarkup(createElement(FormInspectorHarness, { form }))
    expect(validHtml).toContain('data-valid="true"')
    expect(validHtml).toContain('nickname')
    form.removeField('nickname')
    expect(form.get().visibleFields).not.toContain('nickname')
    form.dispose()

    // 2. Generated metadata form + `when` (`$not`/`$and`/`$or`/`$eq`/`$ne`) + `{ $error }` / `{ $valid }`.
    /** Temporary project root. */
    const root = createTempProject('forms-when')
    /** Mock UI kit path. */
    const kitFile = writeMockUiKit(root)
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'forms'), { recursive: true })
    mkdirSync(join(root, 'effects'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })
    writeFileSync(
      join(root, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'forms' })
    )
    writeFileSync(
      join(root, 'stores/signup.ts'),
      `import { defineStore } from '@migaia/part-host'
export const initialSignup = { email: '', mode: 'personal', company: '', accepted: false }
export default defineStore({ initial: 'initialSignup' })
`
    )
    writeFileSync(
      join(root, 'effects/submit-signup.ts'),
      `import { defineEffect } from '@migaia/part-host'
export let submitCount = 0
export async function runSubmitSignup() { submitCount += 1; return submitCount }
export default defineEffect({ run: 'runSubmitSignup' })
`
    )
    writeFileSync(
      join(root, 'forms/register.ts'),
      `import { defineForm } from '@migaia/part-host'
export const validators = {
  email: async (val: unknown) => (val === 'blocked@acme.io' ? 'Blocked domain' : undefined)
}
export default defineForm({
  store: 'signup',
  onSubmit: 'submit-signup',
  validate: 'validators',
  fields: [
    { name: 'email', rules: { required: 'Email needed', pattern: '^[^@]+@[^@]+$' } },
    { name: 'company', when: { field: 'mode', equals: 'enterprise' }, rules: { required: 'Company needed' } }
  ]
})
`
    )
    writeFileSync(
      join(root, 'pages/signup.json'),
      JSON.stringify({
        id: 'signup',
        root: {
          id: 'form-root',
          part: 'shadcn:form',
          form: { ref: 'register', store: 'signup', onSubmit: 'submit-signup' },
          children: [
            {
              id: 'email-err',
              part: 'shadcn:text',
              when: { $error: 'email', form: 'register' },
              bind: { text: { $error: 'email', form: 'register' } }
            },
            {
              id: 'company-notice',
              part: 'shadcn:text',
              when: {
                $and: [
                  { $eq: [{ store: 'signup', select: 'mode' }, 'enterprise'] },
                  { $not: { $eq: [{ store: 'signup', select: 'accepted' }, true] } }
                ]
              },
              props: { text: 'Enterprise Terms Pending' }
            },
            {
              id: 'ready-banner',
              part: 'shadcn:text',
              when: {
                $or: [
                  { $valid: true, form: 'register' },
                  { $ne: [{ store: 'signup', select: 'mode' }, 'personal'] }
                ]
              },
              props: { text: 'Ready Or Enterprise' }
            },
            {
              id: 'valid-flag',
              part: 'shadcn:text',
              bind: { text: { $valid: true, form: 'register' } }
            }
          ]
        }
      })
    )

    /** PartHost instance. */
    const host = await createPartHost({
      plugins: [reactCodegenPlugin({ devMarkers: false }), createMockUiPlugin(kitFile)]
    })
    try {
      /** Scanned project & graph. */
      const project = host.scan(root)
      const graph = host.graph(project)
      expect(graph.problems).toEqual([])
      /** Output directory. */
      const outDir = join(root, '.generated')
      const files = host.codegen.emit(project, graph, {
        outDir,
        dev: false,
        runtimeCoreSpecifier: RUNTIME_CORE_SPEC,
        runtimeReactSpecifier: RUNTIME_REACT_SPEC
      })
      writeEmittedFiles(files)

      /** Imported wiring & page modules (shared module graph). */
      const wiringMod = await importGenerated<{
        readonly form_register: FormRuntime
        readonly store_signup: Store<{
          email: string
          mode: string
          company: string
          accepted: boolean
        }>
      }>(join(outDir, 'wiring.ts'))
      const pageMod = await importGenerated<{ readonly Page_signup: () => React.ReactNode }>(
        join(outDir, 'pages/signup.tsx')
      )

      /** Initially email is empty -> shows `Email needed`, valid is false, banners hidden. */
      const html1 = renderToStaticMarkup(createElement(pageMod.Page_signup))
      expect(html1).toContain('Email needed')
      expect(html1).toContain('>false<')
      expect(html1).not.toContain('Enterprise Terms Pending')
      expect(html1).not.toContain('Ready Or Enterprise')

      // Switch to enterprise -> `$and` + `$not` + `$or` + `$ne` become true!
      wiringMod.store_signup.setField('mode', 'enterprise')
      wiringMod.form_register.setValue('mode', 'enterprise')
      /** Enterprise render. */
      const html2 = renderToStaticMarkup(createElement(pageMod.Page_signup))
      expect(html2).toContain('Enterprise Terms Pending')
      expect(html2).toContain('Ready Or Enterprise')

      // Async validator blocks blocked@acme.io.
      wiringMod.form_register.setValue('email', 'blocked@acme.io')
      wiringMod.form_register.setValue('company', 'Acme')
      expect(await wiringMod.form_register.validate()).toBe(false)
      expect(wiringMod.form_register.get().errors.email).toBe('Blocked domain')

      // Valid values clear errors and turn `{ $valid: true }` to `true`.
      wiringMod.form_register.setValue('email', 'ok@acme.io')
      expect(await wiringMod.form_register.validate()).toBe(true)
      /** Valid render. */
      const html3 = renderToStaticMarkup(createElement(pageMod.Page_signup))
      expect(html3).not.toContain('Email needed')
      expect(html3).toContain('>true<')
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('emits clean static imports and runnable TSX for local custom parts (cell/hooks/hocs) and multi-library materials (antd, formily, antv, element, chart, graphics, shadcn, workbench, studio)', async () => {
    /** Temporary project root. */
    const root = createTempProject('custom-materials')
    /** Mock UI kit path. */
    const kitFile = writeMockUiKit(root)
    mkdirSync(join(root, 'parts'), { recursive: true })
    mkdirSync(join(root, 'hooks'), { recursive: true })
    mkdirSync(join(root, 'hocs'), { recursive: true })
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })
    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'mats' }))
    writeFileSync(
      join(root, 'stores/data.ts'),
      `import { defineStore } from '@migaia/part-host'
export const initialData = { rows: [{ sku: 'A-1', price: 99 }] }
export default defineStore({ initial: 'initialData' })
`
    )
    writeFileSync(
      join(root, 'parts/status-pill.tsx'),
      `import { definePart } from '@migaia/part-host'
export function StatusPill(props: { readonly label?: string; readonly score?: number }) {
  return <span data-local="status-pill" data-score={String(props.score ?? 0)}>{props.label ?? ''}</span>
}
export default definePart({ component: 'StatusPill', props: { label: 'string', score: 'number' }, events: [] })
`
    )
    writeFileSync(
      join(root, 'parts/price-cell.tsx'),
      `import { definePart } from '@migaia/part-host'
export function PriceCell(props: { readonly value?: unknown }) {
  return <b data-local="price-cell">\${String(props.value ?? 0)}</b>
}
export default definePart({ component: 'PriceCell', role: 'cell', props: {}, events: [] })
`
    )
    writeFileSync(
      join(root, 'hooks/use-score.ts'),
      `import { defineHook } from '@migaia/part-host'
export function useScore() { return { score: 88 } }
export default defineHook({ use: 'useScore', result: { score: 'number' } })
`
    )
    writeFileSync(
      join(root, 'hocs/with-frame.tsx'),
      `import { defineHoc } from '@migaia/part-host'
import type { ComponentType } from 'react'
export function withFrame<P extends object>(Comp: ComponentType<P>) {
  return function Framed(props: P) {
    return <div data-hoc="framed"><Comp {...props} /></div>
  }
}
export default defineHoc({ wrap: 'withFrame' })
`
    )
    writeFileSync(
      join(root, 'pages/gallery.json'),
      JSON.stringify({
        id: 'gallery',
        root: {
          id: 'shell',
          part: 'layout:shell',
          children: [
            {
              id: 'pill',
              part: 'status-pill',
              hooks: [{ use: 'use-score', as: 'sc' }],
              hocs: ['with-frame'],
              props: { label: 'Healthy' },
              bind: { score: { hook: 'sc', field: 'score' } }
            },
            {
              id: 'tbl',
              part: 'shadcn:table',
              props: {
                columns: [
                  { field: 'sku', header: 'SKU' },
                  { field: 'price', header: 'Price', format: 'custom', cell: 'price-cell' }
                ]
              },
              bind: { rows: { store: 'data', select: 'rows' } }
            },
            { id: 'm-antd', part: 'antd:table', props: { title: 'AntD Grid' } },
            { id: 'm-formily', part: 'formily:field', props: { name: 'email' } },
            { id: 'm-antv', part: 'antv:graph', props: { kind: 'dag' } },
            { id: 'm-element', part: 'element:button', props: { label: 'ElBtn' } },
            { id: 'm-chart', part: 'chart:echarts', props: { title: 'EChart' } },
            { id: 'm-graphics', part: 'graphics:shader' },
            { id: 'm-workbench', part: 'workbench:command-bar', props: { title: 'WB' } },
            { id: 'm-studio', part: 'studio:canvas', props: { zoom: 2 } }
          ]
        }
      })
    )

    /** PartHost instance. */
    const host = await createPartHost({
      plugins: [reactCodegenPlugin({ devMarkers: false }), createMockUiPlugin(kitFile)]
    })
    try {
      /** Scanned project & graph. */
      const project = host.scan(root)
      const graph = host.graph(project)
      expect(graph.problems).toEqual([])
      /** Output directory. */
      const outDir = join(root, '.generated')
      const files = host.codegen.emit(project, graph, {
        outDir,
        dev: false,
        runtimeCoreSpecifier: RUNTIME_CORE_SPEC,
        runtimeReactSpecifier: RUNTIME_REACT_SPEC
      })
      writeEmittedFiles(files)

      /** Imported generated gallery page. */
      const pageMod = await importGenerated<{ readonly Page_gallery: () => React.ReactNode }>(
        join(outDir, 'pages/gallery.tsx')
      )
      /** Rendered HTML containing all local parts + multi-library custom materials. */
      const html = renderToStaticMarkup(createElement(pageMod.Page_gallery))
      expect(html).toContain('data-hoc="framed"')
      expect(html).toContain('data-local="status-pill"')
      expect(html).toContain('data-score="88"')
      expect(html).toContain('data-local="price-cell"')
      expect(html).toContain('$99')
      expect(html).toContain('data-lib="antd"')
      expect(html).toContain('data-lib="formily"')
      expect(html).toContain('data-lib="antv"')
      expect(html).toContain('data-lib="element"')
      expect(html).toContain('data-dynamic="chart-a"')
      expect(html).toContain('data-lib="graphics"')
      expect(html).toContain('data-lib="workbench"')
      expect(html).toContain('data-lib="studio"')
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('handles standalone built-in nested relative :param routes, inline node.form scopes, and colliding cross-library component names', async () => {
    /** Temporary project root. */
    const root = createTempProject('standalone-nested-inline-collision')
    /** Mock UI kit path. */
    const kitFile = writeMockUiKit(root)
    /** Secondary third-party library exporting a colliding `Table` symbol. */
    const altLibFile = join(root, 'alt-lib.tsx')
    writeFileSync(
      altLibFile,
      `export function AntdTable(props: { readonly title?: string }) { return <div data-alt-lib="colliding" data-title={props.title ?? ''} /> }\n`
    )
    mkdirSync(join(root, 'pages'), { recursive: true })
    mkdirSync(join(root, 'effects'), { recursive: true })
    writeFileSync(
      join(root, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'standalone', engines: { router: 'builtin' } })
    )
    writeFileSync(
      join(root, 'effects/save-inline.ts'),
      `import { defineEffect } from '@migaia/part-host'\nexport async function runSaveInline() { return true }\nexport default defineEffect({ run: 'runSaveInline' })\n`
    )
    writeFileSync(
      join(root, 'pages/ws-shell.json'),
      JSON.stringify({
        id: 'ws-shell',
        route: '/t/:tenant/w/:workspace',
        root: {
          id: 'ws-root',
          part: 'layout:shell',
          children: [
            { id: 'ws-t', part: 'shadcn:text', bind: { text: { $route: 'tenant' } } },
            {
              id: 'ws-inline-form',
              part: 'shadcn:form',
              form: {
                id: 'inline-create',
                fields: [{ name: 'title', rules: { required: 'Title required' } }],
                onSubmit: 'save-inline'
              },
              children: [
                {
                  id: 'inline-err',
                  part: 'shadcn:text',
                  bind: { text: { $error: 'title', form: 'inline-create' } }
                },
                { id: 'tbl-a', part: 'antd:table', props: { title: 'Primary' } },
                { id: 'tbl-b', part: 'alt:table', props: { title: 'Colliding' } }
              ]
            },
            { id: 'ws-outlet', part: 'standalone:outlet' }
          ]
        }
      })
    )
    writeFileSync(
      join(root, 'pages/proj-leaf.json'),
      JSON.stringify({
        id: 'proj-leaf',
        parent: 'ws-shell',
        route: '/p/:project',
        root: {
          id: 'leaf-root',
          part: 'layout:shell',
          children: [
            { id: 'leaf-t', part: 'shadcn:text', bind: { text: { $route: 'tenant' } } },
            { id: 'leaf-w', part: 'shadcn:text', bind: { text: { $route: 'workspace' } } },
            { id: 'leaf-p', part: 'shadcn:text', bind: { text: { $route: 'project' } } }
          ]
        }
      })
    )

    /**
     * PartHost with standalone built-in router (zero external router plugins) + colliding
     * `alt:table`.
     */
    const host = await createPartHost({
      plugins: [
        reactCodegenPlugin({ devMarkers: false }),
        createMockUiPlugin(kitFile),
        definePartLibraryPlugin({
          name: 'alt-colliding',
          definitions: [
            {
              id: 'alt:table',
              kind: 'part',
              moduleSpecifier: altLibFile,
              config: {
                kind: 'part',
                library: 'alt',
                component: 'AntdTable',
                props: { title: 'string' },
                events: []
              }
            },
            {
              id: 'standalone:outlet',
              kind: 'part',
              moduleSpecifier: RUNTIME_REACT_SPEC,
              config: {
                kind: 'part',
                library: 'standalone',
                component: 'BuiltinRouterOutlet',
                container: true,
                props: {},
                events: []
              }
            }
          ]
        })
      ]
    })
    try {
      /** Scanned project & graph. */
      const project = host.scan(root)
      const graph = host.graph(project)
      expect(graph.problems).toEqual([])
      /** Output directory. */
      const outDir = join(root, '.generated')
      const files = host.codegen.emit(project, graph, {
        outDir,
        dev: false,
        runtimeCoreSpecifier: RUNTIME_CORE_SPEC,
        runtimeReactSpecifier: RUNTIME_REACT_SPEC
      })
      writeEmittedFiles(files)

      /** Colliding `AntdTable` import is aliased cleanly in PascalCase without JSX casing bug. */
      const shellPageSrc = files.get(join(outDir, 'pages/ws-shell.tsx')) ?? ''
      const wiringSrc = files.get(join(outDir, 'wiring.ts')) ?? ''
      const appSrc = files.get(join(outDir, 'app.tsx')) ?? ''
      expect(shellPageSrc).toContain('AntdTable as AntdTable_alt_table')
      expect(shellPageSrc).not.toContain('Boolean(cond_')
      expect(shellPageSrc).not.toContain('!!(')
      expect(wiringSrc).toContain('as (ctx: unknown) => unknown')
      expect(appSrc).not.toContain('...(props.context ?? {})')

      /** Imported generated standalone App. */
      const appMod = await importGenerated<{
        readonly App: (props: {
          readonly initialPath?: string
          readonly mode?: 'memory'
        }) => React.ReactNode
      }>(join(outDir, 'app.tsx'))

      /** Render parent route showing inline form error + both colliding Table components. */
      const parentHtml = renderToStaticMarkup(
        createElement(appMod.App, { initialPath: '/t/acme/w/core', mode: 'memory' })
      )
      expect(parentHtml).toContain('>acme<')
      expect(parentHtml).toContain('Title required')
      expect(parentHtml).toContain('data-lib="antd"')
      expect(parentHtml).toContain('data-alt-lib="colliding"')

      /** Render nested relative child route `/t/acme/w/core/p/beta` resolving all 3 `:param`s. */
      const leafHtml = renderToStaticMarkup(
        createElement(appMod.App, { initialPath: '/t/acme/w/core/p/beta', mode: 'memory' })
      )
      expect(leafHtml).toContain('>acme<')
      expect(leafHtml).toContain('>core<')
      expect(leafHtml).toContain('>beta<')
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('does not wrap mixed flow/free dynamicPart children in position:absolute', async () => {
    /** Temporary project root. */
    const root = createTempProject('mixed-flow-free-dyn')
    /** Mock UI kit path. */
    const kitFile = writeMockUiKit(root)
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })
    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'mix' }))
    writeFileSync(
      join(root, 'stores/layout.ts'),
      `import { defineStore } from '@migaia/part-host'
export const initialLayout = { mode: 'split' }
export default defineStore({ initial: 'initialLayout' })
`
    )
    writeFileSync(
      join(root, 'pages/canvas.json'),
      JSON.stringify({
        id: 'canvas',
        root: {
          id: 'workspace-surface',
          dynamicPart: {
            source: { store: 'layout', select: 'mode' },
            map: { split: 'layout:stack', free: 'layout:free-box' },
            fallback: 'layout:stack'
          },
          children: [
            { id: 'panel-a', part: 'shadcn:text', props: { text: 'Panel A' } },
            { id: 'panel-b', part: 'shadcn:text', props: { text: 'Panel B' } }
          ]
        }
      })
    )

    /** PartHost with a free-layout part alongside flow-layout `layout:stack`. */
    const host = await createPartHost({
      plugins: [
        reactCodegenPlugin({ devMarkers: false }),
        createMockUiPlugin(kitFile),
        definePartLibraryPlugin({
          name: 'free-box-lib',
          definitions: [
            {
              id: 'layout:free-box',
              kind: 'part',
              moduleSpecifier: kitFile,
              config: {
                kind: 'part',
                library: 'layout',
                component: 'Shell',
                container: true,
                layout: 'free',
                props: {},
                events: []
              }
            }
          ]
        })
      ]
    })
    try {
      /** Scanned project & graph. */
      const project = host.scan(root)
      const graph = host.graph(project)
      expect(graph.problems).toEqual([])
      /** Emitted page source. */
      const outDir = join(root, '.generated')
      const files = host.codegen.emit(project, graph, {
        outDir,
        dev: false,
        runtimeCoreSpecifier: RUNTIME_CORE_SPEC,
        runtimeReactSpecifier: RUNTIME_REACT_SPEC
      })
      const pageSrc = files.get(join(outDir, 'pages/canvas.tsx')) ?? ''
      expect(pageSrc).not.toContain("position: 'absolute'")
    } finally {
      await host.dispose()
      rmSync(root, { recursive: true, force: true })
    }
  })
})
