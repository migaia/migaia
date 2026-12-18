/**
 * Router codegen emitter (`plugins/router/emitter.ts`):
 *
 * - `emitRouterApp(project, appFile, engine)` generates a complete `.generated/app.tsx` wiring lazy
 *   pages, nested `parent` layouts, `:param` routes, `redirect`, 404 fallback, page `title`, route
 *   `loader`/`action`/`guard`/`leaveGuard`/`scroll`/`prefetch`, `preloadRoute` registry, and either
 *   `plugins/router-react-router/runtime.tsx` or `plugins/router-tanstack/runtime.tsx`.
 * - `routeLayerEmitter` (`ILayerEmitter`) handles `{ $route: ... }` bindings (params, `query.*`,
 *   `data`, `pathname`) and `{ navigate: ..., query?, replace?, scroll? }` event steps.
 */
import { dirname, join } from 'node:path'
import { handlerProp } from '@migaia/part-plugin-react'
import {
  fileHeader,
  ident,
  Imports,
  RUNTIME_BROWSER,
  spec,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '@migaia/part-plugin-react'
import { chainOf, isI18nRef, type IPage, type IPageNode, type IProject } from '@migaia/part-host'
import {
  appendRouteExtraFields,
  emitNavigateStepStatement,
  emitRouteBindingExpr,
  ROUTER_EXTRAS_FILE,
  type INavigateStep
} from './emitter-extras.ts'
import { createRouterError, RouterErrorCode } from './error-code.ts'
import { normalizePathname } from './match.ts'
import { RouterEngine, type IPageRouteMeta } from './types.ts'

/** Absolute path to the workspace `plugins/` directory containing router adapters. */
const ROUTER_TYPES_FILE = '@migaia/part-plugin-router/runtime'
const REACT_ROUTER_RUNTIME = '@migaia/part-plugin-router-react-router/runtime'
const TANSTACK_ROUTER_RUNTIME = '@migaia/part-plugin-router-tanstack/runtime'

export type { INavigateStep }

/** Declarative route parameter/state binding (`{ $route: '<selector>' }` or `{ $route: true }`). */
export type IRouteBinding = {
  /** Route selector (`'<param>'`, `'query.<k>'`, `'data'`, `'pathname'`, or `true` for full state). */
  readonly $route: string | true
}

/** True when a binding object is a route binding (`{ $route: ... }`). */
export function isRouteBinding(value: unknown): value is IRouteBinding {
  return typeof value === 'object' && value !== null && '$route' in value
}

/** True when an event step object is a router navigation step (`{ navigate: ... }`). */
export function isNavigateStep(step: unknown): step is INavigateStep {
  return typeof step === 'object' && step !== null && 'navigate' in step
}

/**
 * True when a step is a plain navigation step without step-level control flow
 * (`when`/`else`/`into`/`then`/`catch`).
 */
export function isPlainNavigateStep(step: unknown): step is INavigateStep {
  if (!isNavigateStep(step)) return false
  /** Raw step record checked for event-chain control-flow fields. */
  const raw = step as Record<string, unknown>
  return (
    raw.when === undefined &&
    raw.else === undefined &&
    raw.into === undefined &&
    raw.then === undefined &&
    raw.catch === undefined
  )
}

/** Emits a single `navigateRoute(...)` statement and registers its import on `ctx`. */
export function emitNavigateStep(ctx: IPageEmitCtx, step: INavigateStep): string {
  return emitNavigateStepStatement(ctx, step)
}

/**
 * Reads optional router metadata (`route`, `parent`, `redirect`, `title`, `lazy`, extras) from a
 * page.
 */
function readPageMeta(page: IPage): IPageRouteMeta {
  return page
}

/** Resolves the route pattern of a scanned page from explicit `route` or page id conventions. */
function resolveRoutePath(page: IPage, meta: IPageRouteMeta): string {
  if (typeof meta.route === 'string' && meta.route.trim().length > 0) {
    return normalizePathname(meta.route)
  }
  if (page.id === 'index' || page.id === 'home') return '/'
  return `/${page.id}`
}

/** True when a page declares a 404 fallback route (`id` is `not-found`/`404` or `route` is `*`). */
function isNotFoundPage(page: IPage, meta: IPageRouteMeta): boolean {
  if (meta.redirect !== undefined) return false
  return page.id === 'not-found' || page.id === '404' || meta.route?.trim() === '*'
}

/** Collects all page ids referenced as another page's `parent` in O(n). */
function collectParentIds(pages: readonly IPage[]): ReadonlySet<string> {
  /** Set of layout parent page ids (eagerly imported to avoid layout flash). */
  const parents = new Set<string>()
  for (const page of pages) {
    /** Optional parent id declared on this page. */
    const parent = readPageMeta(page).parent
    if (typeof parent === 'string' && parent.length > 0) parents.add(parent)
  }
  return parents
}

/**
 * Validates that route redirect definitions do not form a self-loop or multi-hop cycle in O(n).
 * Throws a coded `INVALID_ROUTE` error if a redirect cycle is detected at generation time.
 */
function assertNoRedirectCycles(pages: readonly IPage[]): void {
  /** Directed redirect edges: normalized source path -> normalized target path. */
  const edges = new Map<string, string>()
  for (const page of pages) {
    /** Optional router metadata fields on this page. */
    const meta = readPageMeta(page)
    if (meta.redirect === undefined) continue
    /** Normalized source route path. */
    const from = resolveRoutePath(page, meta)
    /** Normalized redirect destination path. */
    const to = normalizePathname(meta.redirect)
    edges.set(from, to)
  }
  if (edges.size === 0) return

  /** Traversal state per path (`1` = currently visiting, `2` = verified acyclic). */
  const state = new Map<string, 1 | 2>()
  for (const start of edges.keys()) {
    if (state.get(start) === 2) continue
    /** Active chain visited from `start` for cycle reporting. */
    const chain: string[] = []
    /** Current cursor walking redirect edges. */
    let cursor: string | undefined = start
    while (cursor !== undefined && edges.has(cursor)) {
      /** Existing traversal state of `cursor`. */
      const status = state.get(cursor)
      if (status === 1) {
        /** Start index of the cycle inside `chain`. */
        const cycleStart = chain.indexOf(cursor)
        /** Formatted cycle path description. */
        const cyclePath = [...chain.slice(cycleStart), cursor].join(' -> ')
        throw createRouterError(
          RouterErrorCode.INVALID_ROUTE,
          `redirect cycle detected: ${cyclePath}`
        )
      }
      if (status === 2) break
      state.set(cursor, 1)
      chain.push(cursor)
      cursor = edges.get(cursor)
    }
    for (const node of chain) state.set(node, 2)
  }
}

/** Result of registering one page component (eager import or lazy thunk + `React.lazy` wrapper). */
type IRegisteredPageComp = {
  /** React component symbol wired into `IRouteRecord.component`. */
  readonly componentSymbol: string
  /** Optional lazy module thunk symbol wired into `IRouteRecord.preload` and `ROUTE_PRELOADERS`. */
  readonly preloadSymbol?: string
}

/** Emits one lazy `React.lazy(...)` + preloader thunk or eager named import for a page module. */
function registerPageComponent(
  imports: Imports,
  lazyDecls: string[],
  appFile: string,
  pageId: string,
  isLazy: boolean
): IRegisteredPageComp {
  /** Relative import specifier from `appFile` to `./pages/<pageId>.tsx`. */
  const pageSpec = spec(appFile, join(dirname(appFile), 'pages', `${pageId}.tsx`))
  /** Identifier-safe page suffix. */
  const safeId = ident(pageId)
  /** Exported page component symbol name. */
  const compName = `Page_${safeId}`
  if (!isLazy) {
    imports.add(pageSpec, compName)
    return { componentSymbol: compName }
  }
  imports.add('react', 'lazy')
  /** Module-level lazy import thunk symbol reusable for both `React.lazy` and `preloadRoute`. */
  const loadName = `load_${safeId}`
  /** Module-level lazy component wrapper symbol name. */
  const lazyName = `Lazy_${safeId}`
  lazyDecls.push(
    `const ${loadName} = () => import(${JSON.stringify(pageSpec)})`,
    `const ${lazyName} = lazy(() => ${loadName}().then((m) => ({ default: m.${compName} })))`
  )
  return { componentSymbol: lazyName, preloadSymbol: loadName }
}

/** Returns true when `project` declares at least one `messages` unit (`wiring.ts` exports `i18n`). */
function hasProjectMessages(project: IProject): boolean {
  for (const unit of project.units.values()) {
    if (unit.config.kind === 'messages') return true
  }
  return false
}

/** Extracts the raw route title candidate from `page.title` or `page.document.title`. */
function readPageTitleCandidate(page: IPage, meta: IPageRouteMeta): unknown {
  if (meta.title !== undefined) return meta.title
  /** Optional document-level title spec declared on `page.document`. */
  const docTitle = page.document?.title
  if (docTitle === undefined) return undefined
  if (typeof docTitle === 'string' || isI18nRef(docTitle)) return docTitle
  return docTitle.text
}

/** Returns true when project, layout, or page document metadata manages a title template. */
function hasDocumentTitleTemplate(project: IProject): boolean {
  if (project.config.document?.titleTemplate !== undefined) return true
  for (const unit of project.units.values()) {
    if (unit.config.kind === 'layout' && unit.config.document?.titleTemplate !== undefined) {
      return true
    }
  }
  for (const page of project.pages) {
    if (page.document?.titleTemplate !== undefined) return true
  }
  return false
}

/** Emits an `IRouteRecord.title` literal or localized `() => i18n.t(...)` thunk when declared. */
function emitRouteTitleField(
  imports: Imports,
  appFile: string,
  page: IPage,
  meta: IPageRouteMeta,
  hasMessages: boolean
): string | undefined {
  /** Candidate title value extracted from page metadata or page document spec. */
  const raw = readPageTitleCandidate(page, meta)
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return `title: ${JSON.stringify(raw)}`
  }
  if (hasMessages && isI18nRef(raw)) {
    /** Relative specifier from `app.tsx` to sibling `wiring.ts`. */
    const wiringSpec = spec(appFile, join(dirname(appFile), 'wiring.ts'))
    imports.add(wiringSpec, 'i18n')
    /** Optional serialized interpolation arguments passed to `i18n.t`. */
    const args = raw.args !== undefined ? `, ${JSON.stringify(raw.args)}` : ''
    return `title: () => i18n.t(${JSON.stringify(raw.$t)}${args})`
  }
  return undefined
}

