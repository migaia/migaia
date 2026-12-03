/**
 * Codegen kit (`@migaia/part-host/emit`): emitter contracts (`ILayerEmitter`, `IGenerateTarget`),
 * import and selector registries, and lookup helpers shared by every generation target and plugin.
 * Generated code imports runtime packages by bare specifier; `spec` only relativizes absolute
 * paths.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { createHostError, HostErrorCode } from '../error-code.ts'
import type { IGraph } from '../graph.ts'
import type { IContextEmitter, IResourceEmitter, IStoreEmitter } from '../plugin-registry.ts'
import {
  parseStoreRead,
  resolveHookUnit,
  resolvePartId,
  resolveStoreId,
  unitKey,
  type IBinding,
  type IEventChain,
  type IPage,
  type IPageNode,
  type IProject,
  type IStep,
  type IUnit
} from '../scan.ts'
import { hostErrorText } from '../text.ts'

/** Generation options shared between `part-host` and `IGenerateTarget`. */
export type IGenerateOptions = {
  /** Output directory (e.g. `<poc>/.generated` or `<poc>/.generated/studio`). */
  readonly outDir: string
  /** Dev output keeps `data-node`/`data-part` markers and `devRecord` calls; prod omits them. */
  readonly dev: boolean
}

/** Target contract implemented by `reactTarget` (and future targets such as Vue). */
export type IGenerateTarget = {
  readonly name: string
  emit(project: IProject, graph: IGraph, options: IGenerateOptions): Map<string, string>
}

/** Shared mutable emission context threaded while generating one page module. */
export type IPageEmitCtx = {
  readonly project: IProject
  readonly page: IPage
  readonly file: string
  readonly wiringFile: string
  readonly imports: Imports
  readonly selectors: SelectorRegistry
  readonly dev: boolean
  readonly pageStores: Set<string>
  readonly layerEmitters: readonly ILayerEmitter[]
  /** Ancestor nodes declaring `form`, innermost last, while their descendants are emitted. */
  readonly formStack: IPageNode[]
  /**
   * Target-provided helper allowing plugin `ILayerEmitter`s to emit reactive binding expressions
   * without importing the target package.
   */
  readonly emitBinding?: (state: INodeEmitState, binding: IBinding) => string
  /** Layout details computed for the page tree before its nodes are emitted. */
  readonly layoutPlan?: ILayoutEmitPlan
}

/** Page id and in-page node id a node is addressed by when its emitted id differs. */
export type IEmittedNodeOwner = {
  /** Page id of the owner (`layout:<id>` for a layout tree). */
  readonly page: string
  /** Node id inside the owner. */
  readonly node: string
}

/**
 * Per-node layout details a target computes for one page tree before emitting it, keyed by the
 * emitted node id.
 */
export type ILayoutEmitPlan = {
  /**
   * Owner of nodes the page does not own itself, such as the regions of a layout tree: the page id
   * they are addressed under (`layout:<id>`) and their id inside it.
   */
  readonly owners: ReadonlyMap<string, IEmittedNodeOwner>
  /** Extra container classes, such as the track template of a grid with a resizable region. */
  readonly containerClasses: ReadonlyMap<string, readonly string[]>
  /** Props the generator passes to a resizable region (`storageKey`, `trackVar`, `edge`). */
  readonly regionProps: ReadonlyMap<string, Readonly<Record<string, string>>>
}

/** Row-level subscription emission state for keyed `template.rowSubscribe` lists. */
export type IRowSubscribeState = {
  readonly rowKeysVar: string
  readonly rowItemName: string
  readonly storeVar: string
}

/** Per-node mutable state shared across all `ILayerEmitter` phases for one page node. */
export type INodeEmitState = {
  readonly name: string
  readonly inTemplate: boolean
  readonly parentFree: boolean
  readonly hoisted: string[]
  readonly lines: string[]
  readonly props: string[]
  readonly nodeStoreVars: Map<string, string>
  readonly nodeContextVars: Map<string, string>
  readonly extraAttrs: Map<string, unknown>
  needT: boolean
  needsObserverRef: boolean
  needsMountedRef: boolean
  whenExpr?: string
  rowsVar?: string
  rowSub?: IRowSubscribeState
}

