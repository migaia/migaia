/**
 * Project scanner (`@migaia/part-host/codegen`): Scans `<org>/<project>` (and
 * `<org>/<project>/studio`) folder conventions and merges plugin-contributed namespaced library
 * definitions (`shadcn:*`, `antd:*`, `formily:*`, `antv:*`, `element:*`, `chart:echarts`,
 * `chart:lightweight`, `chart:vega`, `chart:recharts`, `graphics:*`, `layout:*`, `studio:*`).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type {
  ICodegenFormField,
  ICodegenUnitConfig,
  IColumn,
  IPluginUnitDefinition,
  IResourceEngineName,
  IStoreEngineName
} from './define.ts'
import { readCodegenModule } from './static-read.ts'

/** Supported router engine names in `part.project.json`. */
export type IRouterEngineName = 'builtin' | 'tanstack' | 'react-router'

/** Supported context engine names in `part.project.json`. */
export type IContextEngineName = 'react' | 'tanstack'

/** Project-level interchangeable engine overrides declared in `part.project.json`. */
export type IProjectEngines = {
  readonly router?: IRouterEngineName
  readonly context?: IContextEngineName
  readonly store?: IStoreEngineName
  readonly resource?: IResourceEngineName
}

/** Project identity & engine configuration stored in `part.project.json`. */
export type ICodegenProjectInfo = {
  readonly org: string
  readonly project: string
  readonly title?: string
  readonly studio?: boolean
  readonly engines?: IProjectEngines
}

/** Allowed built-in router engine values. */
export const BUILTIN_ROUTER_ENGINES = new Set<string>(['builtin', 'tanstack', 'react-router'])
/** Allowed built-in context engine values. */
export const BUILTIN_CONTEXT_ENGINES = new Set<string>(['react', 'tanstack'])
/** Allowed built-in store engine values. */
export const BUILTIN_STORE_ENGINES = new Set<string>(['builtin', 'zustand', 'jotai'])
/** Allowed built-in resource engine values. */
export const BUILTIN_RESOURCE_ENGINES = new Set<string>(['builtin', 'tanstack', 'ahooks'])

/** True when `engine` names one of the built-in interchangeable store engines. */
export function isBuiltinStoreEngine(engine: string): engine is IStoreEngineName {
  return BUILTIN_STORE_ENGINES.has(engine)
}

/** Folder name mapped to unit kind. */
export const CODEGEN_KIND_FOLDERS: Readonly<Record<string, ICodegenUnitConfig['kind']>> = {
  stores: 'store',
  derives: 'derive',
  resources: 'resource',
  effects: 'effect',
  contexts: 'context',
  hooks: 'hook',
  hocs: 'hoc',
  messages: 'messages',
  forms: 'form',
  parts: 'part'
}

/** One scanned project or plugin unit. */
export type ICodegenUnit = {
  readonly kind: ICodegenUnitConfig['kind']
  readonly id: string
  /** Relative file path for project units, or `plugin:<name>` for plugin definitions. */
  readonly path: string
  /** Absolute file path for project units; undefined for external package plugin units. */
  readonly file?: string
  /** Package/subpath specifier for plugin units (e.g. `@migaia/part-plugin-chart/echarts`). */
  readonly moduleSpecifier?: string
  readonly config: ICodegenUnitConfig
  readonly exports: readonly string[]
}

/** Reactive binding in page metadata. */
export type ICodegenBinding =
  | { readonly store: string; readonly select: string }
  | { readonly derive: string; readonly select?: string }
  | { readonly context: string; readonly field: string }
  | { readonly resource: string }
  | { readonly queries: string }
  | { readonly stream: string }
  | { readonly hook: string; readonly field?: string }
  | { readonly $t: string; readonly args?: Readonly<Record<string, unknown>> }
  | { readonly $item: string | true }
  | { readonly $route: string }
  | { readonly $error: string; readonly form?: string }
  | { readonly $valid: true; readonly form?: string }

/** Event modifier declaration. */
export type ICodegenEventModifier = {
  readonly use: 'debounce' | 'throttle' | 'once' | 'prevent' | 'stop' | 'self' | 'key'
  readonly ms?: number
  readonly key?: string
}