/**
 * Emits a complete `.generated/app.tsx` wiring all project pages into the chosen router adapter
 * (`'react-router'` or `'tanstack'`), supporting lazy pages, nested `parent` layouts, `:param`
 * routes, `redirect`, 404 fallback, per-route `title`, `loader`/`action`/`guard`/`leaveGuard`,
 * `scroll`, `prefetch`, and `preloadRoute`.
 */
export function emitRouterApp(
  project: IProject,
  appFile: string,
  engine: RouterEngine = RouterEngine['react-router']
): string {
  if (!(engine in RouterEngine)) {
    throw createRouterError(
      RouterErrorCode.INVALID_ENGINE,
      `unsupported router engine "${String(engine)}" (expected "react-router" or "tanstack")`
    )
  }

  assertNoRedirectCycles(project.pages)

  /** Named import collector for the emitted app module. */
  const imports = new Imports()
  /** Adapter runtime module path chosen by `engine`. */
  const adapterFile =
    engine === RouterEngine.tanstack ? TANSTACK_ROUTER_RUNTIME : REACT_ROUTER_RUNTIME
  /** Adapter root component symbol name. */
  const adapterComp = engine === RouterEngine.tanstack ? 'TanstackRouterApp' : 'ReactRouterApp'
  /** Specifier to shared router extras module for `preloadRoute` / `getPrefetchedRoutes`. */
  const extrasSpec = spec(appFile, ROUTER_EXTRAS_FILE)
  imports.add(spec(appFile, adapterFile), adapterComp)
  imports.add(spec(appFile, ROUTER_TYPES_FILE), 'type IRouteRecord')
  imports.add(spec(appFile, ROUTER_TYPES_FILE), 'type IRouterAppProps')
  imports.add(extrasSpec, 'getPrefetchedRoutes')
  imports.add(extrasSpec, 'routePrefetchRegistry')

  /** Layout parent ids loaded eagerly alongside the default landing page. */
  const parentIds = collectParentIds(project.pages)
  /** Preferred default page when no explicit `/` route is declared. */
  const defaultPage =
    project.pages.find(
      (p) => !isNotFoundPage(p, readPageMeta(p)) && (p.id === 'orders' || p.id === 'editor')
    ) ?? project.pages.find((p) => !isNotFoundPage(p, readPageMeta(p)))

  /** True when the project declares `messages` units so route titles can resolve via `i18n.t`. */
  const hasMessages = hasProjectMessages(project)
  /** Emitted lazy thunk and `React.lazy(...)` declarations. */
  const lazyDecls: string[] = []
  /** Emitted `IRouteRecord` object literal strings. */
  const routeEntries: string[] = []
  /** Emitted `ROUTE_PRELOADERS` map entries (`'<routePath>': load_<id>`). */
  const preloadEntries: string[] = []
  /** Optional custom 404 component symbol if the project defines a `not-found`/`*` page. */
  let notFoundSymbol: string | undefined
  /** Tracks whether any top-level route already claims `'/'`. */
  let hasRootRoute = false

  for (const page of project.pages) {
    /** Optional router metadata fields on this page. */
    const meta = readPageMeta(page)
    if (isNotFoundPage(page, meta)) {
      notFoundSymbol = registerPageComponent(
        imports,
        lazyDecls,
        appFile,
        page.id,
        meta.lazy === true
      ).componentSymbol
      continue
    }
    /** Resolved normalized route pattern for this page. */
    const routePath = resolveRoutePath(page, meta)
    if (routePath === '/' && meta.parent === undefined) hasRootRoute = true

    /** Object literal fields assembled for this `IRouteRecord`. */
    const fields: string[] = [
      `id: ${JSON.stringify(page.id)}`,
      `path: ${JSON.stringify(routePath)}`
    ]
    if (meta.redirect !== undefined) {
      fields.push(`redirect: ${JSON.stringify(meta.redirect)}`)
    } else {
      /** True when this page should be code-split via `React.lazy`. */
      const isLazy =
        meta.lazy !== undefined
          ? meta.lazy
          : routePath !== '/' && page.id !== defaultPage?.id && !parentIds.has(page.id)
      /** Imported or lazy component + optional preloader thunk for this page. */
      const registered = registerPageComponent(imports, lazyDecls, appFile, page.id, isLazy)
      fields.push(`component: ${registered.componentSymbol}`)
      if (isLazy) fields.push('lazy: true')
      if (registered.preloadSymbol !== undefined) {
        fields.push(`preload: ${registered.preloadSymbol}`)
        preloadEntries.push(`  ${JSON.stringify(routePath)}: ${registered.preloadSymbol},`)
      }
    }
    if (meta.parent !== undefined) fields.push(`parent: ${JSON.stringify(meta.parent)}`)
    /** Emitted route record `title` literal or localized thunk, if declared on the page. */
    const titleField = emitRouteTitleField(imports, appFile, page, meta, hasMessages)
    if (titleField !== undefined) fields.push(titleField)
    appendRouteExtraFields(project, imports, appFile, meta, fields)
    routeEntries.push(`  { ${fields.join(', ')} },`)
  }

  if (!hasRootRoute && defaultPage !== undefined) {
    /** Default route destination redirected from `/`. */
    const defaultTarget = resolveRoutePath(defaultPage, readPageMeta(defaultPage))
    if (defaultTarget !== '/') {
      routeEntries.unshift(
        `  { id: '__root_redirect__', path: '/', redirect: ${JSON.stringify(defaultTarget)} },`
      )
    }
  }

  /** Optional lazy component declarations block. */
  const lazyBlock = lazyDecls.length > 0 ? `\n${lazyDecls.join('\n')}\n` : ''
  /** Default `notFound` prop expression when a project 404 page exists. */
  const notFoundProp =
    notFoundSymbol !== undefined ? `props.notFound ?? ${notFoundSymbol}` : 'props.notFound'
  /** Default base path (`'/studio'` for standalone studio app, `'/'` otherwise). */
  const basepathExpr =
    project.info.studio === true ? "props.basepath ?? '/studio'" : 'props.basepath'
  /** Disable root-shell title writes when page document effects manage a `titleTemplate`. */
  const manageTitleLine = hasDocumentTitleTemplate(project)
    ? '\n      manageTitle={props.manageTitle ?? false}'
    : ''

  return `${fileHeader(project)}${imports.print()}
${lazyBlock}
/** Generated route table wired into ${adapterComp}. */
export const ROUTES: readonly IRouteRecord[] = [
${routeEntries.join('\n')}
]

/** Lazy chunk preloader map indexed by route pattern for intent/render prefetching. */
export const ROUTE_PRELOADERS: Readonly<Record<string, () => Promise<unknown>>> = {
${preloadEntries.join('\n')}
}

routePrefetchRegistry.registerRoutes(ROUTES)

/** Preloads the lazy chunk matching \`path\` and records it in \`getPrefetchedRoutes()\`. */
export function preloadRoute(path: string): Promise<void> {
  return routePrefetchRegistry.prefetch(path)
}

export { getPrefetchedRoutes }

/** Application router entry generated for the ${engine} adapter. */
export function App(props: Partial<IRouterAppProps> = {}) {
  return (
    <${adapterComp}
      routes={props.routes ?? ROUTES}
      notFound={${notFoundProp}}
      mode={props.mode ?? 'browser'}
      basepath={${basepathExpr}}
      initialPath={props.initialPath}${manageTitleLine}
    />
  )
}
`
}