/**
 * Pluggable node-layer emitter contract. Each layer owns one concern (hooks/section stores,
 * context, condition, props, bindings, attrs/style, events, template lists, error boundary) and
 * contributes imports, hooks, props, or JSX wrappers cleanly.
 */
export type ILayerEmitter = {
  readonly name: string
  /**
   * Runs before main prop/bind/attr/event emission (e.g. section stores, context providers, hooks,
   * `when`).
   */
  readonly beforeRender?: (
    ctx: IPageEmitCtx,
    state: INodeEmitState,
    node: IPageNode,
    part: IUnit
  ) => void
  /** Emits main layer code (hoisted constants, hook calls, props). */
  readonly emit?: (ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode, part: IUnit) => void
  /**
   * Runs after all hook emissions and before `return` (e.g. `devRecord`, conditional `return
   * null`).
   */
  readonly afterHooks?: (
    ctx: IPageEmitCtx,
    state: INodeEmitState,
    node: IPageNode,
    part: IUnit
  ) => void
  /**
   * Optionally wraps the rendered JSX element (e.g. `NodeErrorBoundary`, section store/context
   * Providers).
   */
  readonly wrapElement?: (
    ctx: IPageEmitCtx,
    state: INodeEmitState,
    node: IPageNode,
    part: IUnit,
    element: string
  ) => string
  /**
   * Optional predicate telling `eventsLayerEmitter` to skip an event chain handled exclusively by
   * this layer.
   */
  readonly handlesEventChain?: (chain: IEventChain) => boolean
  /**
   * Optional custom event-chain step emitter; returns a JS statement string if this layer owns
   * `step`.
   */
  readonly emitStep?: (
    ctx: IPageEmitCtx,
    state: INodeEmitState,
    step: IStep
  ) => string | IStepEmission | undefined
}

/** Plugin step emission that awaits and/or yields a value usable by `into`, `then` and `$result`. */
export type IStepEmission = {
  readonly expr: string
  readonly awaited: boolean
  readonly producesValue: boolean
}

/** Converts an id like `shadcn:button` or `order-list` into a valid JS identifier. */
export const ident = (id: string): string => id.replace(/[^a-zA-Z0-9]/g, '_')

/** Cached parsed package metadata for bare-specifier resolution. */
type IPackageExportMeta = {
  readonly name: string
  readonly exports: Readonly<Record<string, unknown>>
}

/** Module-level cache mapping package root directories to their parsed `package.json` exports. */
const packageMetaCache = new Map<string, IPackageExportMeta | null>()

/** Reads and caches `{ name, exports }` from `<dir>/package.json` if present. */
function readPackageMeta(dir: string): IPackageExportMeta | null {
  /** Cached lookup result. */
  const cached = packageMetaCache.get(dir)
  if (cached !== undefined) return cached
  /** Manifest path inside `dir`. */
  const pkgPath = join(dir, 'package.json')
  if (!existsSync(pkgPath)) {
    packageMetaCache.set(dir, null)
    return null
  }
  try {
    /** Parsed package manifest. */
    const raw = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
      readonly name?: unknown
      readonly exports?: unknown
    }
    if (
      typeof raw.name !== 'string' ||
      raw.name.length === 0 ||
      raw.exports === null ||
      typeof raw.exports !== 'object'
    ) {
      packageMetaCache.set(dir, null)
      return null
    }
    /** Normalized package export metadata. */
    const meta: IPackageExportMeta = {
      name: raw.name,
      exports: raw.exports as Readonly<Record<string, unknown>>
    }
    packageMetaCache.set(dir, meta)
    return meta
  } catch {
    packageMetaCache.set(dir, null)
    return null
  }
}