/** Step scheduling mode. */
export type ICodegenStepSchedule = 'sync' | 'microtask' | 'task' | 'frame' | 'idle' | 'yield'

/** One step of an event chain. */
export type ICodegenEventStep =
  | { readonly effect: string; readonly args?: unknown; readonly schedule?: ICodegenStepSchedule }
  | {
      readonly set: { readonly store: string; readonly select: string }
      readonly value?: unknown
      readonly schedule?: ICodegenStepSchedule
    }
  | {
      readonly locale: string | { readonly $event: true }
      readonly schedule?: ICodegenStepSchedule
    }

/** Ordered event chain with optional observer source & modifiers. */
export type ICodegenEventChain = {
  readonly source?: 'visible' | 'hidden' | 'reach-end' | 'resize' | 'mutate'
  readonly options?: Readonly<{ threshold?: number; rootMargin?: string }>
  readonly modifiers?: readonly ICodegenEventModifier[]
  readonly steps: readonly ICodegenEventStep[]
}

/** Conditional rendering predicate. */
export type ICodegenCondition =
  | ICodegenBinding
  | { readonly $not: ICodegenCondition }
  | { readonly $and: readonly ICodegenCondition[] }
  | { readonly $or: readonly ICodegenCondition[] }
  | { readonly $eq: readonly [unknown, unknown] }
  | { readonly $ne: readonly [unknown, unknown] }

/** List template configuration. */
export type ICodegenListTemplate = {
  readonly rows: ICodegenBinding
  readonly itemKey?: string
}

/** Node-level hook invocation. */
export type ICodegenNodeHook = {
  readonly use: string
  readonly as: string
  readonly args?: Readonly<Record<string, unknown>>
}

/** Dynamic component switching declaration selecting a concrete part at runtime. */
export type ICodegenDynamicPart = {
  readonly source: ICodegenBinding
  readonly map: Readonly<Record<string, string>>
  readonly fallback: string
}

/** Page-node form configuration backed by `FormRuntime`. */
export type ICodegenNodeForm = {
  readonly id?: string
  /** Optional reference to a `defineForm` unit in `forms/<id>.ts`. */
  readonly ref?: string
  /** Optional store id synchronized with form values. */
  readonly store?: string
  /** Declarative form field list (supports dynamic add/remove/reorder at runtime). */
  readonly fields?: readonly ICodegenFormField[]
  /** Optional effect id invoked when `submit()` passes validation. */
  readonly onSubmit?: string
}

/** One node of a page metadata tree. */
export type ICodegenPageNode = {
  readonly id: string
  readonly part: string
  readonly dynamicPart?: ICodegenDynamicPart
  readonly form?: ICodegenNodeForm
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, ICodegenBinding>>
  readonly on?: Readonly<Record<string, string | ICodegenEventChain>>
  readonly when?: ICodegenCondition
  readonly template?: ICodegenListTemplate
  readonly hooks?: readonly ICodegenNodeHook[]
  readonly hocs?: readonly string[]
  readonly memo?: boolean
  readonly forwardRef?: boolean
  readonly boundary?: { readonly fallbackText?: string }
  readonly className?: string
  readonly aria?: Readonly<Record<string, unknown>>
  readonly data?: Readonly<Record<string, unknown>>
  readonly style?: Readonly<Record<string, string | number>>
  readonly context?: string
  readonly children?: readonly ICodegenPageNode[]
}

/** One scanned page. */
export type ICodegenPage = {
  readonly id: string
  readonly path: string
  /** Optional route pattern with `:param` segments (e.g. `/t/:tenant/w/:workspace/p/:project`). */
  readonly route?: string
  /** Optional parent page id for nested routes / layout outlets. */
  readonly parent?: string
  /** Optional effect id guarding entry to this route. */
  readonly guard?: string
  /** True when this page uses dynamic route registration/matching. */
  readonly dynamic?: boolean
  readonly onMount?: string
  readonly root: ICodegenPageNode
}

