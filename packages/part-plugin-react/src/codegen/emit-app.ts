/**
 * Emits `router.tsx` and `app.tsx` for `@migaia/part-plugin-react/codegen`.
 *
 * Mounts the active interchangeable router engine (`builtin` | `tanstack` | `react-router`),
 * context engine (`react` | `tanstack`), dynamic `:param` routes with route guards, and active
 * query provider (`QueryClientProvider` for TanStack Query, `QueryEngineProvider` for ahooks).
 */
import { dirname, join } from 'node:path'
import type {
  ICodegenPage,
  ICodegenProject,
  IContextCodegenConfig
} from '@migaia/part-host/codegen'
import {
  ENGINE_RUNTIME_SPECIFIERS,
  fileHeader,
  ident,
  ImportCollector,
  projectHasRouterPlugin,
  relativeSpec,
  resolveContextEngine,
  resolvePageRoutePath,
  resolveRouterEngine,
  summarizeResourceEngines
} from './shared.ts'

/** Formats one route table entry literal for `router.tsx`. */
function formatRouterEntry(page: ICodegenPage, index: number): string {
  /** Normalized route path pattern. */
  const routePath = resolvePageRoutePath(page, index)
  /** Serialized fields for `IRouteRecord`. */
  const fields = [
    `id: ${JSON.stringify(page.id)}`,
    `path: ${JSON.stringify(routePath)}`,
    `component: Page_${ident(page.id)}`
  ]
  if (page.parent !== undefined) fields.push(`parent: ${JSON.stringify(page.parent)}`)
  if (page.guard !== undefined) {
    fields.push(`guard: (ctx: unknown) => run_${ident(page.guard)}(ctx) as never`)
  }
  if (page.dynamic !== undefined) fields.push(`dynamic: ${String(page.dynamic)}`)
  return `  { ${fields.join(', ')} }`
}

/**
 * Emits `router.tsx` exposing the canonical zero-diff router interface (`ROUTES`, `AppRouter`,
 * `useRouteParams`, `useRouteContext`, `useRouterLocation`, `navigate`, `RouterLink`,
 * `RouterOutlet`, `registerDynamicRoute`, `matchRoutePattern`).
 *
 * When `@migaia/part-plugin-router-tanstack` or `@migaia/part-plugin-router-react-router` is
 * installed on `PartHost`, its `onEmit` stage emits the same contract with its configured runtime
 * specifier.
 */