/** Extracts the `default` target path string from a package `exports` entry. */
function exportDefaultTarget(entry: unknown): string | undefined {
  if (typeof entry === 'string') return entry
  if (entry !== null && typeof entry === 'object' && 'default' in entry) {
    /** Default conditional export value. */
    const val = (entry as { readonly default?: unknown }).default
    if (typeof val === 'string') return val
  }
  return undefined
}

/**
 * Resolves an absolute source file inside a package's `src/` tree to its bare package export
 * specifier (e.g. `@migaia/part-plugin-shadcn/parts/text`) when the owning `package.json` exports
 * the corresponding `dist/` entry.
 */
function resolvePackageBareSpecifier(toFile: string): string | undefined {
  /** Normalized absolute path using POSIX separators. */
  const norm = resolve(toFile).replace(/\\/g, '/')
  /** Index of `/src/` separating package root from source-relative path. */
  const srcIdx = norm.lastIndexOf('/src/')
  if (srcIdx < 0) return undefined
  /** Owning package root directory. */
  const pkgDir = norm.slice(0, srcIdx)
  /** Package export metadata if `pkgDir` is an exported workspace package. */
  const meta = readPackageMeta(pkgDir)
  if (meta === null) return undefined
  /** Corresponding emitted `dist/` target path (`./dist/<rel>.js`). */
  const distRel = `./dist/${norm.slice(srcIdx + '/src/'.length).replace(/\.tsx?$/, '.js')}`
  for (const [subpath, entry] of Object.entries(meta.exports)) {
    /** Target string declared under this export key. */
    const target = exportDefaultTarget(entry)
    if (target === undefined) continue
    if (target === distRel) {
      return subpath === '.' ? meta.name : `${meta.name}/${subpath.replace(/^\.\//, '')}`
    }
    /** Position of wildcard `*` in both export key and target path. */
    const starIdx = target.indexOf('*')
    if (starIdx >= 0 && subpath.includes('*')) {
      /** Prefix before wildcard in target. */
      const prefix = target.slice(0, starIdx)
      /** Suffix after wildcard in target. */
      const suffix = target.slice(starIdx + 1)
      if (distRel.startsWith(prefix) && distRel.endsWith(suffix)) {
        /** Matched wildcard capture. */
        const matched = distRel.slice(prefix.length, distRel.length - suffix.length)
        /** Expanded subpath with wildcard substituted. */
        const resolvedSub = subpath.replace('*', matched).replace(/^\.\//, '')
        return `${meta.name}/${resolvedSub}`
      }
    }
  }
  return undefined
}

/** Computes a module specifier from one generated file to a target source file or package export. */
export function spec(fromFile: string, toFile: string): string {
  // Bare package specifiers (`@migaia/part-runtime`) are emitted as-is.
  if (!isAbsolute(toFile)) return toFile
  /** Prefer bare package specifier when `toFile` belongs to an exported package outside the app. */
  const bare = resolvePackageBareSpecifier(toFile)
  if (bare !== undefined) return bare
  /** Relative path from `fromFile`'s directory to `toFile`. */
  const rel = relative(dirname(fromFile), toFile)
  return rel.startsWith('.') ? rel : `./${rel}`
}

/** True for `{ "$event": true }` or `{ "$event": "<field>" }`. */
export function isEventRef(value: unknown): value is { readonly $event: true | string } {
  return typeof value === 'object' && value !== null && '$event' in value
}

/** Header banner emitted at the top of every generated file. */
export function fileHeader(project: IProject): string {
  return `// GENERATED by part codegen (react target) from project ${project.info.org}/${project.info.project}. Do not edit.\n`
}

/** Formats a dot-separated field path into a JS property access chain (`s.a.b` or `s.a?.b`). */
export function buildPropertyAccess(
  root: string,
  fieldPath: string,
  optionalChain: boolean
): string {
  /** Path segments split on `.`. */
  const segments = fieldPath.split('.').filter(Boolean)
  /** Running expression string. */
  let expr = root
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]
    const prefix = optionalChain && i > 0 ? '?.' : '.'
    if (/^[A-Za-z_$][\w$]*$/.test(seg)) expr += `${prefix}${seg}`
    else expr += `${optionalChain && i > 0 ? '?.' : ''}[${JSON.stringify(seg)}]`
  }
  return expr
}