/** Complete scanned project (app or `<org>/<project>/studio`) with plugin definitions merged. */
export type ICodegenProject = {
  readonly root: string
  readonly info: ICodegenProjectInfo
  readonly units: ReadonlyMap<string, ICodegenUnit>
  readonly pages: readonly ICodegenPage[]
  readonly storeShapes: ReadonlyMap<string, readonly string[]>
}

/** Canonical unit key: `<kind>:<id>`. */
export function codegenUnitKey(kind: string, id: string): string {
  return `${kind}:${id}`
}

/** Normalizes an event shorthand string to a chain. */
export function normalizeEventChain(wiring: string | ICodegenEventChain): ICodegenEventChain {
  return typeof wiring === 'string' ? { steps: [{ effect: wiring }] } : wiring
}

/** True for any reactive binding object. */
export function isCodegenBinding(value: unknown): value is ICodegenBinding {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('store' in value ||
      'derive' in value ||
      'context' in value ||
      'resource' in value ||
      'queries' in value ||
      'stream' in value ||
      'hook' in value ||
      '$t' in value ||
      '$item' in value ||
      '$route' in value ||
      '$error' in value ||
      '$valid' in value)
  )
}

/** True for `{ "$item": "<field>" | true }`. */
export function isCodegenItemRef(value: unknown): value is { readonly $item: string | true } {
  return typeof value === 'object' && value !== null && '$item' in value
}

/** True for `{ "$t": "ns:key", "args"? }`. */
export function isCodegenI18nRef(
  value: unknown
): value is { readonly $t: string; readonly args?: Readonly<Record<string, unknown>> } {
  return typeof value === 'object' && value !== null && '$t' in value
}

/** True for `{ "$route": "<param>" }`. */
export function isCodegenRouteRef(value: unknown): value is { readonly $route: string } {
  return typeof value === 'object' && value !== null && '$route' in value
}

/** True for `{ "$error": "<field>", "form"? }`. */
export function isCodegenErrorRef(
  value: unknown
): value is { readonly $error: string; readonly form?: string } {
  return typeof value === 'object' && value !== null && '$error' in value
}

/** True for `{ "$valid": true, "form"? }`. */
export function isCodegenValidRef(
  value: unknown
): value is { readonly $valid: true; readonly form?: string } {
  return typeof value === 'object' && value !== null && '$valid' in value
}

/** True for `{ "queries": "<resource>.<group>" }`. */
export function isCodegenQueriesRef(value: unknown): value is { readonly queries: string } {
  return typeof value === 'object' && value !== null && 'queries' in value
}

/** Resolved route metadata for one page, including inherited parent route parameters. */
export type IPageRouteMeta = {
  readonly params: ReadonlySet<string>
  readonly hasRoute: boolean
  readonly hasCycle: boolean
}

/** Shared empty parameter set reused when a page declares no route params. */
const EMPTY_ROUTE_PARAMS: ReadonlySet<string> = new Set<string>()

/**
 * Resolves effective inherited route params, route presence, and parent-cycle flags for every page
 * in O(P) via memoized iterative parent-chain resolution (zero `unshift`/`shift` in loops).
 */
