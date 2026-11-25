/**
 * Codegen kit (`@migaia/part-host/emit`): emitter contracts (`ILayerEmitter`, `IGenerateTarget`,
 * core R6), import and selector registries, and lookup helpers shared by every generation target
 * and plugin. Generated code imports runtime packages by bare specifier; `spec` only relativizes
 * absolute paths.
 */
import { dirname, isAbsolute, relative } from 'node:path'
import { createHostError, HostErrorCode } from '../error-code.ts'
import type { IGraph } from '../graph.ts'
import type { IContextEmitter, IResourceEmitter, IStoreEmitter } from '../plugin-registry.ts'
import {
  parseStoreRead,
  resolveHookUnit,
  resolvePartId,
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
}

/** Row-level subscription emission state for keyed `template.rowSubscribe` lists (State R17). */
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
 * Pluggable node-layer emitter contract (core R6). Each layer owns one concern (hooks/section
 * stores, context, condition, props, bindings, attrs/style, events, template lists, error boundary)
 * and contributes imports, hooks, props, or JSX wrappers cleanly.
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

/** Computes a relative module specifier from one generated file to a target source file. */
export function spec(fromFile: string, toFile: string): string {
  // Bare package specifiers (`@migaia/part-runtime`) are emitted as-is.
  if (!isAbsolute(toFile)) return toFile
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
 * Looks up a non-part unit (including unambiguous plugin hooks) or throws a coded `UNIT_NOT_FOUND`
 * host error.
 */
export function requireUnit(project: IProject, kind: string, id: string): IUnit {
  const found =
    kind === 'hook' ? resolveHookUnit(project.units, id) : project.units.get(unitKey(kind, id))
  if (found === undefined) {
    throw createHostError(HostErrorCode.UNIT_NOT_FOUND, hostErrorText.unitNotFound(kind, id))
  }
  return found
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
  const config = project.units.get(unitKey('store', storeId))?.config
  if (config?.kind === 'store' && config.source === undefined) return config.scope ?? 'app'
  return 'app'
}

/** True when a store declares an external `source` export instead of built-in `Store`. */
export function isExternalSourceStore(project: IProject, storeId: string): boolean {
  const config = project.units.get(unitKey('store', storeId))?.config
  return config?.kind === 'store' && config.source !== undefined
}

/** Returns the registered `IStoreEmitter` for `storeId` when `config.emit` is configured. */
export function storeEmitterOf(project: IProject, storeId: string): IStoreEmitter | undefined {
  const config = project.units.get(unitKey('store', storeId))?.config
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