/** Collects named imports per module and prints them strictly in insertion order (zero sorting). */
export class Imports {
  /** Module specifier -> ordered Set of imported names (`name` or `name as alias`). */
  readonly #byModule = new Map<string, Set<string>>()

  /** Adds one named import to `module` preserving first-added order. */
  add(module: string, name: string): void {
    let names = this.#byModule.get(module)
    if (names === undefined) {
      names = new Set<string>()
      this.#byModule.set(module, names)
    }
    names.add(name)
  }

  /** Prints import statements in deterministic insertion order. */
  print(): string {
    const lines: string[] = []
    for (const [module, names] of this.#byModule) {
      lines.push(`import { ${[...names].join(', ')} } from '${module}'`)
    }
    return lines.join('\n')
  }
}

/** Collects hoisted module-level selector declarations per generated file (zero inline selectors). */
export class SelectorRegistry {
  /** Selector key -> emitted identifier name. */
  readonly #names = new Map<string, string>()
  /** Ordered selector declaration statements emitted at module top. */
  readonly #decls: string[] = []

  /** Registers (or reuses) a hoisted store field selector and returns its identifier name. */
  storeField(storeId: string, fieldPath: string, stateTypeName: string): string {
    const key = `store:${storeId}:${fieldPath}`
    const existing = this.#names.get(key)
    if (existing !== undefined) return existing
    const name = `sel_${ident(storeId)}_${ident(fieldPath)}`
    const access = buildPropertyAccess('s', fieldPath, false)
    this.#names.set(key, name)
    this.#decls.push(`const ${name} = (s: ${stateTypeName}) => ${access}`)
    return name
  }

  /**
   * Registers (or reuses) a hoisted resource snapshot field selector and returns its identifier
   * name.
   */
  resourceField(fieldPath: string): string {
    const key = `res:${fieldPath}`
    const existing = this.#names.get(key)
    if (existing !== undefined) return existing
    const name = `sel_res_${ident(fieldPath)}`
    const access = buildPropertyAccess('s', fieldPath, true)
    this.#names.set(key, name)
    this.#decls.push(`const ${name} = (s: ISnapshot<any>) => ${access}`)
    return name
  }

  /** Returns all hoisted selector declarations in insertion order. */
  declarations(): readonly string[] {
    return this.#decls
  }
}

/**
 * Looks up a non-part unit (including unambiguous plugin hooks and library stores) or throws a
 * coded host error.
 */
export function requireUnit(project: IProject, kind: string, id: string): IUnit {
  if (kind === 'store') {
    const resolved = resolveStoreId(project, id)
    if (resolved.status === 'found') return resolved.unit
    if (resolved.status === 'ambiguous') {
      throw createHostError(
        HostErrorCode.AMBIGUOUS_UNIT_ID,
        hostErrorText.ambiguousUnitId('store', id, resolved.candidates)
      )
    }
    throw createHostError(HostErrorCode.UNIT_NOT_FOUND, hostErrorText.unitNotFound('store', id))
  }
  const found =
    kind === 'hook' ? resolveHookUnit(project.units, id) : project.units.get(unitKey(kind, id))
  if (found === undefined) {
    throw createHostError(HostErrorCode.UNIT_NOT_FOUND, hostErrorText.unitNotFound(kind, id))
  }
  return found
}

/** Resolves a store id (`<id>` or `<lib>:<id>`) to its canonical unit id if found. */
export function canonicalStoreId(project: IProject, storeId: string): string {
  /** Resolution outcome for `storeId`. */
  const resolved = resolveStoreId(project, storeId)
  return resolved.status === 'found' ? resolved.unit.id : storeId
}