export function resolvePageRoutes(
  pages: readonly ICodegenPage[]
): ReadonlyMap<string, IPageRouteMeta> {
  /** Page id -> page lookup for O(1) parent dereference. */
  const byId = new Map<string, ICodegenPage>()
  for (const page of pages) byId.set(page.id, page)
  /** Memoized route metadata per page id. */
  const resolved = new Map<string, IPageRouteMeta>()
  /** Visit state: 1 = currently on active stack, 2 = resolved. */
  const state = new Map<string, 1 | 2>()

  for (const startPage of pages) {
    if (state.get(startPage.id) === 2) continue
    /** Explicit parent-walk stack (push-only, unwound by reverse index). */
    const stack: ICodegenPage[] = []
    /** Page id -> index in `stack` for O(1) cycle boundary detection. */
    const stackIndex = new Map<string, number>()
    /** Current walk cursor. */
    let cur: ICodegenPage | undefined = startPage
    /** Index inside `stack` where a cycle begins, or -1 if acyclic. */
    let cycleStart = -1

    while (cur !== undefined) {
      /** Existing visit state for `cur`. */
      const curState = state.get(cur.id)
      if (curState === 2) break
      if (curState === 1) {
        cycleStart = stackIndex.get(cur.id) ?? 0
        break
      }
      state.set(cur.id, 1)
      stackIndex.set(cur.id, stack.length)
      stack.push(cur)
      cur = cur.parent !== undefined ? byId.get(cur.parent) : undefined
    }

    /** Already-resolved ancestor metadata at the top of the walk, if any. */
    let parentMeta: IPageRouteMeta | undefined =
      cycleStart === -1 && cur !== undefined ? resolved.get(cur.id) : undefined

    if (cycleStart !== -1) {
      /** Union of params across all nodes inside the detected cycle. */
      const cycleParams = new Set<string>()
      /** True when any page in the cycle declares a route pattern. */
      let cycleHasRoute = false
      for (let i = cycleStart; i < stack.length; i += 1) {
        /** Page inside the cycle. */
        const p = stack[i]
        if (p.route !== undefined && p.route.length > 0) {
          cycleHasRoute = true
          for (const param of extractRouteParams(p.route)) cycleParams.add(param)
        }
      }
      /** Shared metadata for every page participating in the cycle. */
      const cycleMeta: IPageRouteMeta = {
        params: cycleParams.size > 0 ? cycleParams : EMPTY_ROUTE_PARAMS,
        hasRoute: cycleHasRoute,
        hasCycle: true
      }
      for (let i = cycleStart; i < stack.length; i += 1) {
        /** Page inside the cycle. */
        const p = stack[i]
        resolved.set(p.id, cycleMeta)
        state.set(p.id, 2)
      }
      parentMeta = cycleMeta
    }

    /** Highest index in `stack` not yet finalized. */
    const unwindFrom = cycleStart === -1 ? stack.length - 1 : cycleStart - 1
    for (let i = unwindFrom; i >= 0; i -= 1) {
      /** Page being finalized from parent to child. */
      const p = stack[i]
      /** Own route params declared directly on this page. */
      const ownParams =
        p.route !== undefined && p.route.length > 0 ? extractRouteParams(p.route) : []
      /** Effective parameter set reusing parent set when this page adds no params. */
      let params: ReadonlySet<string>
      if (ownParams.length === 0) {
        params = parentMeta ? parentMeta.params : EMPTY_ROUTE_PARAMS
      } else if (!parentMeta || parentMeta.params.size === 0) {
        params = new Set(ownParams)
      } else {
        /** Merged parameter set combining parent and own params. */
        const merged = new Set<string>(parentMeta.params)
        for (const param of ownParams) merged.add(param)
        params = merged
      }
      /** Finalized route metadata for `p`. */
      const meta: IPageRouteMeta = {
        params,
        hasRoute: (parentMeta?.hasRoute ?? false) || (p.route !== undefined && p.route.length > 0),
        hasCycle: parentMeta?.hasCycle ?? false
      }
      resolved.set(p.id, meta)
      state.set(p.id, 2)
      parentMeta = meta
    }
  }

  return resolved
}

/** Extracts ordered `:param` names from a route pattern (e.g. `/t/:tenant/p/:project`). */
export function extractRouteParams(route: string): readonly string[] {
  /** Collected unique param names in route order. */
  const params: string[] = []
  /** Deduplication set. */
  const seen = new Set<string>()
  for (const segment of route.split('/')) {
    if (!segment.startsWith(':')) continue
    /** Raw parameter name without leading colon or optional suffix. */
    const raw = segment.slice(1).replace(/[?*+]$/, '')
    if (raw.length > 0 && !seen.has(raw)) {
      seen.add(raw)
      params.push(raw)
    }
  }
  return params
}

/**
 * Resolves every concrete part id referenced by a page node (`[node.part]` for static nodes, or
 * deduplicated `Object.values(dynamicPart.map)` + `dynamicPart.fallback` for dynamic nodes).
 */
