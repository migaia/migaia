/**
 * `@migaia/part-plugin-router-tanstack/codegen`: Configurable `@migaia/part-host/sdk` plugin
 * emitting a runnable TanStack Router module (`router.tsx`) exporting the exact canonical router
 * contract (`AppRouter`, `useRouteParams`, `useRouteContext`, `useRouterLocation`, `navigate`,
 * `RouterLink`, `RouterOutlet`, `registerDynamicRoute`, `matchRoutePattern`).
 */
import {
  definePartLibraryPlugin,
  type IPartEmitPayload,
  type IPartHostPlugin
} from '@migaia/part-host/sdk'
import { resolvePageRoutePath } from '@migaia/part-plugin-router'

/** Options accepted by `tanstackRouterCodegenPlugin(options)`. */
export type ITanstackRouterCodegenPluginOptions = {
  /** Output router filename relative to `outDir` (default: `'router.tsx'`). */
  readonly routerFile?: string
  /** Optional TanStack Router `basepath`. */
  readonly basepath?: string
  /**
   * Optional runtime module specifier override (default:
   * `'@migaia/part-plugin-router-tanstack/runtime'`).
   */
  readonly runtimeSpecifier?: string
}

/** Optional engine settings carried on `project.info.engines`. */
type IProjectEnginesInfo = {
  readonly engines?: {
    readonly router?: string
    readonly context?: 'react' | 'tanstack'
  }
}

/** Optional dynamic route fields attached to scanned metadata pages. */
type IPageRouteMeta = {
  readonly id: string
  readonly route?: string
  readonly parent?: string
  readonly guard?: string
  readonly dynamic?: boolean
}

/** Sanitizes a page id into a valid identifier. */
function ident(id: string): string {
  return id.replace(/[^a-zA-Z0-9]/g, '_')
}

/** Serializes one route table entry literal for emitted `router.tsx`. */
function formatRouteEntry(rawPage: IPageRouteMeta, index: number): string {
  /** Resolved route path pattern. */
  const routePath = resolvePageRoutePath(rawPage, index)
  /** Object property segments. */
  const fields = [
    `id: ${JSON.stringify(rawPage.id)}`,
    `path: ${JSON.stringify(routePath)}`,
    `component: Page_${ident(rawPage.id)}`
  ]
  if (rawPage.parent !== undefined) fields.push(`parent: ${JSON.stringify(rawPage.parent)}`)
  if (rawPage.guard !== undefined && rawPage.guard.length > 0) {
    fields.push(`guard: (ctx) => run_${ident(rawPage.guard)}(ctx) as ReturnType<IRouteGuard>`)
  }
  if (rawPage.dynamic !== undefined) fields.push(`dynamic: ${String(rawPage.dynamic)}`)
  return `  { ${fields.join(', ')} }`
}

/** Creates a configurable TanStack Router engine plugin (`router:tanstack-*`). */
export function tanstackRouterCodegenPlugin(
  options: ITanstackRouterCodegenPluginOptions = {}
): IPartHostPlugin {
  /** Output filename relative to `outDir`. */
  const routerFile = options.routerFile ?? 'router.tsx'
  /** Runtime package specifier imported by generated `router.tsx`. */
  const runtimeSpec = options.runtimeSpecifier ?? '@migaia/part-plugin-router-tanstack/runtime'
  /** Default basepath literal when configured. */
  const basepathLine =
    options.basepath === undefined
      ? ''
      : `\n      basepath={props.basepath ?? ${JSON.stringify(options.basepath)}}`

  return definePartLibraryPlugin({
    name: 'part-router-tanstack',
    definitions: [
      {
        id: 'router:tanstack-link',
        kind: 'part',
        moduleSpecifier: runtimeSpec,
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
        id: 'router:tanstack-outlet',
        kind: 'part',
        moduleSpecifier: runtimeSpec,
        config: {
          kind: 'part',
          library: 'router',
          component: 'RouterOutlet',
          container: true,
          props: { name: 'string' },
          events: []
        }
      }
    ],
    onEmit(payload: IPartEmitPayload) {
      /** Project-level engine declarations if present. */
      const engines = (payload.project.info as IProjectEnginesInfo).engines
      if (engines?.router !== undefined && engines.router !== 'tanstack') return

      /**
       * Default context engine resolved from metadata (`'tanstack'` by default for TanStack
       * Router).
       */
      const defaultContextEngine = engines?.context === 'react' ? 'react' : 'tanstack'
      /** Page component imports. */
      const imports = payload.project.pages.map(
        (p) => `import { Page_${ident(p.id)} } from './pages/${p.id}.tsx'`
      )
      /** Deduplicated guard effect runner names referenced by pages. */
      const guardRunners = new Set<string>()
      for (const rawPage of payload.project.pages) {
        /** Guard effect id if declared on this page. */
        const guardId = (rawPage as IPageRouteMeta).guard
        if (guardId !== undefined && guardId.length > 0) {
          guardRunners.add(`run_${ident(guardId)}`)
        }
      }
      /** Optional guard runner import from `./wiring.ts`. */
      const guardImport =
        guardRunners.size > 0
          ? `\nimport { ${[...guardRunners].join(', ')} } from './wiring.ts'`
          : ''
      /** Optional `IRouteGuard` type import line when guards are present. */
      const guardTypeImport = guardRunners.size > 0 ? ',\n  type IRouteGuard' : ''
      /** Route entry literals. */
      const routeEntries = payload.project.pages.map((p, idx) =>
        formatRouteEntry(p as IPageRouteMeta, idx)
      )

      /** Complete runnable `router.tsx` module text. */
      const source = `// GENERATED by @migaia/part-plugin-router-tanstack/codegen. Do not edit.
import {
  AppRouter as TanstackAppRouter,
  matchRoutePattern,
  navigate,
  registerDynamicRoute,
  RouterLink,
  RouterOutlet,
  useRouteContext,
  useRouteParams,
  useRouterLocation,
  type IAppRouterProps${guardTypeImport},
  type IRouteRecord
} from ${JSON.stringify(runtimeSpec)}
${imports.join('\n')}${guardImport}

/** Generated route table from project page metadata. */
export const ROUTES: readonly IRouteRecord[] = [
${routeEntries.join(',\n')}
]

/** Props accepted by the generated \`AppRouter\` component. */
export type IGeneratedAppRouterProps = Partial<IAppRouterProps>

/** Generated TanStack Router entry exposing the canonical zero-diff router interface. */
export function AppRouter(props: IGeneratedAppRouterProps = {}) {
  return (
    <TanstackAppRouter
      {...props}
      routes={props.routes ?? ROUTES}
      contextEngine={props.contextEngine ?? ${JSON.stringify(defaultContextEngine)}}${basepathLine}
    />
  )
}

export {
  matchRoutePattern,
  navigate,
  registerDynamicRoute,
  RouterLink,
  RouterOutlet,
  useRouteContext,
  useRouteParams,
  useRouterLocation
}
`
      payload.files.set(`${payload.options.outDir}/${routerFile}`, source)
    }
  })
}