/** Resolves a `<source>:<id>` or unqualified part id or throws a coded host error. */
export function requirePart(project: IProject, ref: string): IUnit {
  const resolved = resolvePartId(project, ref)
  if (resolved.status === 'found') return resolved.unit
  if (resolved.status === 'ambiguous') {
    throw createHostError(
      HostErrorCode.AMBIGUOUS_UNIT_ID,
      hostErrorText.ambiguousUnitId('part', ref, resolved.candidates)
    )
  }
  throw createHostError(HostErrorCode.UNIT_NOT_FOUND, hostErrorText.unitNotFound('part', ref))
}

/** Returns the store scope (`app`, `page`, `section`, `part`) of a store unit. */
export function storeScopeOf(
  project: IProject,
  storeId: string
): 'app' | 'page' | 'section' | 'part' {
  const resolved = resolveStoreId(project, storeId)
  const config = resolved.status === 'found' ? resolved.unit.config : undefined
  if (config?.kind === 'store' && config.source === undefined) return config.scope ?? 'app'
  return 'app'
}

/** True when a store declares an external `source` export instead of built-in `Store`. */
export function isExternalSourceStore(project: IProject, storeId: string): boolean {
  const resolved = resolveStoreId(project, storeId)
  const config = resolved.status === 'found' ? resolved.unit.config : undefined
  return config?.kind === 'store' && config.source !== undefined
}

/** Returns the registered `IStoreEmitter` for `storeId` when `config.emit` is configured. */
export function storeEmitterOf(project: IProject, storeId: string): IStoreEmitter | undefined {
  const resolved = resolveStoreId(project, storeId)
  const config = resolved.status === 'found' ? resolved.unit.config : undefined
  if (config?.kind !== 'store' || config.emit === undefined) return undefined
  return project.pluginRegistry.storeEmitters.get(config.emit)
}

/** Returns the registered `IResourceEmitter` for `resourceId` when `config.emit` is configured. */
export function resourceEmitterOf(
  project: IProject,
  resourceId: string
): IResourceEmitter | undefined {
  const config = project.units.get(unitKey('resource', resourceId))?.config
  if (config?.kind !== 'resource' || config.emit === undefined) return undefined
  return project.pluginRegistry.resourceEmitters.get(config.emit)
}

/** Returns the registered `IContextEmitter` for `contextId` when `config.emit` is configured. */
export function contextEmitterOf(
  project: IProject,
  contextId: string
): IContextEmitter | undefined {
  const config = project.units.get(unitKey('context', contextId))?.config
  if (config?.kind !== 'context' || config.emit === undefined) return undefined
  return project.pluginRegistry.contextEmitters.get(config.emit)
}

/**
 * Returns all scoped (`page` | `section` | `part`) store ids touched by an effect in declaration
 * order.
 */
export function scopedStoresOfEffect(project: IProject, effectId: string): readonly string[] {
  const config = project.units.get(unitKey('effect', effectId))?.config
  if (config?.kind !== 'effect') return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const s of [...config.reads, ...config.writes]) {
    if (seen.has(s)) continue
    seen.add(s)
    if (storeScopeOf(project, s) !== 'app') out.push(s)
  }
  return out
}

/**
 * Records a page-scoped store used anywhere on the page (including transitively via
 * derives/effects).
 */
export function notePageStore(ctx: IPageEmitCtx, storeId: string): void {
  if (storeScopeOf(ctx.project, storeId) === 'page') ctx.pageStores.add(storeId)
}

/** Records any page-scoped stores read transitively by a derive. */
export function noteDerivePageStores(ctx: IPageEmitCtx, deriveId: string): void {
  const config = ctx.project.units.get(unitKey('derive', deriveId))?.config
  if (config?.kind !== 'derive') return
  for (const entry of config.reads) notePageStore(ctx, parseStoreRead(entry).store)
}