export function emitRouter(
  project: ICodegenProject,
  file: string,
  wiringFile: string,
  runtimeReact: string
): string {
  /** Active router engine. */
  const routerEngine = resolveRouterEngine(project)
  /** Active context engine. */
  const contextEngine = resolveContextEngine(project)
  /** True when the project relies on standalone built-in router fallback in `runtimeReact`. */
  const useStandaloneBuiltin = routerEngine === 'builtin' && !projectHasRouterPlugin(project)
  /** Runtime module specifier for the selected router engine. */
  const runtimeSpec =
    routerEngine === 'tanstack'
      ? ENGINE_RUNTIME_SPECIFIERS.routerTanstack
      : routerEngine === 'react-router'
        ? ENGINE_RUNTIME_SPECIFIERS.routerReactRouter
        : useStandaloneBuiltin
          ? runtimeReact
          : ENGINE_RUNTIME_SPECIFIERS.routerBuiltin

  /** Collected imports for `router.tsx`. */
  const imports = new ImportCollector()
  if (useStandaloneBuiltin) {
    imports.add(runtimeSpec, 'BuiltinAppRouter as EngineAppRouter')
    imports.add(runtimeSpec, 'builtinMatchRoutePattern as matchRoutePattern')
    imports.add(runtimeSpec, 'builtinNavigate as navigate')
    imports.add(runtimeSpec, 'builtinRegisterDynamicRoute as registerDynamicRoute')
    imports.add(runtimeSpec, 'BuiltinRouterLink as RouterLink')
    imports.add(runtimeSpec, 'BuiltinRouterOutlet as RouterOutlet')
    imports.add(runtimeSpec, 'useBuiltinRouteContext as useRouteContext')
    imports.add(runtimeSpec, 'useBuiltinRouteParams as useRouteParams')
    imports.add(runtimeSpec, 'useBuiltinRouterLocation as useRouterLocation')
    imports.add(runtimeSpec, 'type IBuiltinAppRouterProps as IAppRouterProps')
    imports.add(runtimeSpec, 'type IBuiltinRouteRecord as IRouteRecord')
  } else {
    imports.add(runtimeSpec, 'AppRouter as EngineAppRouter')
    imports.add(runtimeSpec, 'matchRoutePattern')
    imports.add(runtimeSpec, 'navigate')
    imports.add(runtimeSpec, 'registerDynamicRoute')
    imports.add(runtimeSpec, 'RouterLink')
    imports.add(runtimeSpec, 'RouterOutlet')
    imports.add(runtimeSpec, 'useRouteContext')
    imports.add(runtimeSpec, 'useRouteParams')
    imports.add(runtimeSpec, 'useRouterLocation')
    imports.add(runtimeSpec, 'type IAppRouterProps')
    imports.add(runtimeSpec, 'type IRouteRecord')
  }

  for (const page of project.pages) {
    imports.add(
      relativeSpec(file, join(dirname(file), 'pages', `${page.id}.tsx`)),
      `Page_${ident(page.id)}`
    )
    if (page.guard !== undefined) {
      imports.add(relativeSpec(file, wiringFile), `run_${ident(page.guard)}`)
    }
  }

  /** Route entry literals. */
  const routeEntries = project.pages.map((p, idx) => formatRouterEntry(p, idx))

  return `${fileHeader(project)}${imports.print()}

/** Generated route table from project page metadata. */
export const ROUTES: readonly IRouteRecord[] = [
${routeEntries.join(',\n')}
]

/** Props accepted by the generated \`AppRouter\` component. */
export type IGeneratedAppRouterProps = Partial<IAppRouterProps>

/** Generated ${routerEngine} router entry exposing the canonical zero-diff interface. */
export function AppRouter(props: IGeneratedAppRouterProps = {}) {
  return (
    <EngineAppRouter
      {...props}
      routes={props.routes ?? ROUTES}
      contextEngine={props.contextEngine ?? ${JSON.stringify(contextEngine)}}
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
}

/** Collects context unit descriptors declared in the project. */
function collectContextUnits(
  project: ICodegenProject
): readonly { readonly id: string; readonly config: IContextCodegenConfig }[] {
  /** Discovered context units. */
  const out: { readonly id: string; readonly config: IContextCodegenConfig }[] = []
  for (const unit of project.units.values()) {
    if (unit.config.kind === 'context') {
      out.push({ id: unit.id, config: unit.config })
    }
  }
  return out
}

/** Emits the generated `app.tsx` entry wiring router, context, guards, and query providers. */
export function emitApp(
  project: ICodegenProject,
  file: string,
  wiringFile: string,
  routerFile: string,
  queryClientFile: string,
  runtimeReact: string
): string {
  /** Collected imports for `app.tsx`. */
  const imports = new ImportCollector()
  /** Active context engine (`'react'` or `'tanstack'`). */
  const contextEngine = resolveContextEngine(project)
  /** Active resource engine summary. */
  const resSummary = summarizeResourceEngines(project)
  /** Declared context units. */
  const contextUnits = collectContextUnits(project)
  /** Pages declaring a route guard effect. */
  const guardedPages = project.pages.filter((p) => p.guard !== undefined)

  imports.add(relativeSpec(file, routerFile), 'AppRouter')
  imports.add(relativeSpec(file, routerFile), 'type IGeneratedAppRouterProps')

  /** Module-level setup lines placed above `export function App`. */
  const topLines: string[] = []
  /** Body lines inside `export function App`. */
  const bodyLines: string[] = []

  // Wire declared page guards into `APP_ROUTES` so guards run identically across all router engines.
  let routesPropExpr = 'props.routes'
  if (guardedPages.length > 0) {
    imports.add(relativeSpec(file, routerFile), 'ROUTES')
    /** Guard map entries keyed by page id. */
    const guardEntries: string[] = []
    for (const p of guardedPages) {
      if (!p.guard) continue
      imports.add(relativeSpec(file, wiringFile), `run_${ident(p.guard)}`)
      guardEntries.push(
        `  ${JSON.stringify(p.id)}: (ctx: unknown) => run_${ident(p.guard)}(ctx) as never`
      )
    }
    topLines.push(`/** Route guards bound from page metadata \`guard\` effects. */`)
    topLines.push(
      `const ROUTE_GUARDS: Readonly<Record<string, (ctx: unknown) => unknown>> = {\n${guardEntries.join(',\n')}\n}`
    )
    topLines.push(`/** Route table augmented with declared metadata route guards. */`)
    topLines.push(
      `const APP_ROUTES = ROUTES.map((route) => { if (route.guard) return route; const g = ROUTE_GUARDS[route.id]; return g ? { ...route, guard: g as never } : route })`
    )
    routesPropExpr = 'props.routes ?? APP_ROUTES'
  }

  // Wire reactive store-backed context values into `AppRouter` (for TanStack `routeContext` and React Context).
  let contextPropExpr = 'props.context'
  /** Dynamic React Context providers wrapping `<AppRouter>` when `contextEngine === 'react'`. */
  const dynamicReactProviders: { readonly ctxVar: string; readonly valVar: string }[] = []

  if (contextUnits.length > 0) {
    imports.add('react', 'useMemo')
    imports.add(runtimeReact, 'useSelect')
    /** Flat field entries merged into route context. */
    const mergedEntries: string[] = []
    /** Reactive hook dependencies for merged context. */
    const mergedDeps: string[] = ['props.context']
    for (const cu of contextUnits) {
      /** Per-context field entries for dynamic React Context provider. */
      const ctxEntries: string[] = []
      /** Per-context hook dependencies. */
      const ctxDeps: string[] = []
      for (const [field, src] of Object.entries(cu.config.fields)) {
        imports.add(relativeSpec(file, wiringFile), `store_${ident(src.store)}`)
        /** Local reactive field variable. */
        const v = `ctx_${ident(cu.id)}_${ident(field)}`
        bodyLines.push(
          `  const ${v} = useSelect(store_${ident(src.store)}, (s) => (s as Record<string, unknown>)[${JSON.stringify(src.select)}])`
        )
        mergedEntries.push(`${JSON.stringify(field)}: ${v}`)
        mergedDeps.push(v)
        ctxEntries.push(`${JSON.stringify(field)}: ${v}`)
        ctxDeps.push(v)
      }
      if (cu.config.dynamic && contextEngine === 'react') {
        imports.add(relativeSpec(file, wiringFile), `Context_${ident(cu.id)}`)
        /** Memoized context object for `<Context_<id>.Provider>`. */
        const valVar = `ctxVal_${ident(cu.id)}`
        bodyLines.push(
          `  const ${valVar} = useMemo(() => ({ ${ctxEntries.join(', ')}, ...props.context }), [${[...ctxDeps, 'props.context'].join(', ')}])`
        )
        dynamicReactProviders.push({ ctxVar: `Context_${ident(cu.id)}`, valVar })
      }
    }
    bodyLines.push(
      `  const mergedContext = useMemo(() => ({ ${mergedEntries.join(', ')}, ...props.context }), [${mergedDeps.join(', ')}])`
    )
    contextPropExpr = 'mergedContext'
  }

  /** Core `<AppRouter>` JSX expression. */
  let tree = `<AppRouter {...props} routes={${routesPropExpr}} context={${contextPropExpr}} contextEngine={props.contextEngine ?? ${JSON.stringify(contextEngine)}} />`

  for (const prov of dynamicReactProviders) {
    tree = `<${prov.ctxVar}.Provider value={${prov.valVar}}>${tree}</${prov.ctxVar}.Provider>`
  }

  // Wrap with active query provider(s): TanStack `QueryClientProvider` and/or ahooks `QueryEngineProvider`.
  if (resSummary.hasAhooks) {
    imports.add(ENGINE_RUNTIME_SPECIFIERS.queryAhooks, 'QueryEngineProvider as AhooksQueryProvider')
    if (resSummary.primary === 'ahooks' || !resSummary.hasTanstack) {
      imports.add(relativeSpec(file, queryClientFile), 'queryClient as ahooksQueryClient')
    } else {
      imports.add(relativeSpec(file, wiringFile), 'ahooksQueryClient')
    }
    tree = `<AhooksQueryProvider client={ahooksQueryClient}>${tree}</AhooksQueryProvider>`
  }
  if (resSummary.hasTanstack) {
    imports.add(ENGINE_RUNTIME_SPECIFIERS.queryTanstack, 'QueryClientProvider')
    if (resSummary.primary !== 'ahooks') {
      imports.add(relativeSpec(file, queryClientFile), 'queryClient as tanstackQueryClient')
    } else {
      imports.add(relativeSpec(file, wiringFile), 'tanstackQueryClient')
    }
    tree = `<QueryClientProvider client={tanstackQueryClient}>${tree}</QueryClientProvider>`
  }

  /** Assembled top-level section. */
  const topSection = topLines.length > 0 ? `${topLines.join('\n')}\n\n` : ''
  /** Assembled function body lines. */
  const bodySection = bodyLines.length > 0 ? `${bodyLines.join('\n')}\n` : ''

  return `${fileHeader(project)}${imports.print()}

${topSection}/** Props accepted by the generated root \`App\` component. */
export type IAppProps = IGeneratedAppRouterProps

/** Generated root application component. */
export function App(props: IAppProps = {}) {
${bodySection}  return ${tree}
}
`
}