export function resolveNodePartIds(node: ICodegenPageNode): readonly string[] {
  if (!node.dynamicPart) {
    return node.part && node.part !== 'dynamic' ? [node.part] : []
  }
  /** Deduplicated target part ids. */
  const out: string[] = []
  /** Seen part ids. */
  const seen = new Set<string>()
  for (const partId of Object.values(node.dynamicPart.map)) {
    if (partId && !seen.has(partId)) {
      seen.add(partId)
      out.push(partId)
    }
  }
  if (node.dynamicPart.fallback && !seen.has(node.dynamicPart.fallback)) {
    seen.add(node.dynamicPart.fallback)
    out.push(node.dynamicPart.fallback)
  }
  return out
}

/**
 * Normalizes raw page JSON nodes so nodes omitting `part` alongside `dynamicPart` default to
 * `'dynamic'`.
 */
function normalizePageNode(raw: ICodegenPageNode): ICodegenPageNode {
  /** Normalized part id. */
  const part =
    typeof raw.part === 'string' && raw.part.length > 0
      ? raw.part
      : raw.dynamicPart !== undefined
        ? 'dynamic'
        : ''
  /** Recursively normalized children, if present. */
  const children = raw.children ? raw.children.map(normalizePageNode) : undefined
  if (part === raw.part && children === undefined) return raw
  return {
    ...raw,
    part,
    ...(children !== undefined ? { children } : {})
  }
}

/** Extracts DataTable `columns` from a node's static props. */
export function nodeColumnsOf(node: ICodegenPageNode): readonly IColumn[] {
  return Array.isArray(node.props?.columns) ? (node.props.columns as readonly IColumn[]) : []
}

/** Supported `defineXXX` factory names per kind (accepts both short and codegen-prefixed names). */
const ACCEPTED_DEFINES: Readonly<Record<string, readonly string[]>> = {
  store: ['defineStore', 'defineCodegenStore'],
  derive: ['defineDerive', 'defineCodegenDerive'],
  resource: ['defineResource', 'defineCodegenResource'],
  effect: ['defineEffect', 'defineCodegenEffect'],
  context: ['defineContext', 'defineCodegenContext'],
  hook: ['defineHook', 'defineCodegenHook'],
  hoc: ['defineHoc', 'defineCodegenHoc'],
  messages: ['defineMessages', 'defineCodegenMessages'],
  form: ['defineForm', 'defineCodegenForm'],
  part: ['definePart', 'defineCodegenPart']
}

/** Default fields filled for unit configs when omitted. */
const KIND_DEFAULTS: Readonly<Record<string, Record<string, unknown>>> = {
  effect: { reads: [], writes: [], resources: [] },
  form: { fields: [] },
  part: { events: [] }
}

/** Resolves the entry file of a directory entry (`<id>.ts(x)` or `<id>/index.ts(x)`). */
function resolveUnitFile(folder: string, entry: string): { id: string; file: string } | undefined {
  /** Full filesystem path of the entry. */
  const full = join(folder, entry)
  if (statSync(full).isDirectory()) {
    for (const idx of ['index.tsx', 'index.ts']) {
      if (existsSync(join(full, idx))) return { id: entry, file: join(full, idx) }
    }
    return undefined
  }
  /** Pattern matching kebab-case TypeScript files. */
  const match = /^([a-z0-9][a-z0-9-]*)\.tsx?$/.exec(entry)
  return match ? { id: match[1], file: full } : undefined
}

/** Options for `scanCodegenProject`. */
export type IScanOptions = {
  /**
   * Pre-assembled plugin unit definitions (supplied by `CodegenHost`'s `@migaia/plugin-host`
   * `registry` Feature or direct callers).
   */
  readonly definitions?: readonly IPluginUnitDefinition[]
}

/**
 * Scans a project directory (`<org>/<project>` or `<org>/<project>/studio`) and merges plugin
 * definitions.
 */