/**
 * Plugin-owned React `ILayerEmitter` for declarative route bindings and navigation event steps:
 *
 * - `node.bind`: `{ $route: '<param>' | 'query.<k>' | 'data' | 'pathname' | true }` emits reactive
 *   hooks.
 * - `node.on`: event chains composed of `{ navigate: ..., query?, replace?, scroll? }` emit
 *   `navigateRoute`.
 */
export const routeLayerEmitter: ILayerEmitter = {
  name: 'route',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    for (const [prop, rawBinding] of Object.entries(node.bind ?? {})) {
      if (!isRouteBinding(rawBinding)) continue
      /** Local binding variable name inside the node component. */
      const varName = ident(prop)
      /** Hook call expression resolving the requested route slice. */
      const expr = emitRouteBindingExpr(ctx, rawBinding.$route)
      state.lines.push(`  const ${varName} = ${expr}`)
      state.props.push(`${prop}={${varName}}`)
    }

    /**
     * Relative specifier from the generated page file to the browser runtime (for
     * schedules/modifiers).
     */
    const browserRuntime = spec(ctx.file, RUNTIME_BROWSER)
    for (const [event, wiring] of Object.entries(node.on ?? {})) {
      /** Normalized event chain for this event handler. */
      const chain = chainOf(wiring)
      if (chain.steps.length === 0 || !chain.steps.every(isPlainNavigateStep)) continue
      /** Ordered step statements executed when the event fires. */
      const stepBody: string[] = []
      for (const step of chain.steps) {
        if (!isNavigateStep(step)) continue
        if (step.schedule && step.schedule !== 'sync') {
          ctx.imports.add(browserRuntime, 'waitSchedule')
          stepBody.push(`await waitSchedule(${JSON.stringify(step.schedule)})`)
        }
        stepBody.push(emitNavigateStep(ctx, step))
      }
      /** Handler statements. */
      const body = stepBody.join('; ')
      /** Parameter, marked unused when no step reads the event payload. */
      const detailParam = /\bdetail\b/.test(body) ? 'detail?: unknown' : '_detail?: unknown'
      /** Async handler expression wrapped by any declared event modifiers. */
      let handler = `async (${detailParam}) => { ${body} }`
      for (const m of chain.modifiers ?? []) {
        /** Browser modifier helper function name. */
        const fnName = m.use === 'self' ? 'selfOnly' : m.use === 'key' ? 'keyFilter' : m.use
        ctx.imports.add(browserRuntime, fnName)
        if (m.use === 'once' || m.use === 'prevent' || m.use === 'stop' || m.use === 'self') {
          handler = `${fnName}(${handler})`
        } else if (m.use === 'key') {
          handler = `${fnName}(${handler}, ${JSON.stringify(m.key ?? 'Enter')})`
        } else {
          handler = `${fnName}(${handler}, ${m.ms ?? 300})`
        }
      }
      /** React JSX event prop name (e.g. `press` -> `onPress`, `click` -> `onClick`). */
      const propName = handlerProp(event)
      /** Hook dependencies for template item bindings when inside a list template. */
      const deps = state.inTemplate ? '[item, itemIndex]' : '[]'
      /** Memoization hook matching `eventsLayerEmitter` semantics. */
      const hook = (chain.modifiers?.length ?? 0) > 0 ? 'useMemo' : 'useCallback'
      ctx.imports.add('react', hook)
      state.lines.push(
        hook === 'useMemo'
          ? `  const ${propName} = useMemo(() => ${handler}, ${deps})`
          : `  const ${propName} = useCallback(${handler}, ${deps})`
      )
      state.props.push(`${propName}={${propName}}`)
    }
  }
}