export function scanCodegenProject(root: string, options?: IScanOptions): ICodegenProject {
  /** Manifest in this directory. */
  const manifestPath = join(root, 'part.project.json')
  /** Parent manifest inherited by `<org>/<project>/studio`. */
  const parentManifestPath = join(root, '..', 'part.project.json')
  /** Project identity metadata. */
  const info = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, 'utf8'))
    : existsSync(parentManifestPath)
      ? { ...JSON.parse(readFileSync(parentManifestPath, 'utf8')), studio: true }
      : { org: 'local', project: 'app' }

  /** Registry of all scanned and plugin-provided units. */
  const units = new Map<string, ICodegenUnit>()
  /** Discovered store field lists. */
  const storeShapes = new Map<string, readonly string[]>()

  // 1. Register plugin definitions first (namespaced library parts such as `shadcn:button`, `chart:echarts`, `chart:lightweight`, `antd:table`).
  for (const def of options?.definitions ?? []) {
    /** Qualified unit key. */
    const key = codegenUnitKey(def.kind, def.id)
    if (units.has(key)) {
      throw new Error(`duplicate plugin unit "${key}"`)
    }
    /** Exported symbols exposed by this plugin unit. */
    const pluginExports: string[] =
      def.config.kind === 'part'
        ? [def.config.component]
        : def.config.kind === 'hook'
          ? [def.config.use]
          : def.config.kind === 'hoc'
            ? [def.config.wrap]
            : def.config.kind === 'effect'
              ? [def.config.run]
              : def.config.kind === 'derive'
                ? [def.config.compute]
                : def.config.kind === 'messages'
                  ? [def.config.catalogs]
                  : def.config.kind === 'store'
                    ? [def.config.initial]
                    : def.config.kind === 'resource'
                      ? Object.values(def.config.operations)
                      : def.config.kind === 'form' && def.config.validate
                        ? [def.config.validate]
                        : []
    units.set(key, {
      kind: def.kind,
      id: def.id,
      path: def.moduleSpecifier,
      moduleSpecifier: def.moduleSpecifier,
      config: def.config,
      exports: pluginExports
    })
  }

  // 2. Scan project-local units (overrides or extends plugin definitions cleanly by exact id).
  for (const [folder, kind] of Object.entries(CODEGEN_KIND_FOLDERS)) {
    /** Directory for this unit kind. */
    const dir = join(root, folder)
    if (!existsSync(dir)) continue
    for (const entry of readdirSync(dir).sort()) {
      /** Resolved module file. */
      const found = resolveUnitFile(dir, entry)
      if (!found) continue
      /** Static AST facts. */
      const facts = readCodegenModule(found.file)
      /** Accepted factory names for this kind. */
      const accepted = ACCEPTED_DEFINES[kind] ?? []
      /** Parsed config object. */
      const config = (
        facts.define && accepted.includes(facts.define.callee)
          ? { kind, ...KIND_DEFAULTS[kind], ...facts.define.config }
          : undefined
      ) as ICodegenUnitConfig | undefined
      if (!config || config.kind !== kind) {
        throw new Error(
          `${relative(root, found.file)}: default export must call ${accepted.join(' or ')}(...)`
        )
      }
      /** Namespaced id if part config specifies `library` (e.g. `studio:canvas` or `shadcn:button`). */
      const unitId =
        config.kind === 'part' && config.library && !found.id.includes(':')
          ? `${config.library}:${found.id}`
          : found.id
      units.set(codegenUnitKey(kind, unitId), {
        kind,
        id: unitId,
        file: found.file,
        path: relative(root, found.file),
        config,
        exports: facts.exports
      })
      if (config.kind === 'store') {
        /** Static initial object literal. */
        const initVal = facts.literals.get(config.initial)
        storeShapes.set(
          unitId,
          initVal && typeof initVal === 'object'
            ? Object.keys(initVal as Record<string, unknown>)
            : []
        )
      }
    }
  }

  // 3. Scan page metadata files under `pages/*.json`.
  const pages: ICodegenPage[] = []
  /** Pages directory path. */
  const pagesDir = join(root, 'pages')
  if (existsSync(pagesDir)) {
    for (const entry of readdirSync(pagesDir).sort()) {
      if (!entry.endsWith('.json')) continue
      /** Parsed page metadata document. */
      const raw = JSON.parse(readFileSync(join(pagesDir, entry), 'utf8')) as Omit<
        ICodegenPage,
        'path'
      >
      pages.push({ ...raw, root: normalizePageNode(raw.root), path: `pages/${entry}` })
    }
  }

  return { root, info, units, pages, storeShapes }
}
