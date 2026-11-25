/**
 * Unified `PartHost` built directly on `@migaia/plugin-host`, following the same architecture as
 * `@migaia/rpc-host`, `@migaia/log-host`, and `@migaia/storage-host`:
 *
 * - One Host (`PartHost` / `createPartHost`) owns the metadata registry, target table, lifecycle, and
 *   named pipelines (`scan`, `graph`, `check`, `emit`).
 * - Codegen (`host.codegen.emit` / `host.codegen.generate`) is a capability surface driven by the
 *   `emit` named pipeline and target plugins (`reactPlugin({ ... })`), NOT a separate host.
 * - Library & target plugins are cold definitions created through `@migaia/part-host/sdk` and
 *   admitted via private `WeakMap` metadata + coded `PartHostErrorCode` errors.
 */
import {
  asyncDisposeKey,
  defineHost,
  definePlugin,
  type IPluginConstraint,
  type IPluginHostDisposalResult
} from '@migaia/plugin-host'
import { featureDependenciesModule } from '@migaia/plugin-host/feature-dependencies'
import { defineFeature, featuresModule } from '@migaia/plugin-host/features'
import { namedPipelinesModule } from '@migaia/plugin-host/named-pipelines'
import { syncPipelineModule } from '@migaia/plugin-host/pipeline-modes/sync'
import { attachErrorIdentity } from '@migaia/utils/error'
import { checkCodegenProject, type ICodegenFinding } from '../codegen/check.ts'
import type { IPluginUnitDefinition } from '../codegen/define.ts'
import { generateCode, type IGenerateOptions, type IGenerateTarget } from '../codegen/generate.ts'
import {
  buildCodegenGraph,
  queryContext,
  queryEvent,
  queryImpact,
  queryNode,
  queryOverview,
  queryPart,
  queryStore,
  queryTrace,
  type ICodegenGraph
} from '../codegen/graph.ts'
import { scanCodegenProject, type ICodegenProject } from '../codegen/scan.ts'
import { ERROR_SOURCE, PartHostErrorCode } from '../error-code.ts'
import { PartPluginKind, readPartPluginMetadata, registerPartPluginMetadata } from './metadata.ts'
import {
  PartPipelinePoint,
  PartPipelines,
  type IPartCheckPayload,
  type IPartEmitPayload,
  type IPartGraphPayload,
  type IPartScanPayload
} from './pipelines.ts'

/** Canonical internal plugin name of the `PartHost` core plugin. */
export const PART_CORE_PLUGIN_NAME = 'part-host-core'

/** Public plugin type accepted by `createPartHost`. */
export type IPartHostPlugin = IPluginConstraint<any>

/** Registry Feature contract exposed by `partCorePlugin` for library plugins. */
export type IPartRegistryFeature = {
  register(owner: string, definitions: readonly IPluginUnitDefinition[]): () => void
  list(): readonly IPluginUnitDefinition[]
}

/** Target Feature contract exposed by `partCorePlugin` for codegen target plugins (React, Vue). */
export type IPartTargetsFeature = {
  register(target: IGenerateTarget): () => void
  get(name?: string): IGenerateTarget | undefined
  list(): readonly string[]
}

/** Agent / developer point-line-surface capability graph query request. */
export type IPartGraphQuery =
  | { readonly kind: 'overview' }
  | { readonly kind: 'node'; readonly pageId: string; readonly nodeId: string }
  | { readonly kind: 'part'; readonly partId: string }
  | { readonly kind: 'store'; readonly storeId: string }
  | { readonly kind: 'context'; readonly contextId: string }
  | {
      readonly kind: 'event'
      readonly pageId: string
      readonly nodeId: string
      readonly eventName: string
    }
  | {
      readonly kind: 'trace'
      readonly pageId: string
      readonly nodeId: string
      readonly eventName: string
    }
  | { readonly kind: 'impact'; readonly unitKey: string }

/** Codegen capability surface owned by a live `PartHost`. */
export type IPartCodegenSurface = {
  /** Emits virtual source files for the selected target and runs the `emit` named pipeline. */
  emit(
    project: ICodegenProject,
    graph: ICodegenGraph,
    options: IGenerateOptions & { readonly target?: string }
  ): Map<string, string>
  /** Emits and writes only changed files to disk through the `emit` named pipeline. */
  generate(
    project: ICodegenProject,
    graph: ICodegenGraph,
    options: IGenerateOptions & { readonly target?: string }
  ): string[]
}

/** Public handle exposed by `createPartHost`. */
export type IPartHost = {
  /** Codegen capability surface driven by registered targets and the `emit` named pipeline. */
  readonly codegen: IPartCodegenSurface
  /** Scans a project directory with all registered library definitions and runs the `scan` pipeline. */
  scan(root: string): ICodegenProject
  /** Builds the point-line-surface capability graph and runs the `graph` pipeline. */
  graph(project: ICodegenProject): ICodegenGraph
  /** Runs AST contract checks plus every plugin stage on the `check` pipeline. */
  check(project: ICodegenProject, graph?: ICodegenGraph): ICodegenFinding[]
  /** Runs an O(V+E) Agent/developer query against a capability graph. */
  query(graph: ICodegenGraph, request: IPartGraphQuery): unknown
  /** Lists all registered plugin definitions in install order. */
  definitions(): readonly IPluginUnitDefinition[]
  /** Lists all registered codegen target names. */
  targets(): readonly string[]
  /** Disposes the underlying `@migaia/plugin-host` and all installed plugins. */
  dispose(): Promise<IPluginHostDisposalResult>
  /** Standard AsyncDisposable hook matching `@migaia/plugin-host` and `@migaia/storage-host`. */
  [asyncDisposeKey](): Promise<void>
}

/** Options accepted by `createPartHost`. */
export type IPartHostOptions = {
  /**
   * Configurable plugin instances (`domPlugin(...)`, `reactPlugin(...)`, `shadcnPlugin(...)`,
   * etc.).
   */
  readonly plugins?: readonly IPartHostPlugin[]
}

/** Minimal lifecycle signal shape exposed on `@migaia/plugin-host` install cores. */
type ILifecycleSignalLike = {
  addEventListener(type: 'abort', listener: () => void, options?: { readonly once?: boolean }): void
}

/** Minimal named-pipeline registration shape exposed on `@migaia/plugin-host` install cores. */
type IPipelineCoreLike = {
  readonly features: Readonly<Record<string, unknown>>
  readonly lifecycle: { readonly signal: ILifecycleSignalLike }
  pipeline(name: PartPipelinePoint): {
    use(stage: (payload: never, next: (p: never) => unknown) => unknown): void
  }
}

/** Minimal underlying `@migaia/plugin-host` handle driven by `PartHost`. */
type IUnderlyingPluginHost = {
  use(plugin: never): Promise<readonly unknown[]>
  pipeline(name: PartPipelinePoint): {
    run<TPayload>(payload: TPayload, terminal: (p: TPayload) => TPayload): TPayload
  }
  dispose(): Promise<IPluginHostDisposalResult>
}

/** Tags an error with canonical `part.host` identity using `@migaia/utils/error`. */
function codedError<TError extends Error>(error: TError, code: string): TError {
  return attachErrorIdentity(error, { source: ERROR_SOURCE, code })
}

/** Domain unit registry owned by one `PartHost` instance. */
class PartRegistryState implements IPartRegistryFeature {
  /** Registered plugin unit definitions keyed by `<kind>:<id>`. */
  readonly #defs = new Map<
    string,
    { readonly owner: string; readonly def: IPluginUnitDefinition }
  >()

  /** Registers definitions for `owner`, rolling back cleanly on conflict, and returns a disposer. */
  register(owner: string, definitions: readonly IPluginUnitDefinition[]): () => void {
    /** Keys inserted in this batch for rollback and lifecycle disposal. */
    const added: string[] = []
    try {
      for (const def of definitions) {
        /** Qualified key `<kind>:<id>`. */
        const key = `${def.kind}:${def.id}`
        if (this.#defs.has(key)) {
          throw codedError(
            new Error(
              `plugin "${owner}": duplicate part unit "${key}" already registered by "${this.#defs.get(key)!.owner}"`
            ),
            PartHostErrorCode.catalogConflict
          )
        }
        this.#defs.set(key, { owner, def })
        added.push(key)
      }
    } catch (error) {
      for (const key of added) this.#defs.delete(key)
      throw error
    }
    return () => {
      for (const key of added) this.#defs.delete(key)
    }
  }

  /** Lists all registered plugin definitions in install order. */
  list(): readonly IPluginUnitDefinition[] {
    return [...this.#defs.values()].map((entry) => entry.def)
  }
}

/** Target registry owned by one `PartHost` instance. */
class PartTargetsState implements IPartTargetsFeature {
  /** Target name -> `IGenerateTarget`. */
  readonly #targets = new Map<string, IGenerateTarget>()

  /** Registers a codegen target and returns its removal disposer. */
  register(target: IGenerateTarget): () => void {
    if (this.#targets.has(target.name)) {
      throw codedError(
        new Error(`duplicate codegen target "${target.name}"`),
        PartHostErrorCode.rendererDuplicate
      )
    }
    this.#targets.set(target.name, target)
    return () => {
      this.#targets.delete(target.name)
    }
  }

  /** Resolves a target by name, or the first installed target when `name` is omitted. */
  get(name?: string): IGenerateTarget | undefined {
    if (name !== undefined) return this.#targets.get(name)
    return this.#targets.values().next().value
  }

  /** Lists all installed target names. */
  list(): readonly string[] {
    return [...this.#targets.keys()]
  }
}

/** Internal core plugin owning the `registry` and `targets` Features on `@migaia/plugin-host`. */
const partCorePluginImpl = definePlugin({
  name: PART_CORE_PLUGIN_NAME,
  features: {
    registry: defineFeature((): IPartRegistryFeature => new PartRegistryState()),
    targets: defineFeature((): IPartTargetsFeature => new PartTargetsState())
  },
  install: () => ({})
})

/** Exported Feature reference for library plugins needing the part unit registry. */
export const partRegistryFeature = partCorePluginImpl.getFeature('registry')
/** Exported Feature reference for target plugins needing the codegen targets table. */
export const partTargetsFeature = partCorePluginImpl.getFeature('targets')
/** Core plugin installed automatically by `createPartHost`. */
export const partCorePlugin: IPartHostPlugin = partCorePluginImpl

/** Options for defining a configurable library plugin on `@migaia/part-host/sdk`. */
export type IPartLibraryPluginSpec = {
  readonly name: string
  readonly definitions: readonly IPluginUnitDefinition[]
  readonly onScan?: (payload: IPartScanPayload) => void
  readonly onGraph?: (payload: IPartGraphPayload) => void
  readonly onCheck?: (payload: IPartCheckPayload) => void
  readonly onEmit?: (payload: IPartEmitPayload) => void
}

/** Options for defining a configurable codegen target plugin (React, Vue, etc.). */
export type IPartTargetPluginSpec = {
  readonly name: string
  readonly target: IGenerateTarget
  readonly definitions?: readonly IPluginUnitDefinition[]
  readonly onScan?: (payload: IPartScanPayload) => void
  readonly onGraph?: (payload: IPartGraphPayload) => void
  readonly onCheck?: (payload: IPartCheckPayload) => void
  readonly onEmit?: (payload: IPartEmitPayload) => void
}

/** Registers optional pipeline stages on the genuine `@migaia/plugin-host` install core. */
function bindPipelineHooks(
  spec: {
    readonly onScan?: (payload: IPartScanPayload) => void
    readonly onGraph?: (payload: IPartGraphPayload) => void
    readonly onCheck?: (payload: IPartCheckPayload) => void
    readonly onEmit?: (payload: IPartEmitPayload) => void
  },
  core: IPipelineCoreLike
): void {
  if (spec.onScan) {
    /** Scan stage callback. */
    const hook = spec.onScan
    core.pipeline(PartPipelinePoint.scan).use((payload: IPartScanPayload, next) => {
      hook(payload)
      return (next as (p: IPartScanPayload) => unknown)(payload)
    })
  }
  if (spec.onGraph) {
    /** Graph stage callback. */
    const hook = spec.onGraph
    core.pipeline(PartPipelinePoint.graph).use((payload: IPartGraphPayload, next) => {
      hook(payload)
      return (next as (p: IPartGraphPayload) => unknown)(payload)
    })
  }
  if (spec.onCheck) {
    /** Check stage callback. */
    const hook = spec.onCheck
    core.pipeline(PartPipelinePoint.check).use((payload: IPartCheckPayload, next) => {
      hook(payload)
      return (next as (p: IPartCheckPayload) => unknown)(payload)
    })
  }
  if (spec.onEmit) {
    /** Emit stage callback. */
    const hook = spec.onEmit
    core.pipeline(PartPipelinePoint.emit).use((payload: IPartEmitPayload, next) => {
      hook(payload)
      return (next as (p: IPartEmitPayload) => unknown)(payload)
    })
  }
}

/** Installs one library plugin's definitions and optional named pipeline stages. */
function installLibraryPlugin(
  spec: IPartLibraryPluginSpec,
  core: IPipelineCoreLike
): Record<string, never> {
  /** Registry Feature resolved via `@migaia/plugin-host/feature-dependencies`. */
  const registry = core.features.libraryRegistration as IPartRegistryFeature
  /** Disposer removing definitions when this plugin generation aborts. */
  const disposeDefs = registry.register(spec.name, spec.definitions)
  core.lifecycle.signal.addEventListener('abort', disposeDefs, { once: true })
  bindPipelineHooks(spec, core)
  return {}
}

/** Installs one target plugin's `IGenerateTarget`, optional definitions, and pipeline hooks. */
function installTargetPlugin(
  spec: IPartTargetPluginSpec,
  core: IPipelineCoreLike
): Record<string, never> {
  /** Targets Feature resolved via `@migaia/plugin-host/feature-dependencies`. */
  const targets = core.features.targetRegistration as IPartTargetsFeature
  /** Disposer removing the target when this plugin generation aborts. */
  const disposeTarget = targets.register(spec.target)
  core.lifecycle.signal.addEventListener('abort', disposeTarget, { once: true })
  if (spec.definitions && spec.definitions.length > 0) {
    /** Registry Feature for any companion definitions contributed by the target plugin. */
    const registry = core.features.targetDefinitions as IPartRegistryFeature
    /** Disposer removing companion definitions on abort. */
    const disposeDefs = registry.register(spec.name, spec.definitions)
    core.lifecycle.signal.addEventListener('abort', disposeDefs, { once: true })
  }
  bindPipelineHooks(spec, core)
  return {}
}

/**
 * Defines a cold library plugin (`domPlugin`, `shadcnPlugin`, `chartPlugins`, `graphicsPlugin`,
 * `layoutsPlugin`, `studioPlugin`, `workbenchPlugin`, etc.) on `@migaia/plugin-host` with private
 * WeakMap admission metadata.
 */
export function definePartLibraryPlugin(spec: IPartLibraryPluginSpec): IPartHostPlugin {
  /** Native `@migaia/plugin-host` plugin definition. */
  const plugin = definePlugin({
    name: spec.name,
    features: {
      libraryRegistration: defineFeature(
        (_core, deps: Readonly<Record<string, unknown>>) => deps.registry as IPartRegistryFeature,
        { registry: partRegistryFeature } as never
      )
    } as never,
    install: (core: unknown) => installLibraryPlugin(spec, core as IPipelineCoreLike)
  })
  registerPartPluginMetadata(plugin, { kind: PartPluginKind.library, name: spec.name })
  return plugin
}

/**
 * Defines a cold codegen target plugin (`reactPlugin`, future `vuePlugin`, etc.) on
 * `@migaia/plugin-host` with private WeakMap admission metadata.
 */
export function definePartTargetPlugin(spec: IPartTargetPluginSpec): IPartHostPlugin {
  /** Native `@migaia/plugin-host` plugin definition. */
  const plugin = definePlugin({
    name: spec.name,
    features: {
      targetRegistration: defineFeature(
        (_core, deps: Readonly<Record<string, unknown>>) => deps.targets as IPartTargetsFeature,
        { targets: partTargetsFeature } as never
      ),
      targetDefinitions: defineFeature(
        (_core, deps: Readonly<Record<string, unknown>>) => deps.registry as IPartRegistryFeature,
        { registry: partRegistryFeature } as never
      )
    } as never,
    install: (core: unknown) => installTargetPlugin(spec, core as IPipelineCoreLike)
  })
  registerPartPluginMetadata(plugin, { kind: PartPluginKind.target, name: spec.name })
  return plugin
}

/** Dispatches one typed Agent/developer query against a capability graph in O(V+E). */
function dispatchGraphQuery(graph: ICodegenGraph, request: IPartGraphQuery): unknown {
  switch (request.kind) {
    case 'overview':
      return queryOverview(graph)
    case 'node':
      return queryNode(graph, request.pageId, request.nodeId)
    case 'part':
      return queryPart(graph, request.partId)
    case 'store':
      return queryStore(graph, request.storeId)
    case 'context':
      return queryContext(graph, request.contextId)
    case 'event':
      return queryEvent(graph, request.pageId, request.nodeId, request.eventName)
    case 'trace':
      return queryTrace(graph, request.pageId, request.nodeId, request.eventName)
    case 'impact':
      return queryImpact(graph, request.unitKey)
  }
}

/** Snapshots and validates caller plugins before creating the underlying `@migaia/plugin-host`. */
function admitPlugins(options: IPartHostOptions): readonly IPartHostPlugin[] {
  /** Raw plugin list read once to guard against hostile getters. */
  let raw: unknown
  try {
    raw = options.plugins
  } catch (cause) {
    throw codedError(
      new TypeError('part-host options.plugins getter threw', { cause }),
      PartHostErrorCode.pluginOptionsInvalid
    )
  }
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    throw codedError(
      new TypeError('part-host options.plugins must be an array'),
      PartHostErrorCode.pluginOptionsInvalid
    )
  }
  /** Shallow copy of caller-provided plugin definitions. */
  const list = [...(raw as readonly IPartHostPlugin[])]
  for (const plugin of list) {
    if (!readPartPluginMetadata(plugin)) {
      throw codedError(
        new TypeError('part-host plugin must be created via @migaia/part-host/sdk'),
        PartHostErrorCode.pluginOptionsInvalid
      )
    }
  }
  return list
}

/**
 * Canonical `PartHost` class owning one `@migaia/plugin-host` instance, the registry/targets
 * Features, the 4 named pipelines (`scan`, `graph`, `check`, `emit`), and the `codegen` surface.
 */
export class PartHost implements IPartHost {
  /** Underlying `@migaia/plugin-host` instance. */
  readonly #host: IUnderlyingPluginHost
  /** Installed unit registry Feature from `partCorePlugin`. */
  readonly #registry: IPartRegistryFeature
  /** Installed targets Feature from `partCorePlugin`. */
  readonly #targets: IPartTargetsFeature
  /** True once `dispose()` has been called. */
  #disposed = false
  /** Codegen capability surface bound to this host. */
  readonly codegen: IPartCodegenSurface

  /** Constructs a live `PartHost` from its opened `@migaia/plugin-host` and core Features. */
  constructor(
    host: IUnderlyingPluginHost,
    registry: IPartRegistryFeature,
    targets: IPartTargetsFeature
  ) {
    this.#host = host
    this.#registry = registry
    this.#targets = targets
    this.codegen = {
      emit: (project, graph, options) => this.#emit(project, graph, options),
      generate: (project, graph, options) => this.#generate(project, graph, options)
    }
  }

  /** Throws coded `HOST_DISPOSED` if this host has already been disposed. */
  #assertOpen(): void {
    if (this.#disposed) {
      throw codedError(new Error('PartHost has been disposed'), PartHostErrorCode.hostDisposed)
    }
  }

  /** Emits virtual files through the selected target and runs the `emit` named pipeline. */
  #emit(
    project: ICodegenProject,
    graph: ICodegenGraph,
    options: IGenerateOptions & { readonly target?: string }
  ): Map<string, string> {
    this.#assertOpen()
    /** Resolved target from the `targets` Feature. */
    const target = this.#targets.get(options.target)
    if (!target) {
      throw codedError(
        new Error(
          `codegen target "${options.target ?? '(default)'}" is not registered; installed targets: [${this.#targets.list().join(', ')}]`
        ),
        PartHostErrorCode.rendererMissing
      )
    }
    /** Virtual files produced by the target before `emit` pipeline stages. */
    const files = new Map(target.emit(project, graph, options))
    /** Mutable emit pipeline payload. */
    const payload: IPartEmitPayload = { project, graph, options, files }
    this.#host.pipeline(PartPipelinePoint.emit).run(payload, (p) => p)
    return payload.files
  }

  /** Emits and writes only changed files to disk through the `emit` named pipeline. */
  #generate(
    project: ICodegenProject,
    graph: ICodegenGraph,
    options: IGenerateOptions & { readonly target?: string }
  ): string[] {
    this.#assertOpen()
    /** Target adapter routing emission through the host `emit` pipeline. */
    const pipelinedTarget: IGenerateTarget = {
      name: options.target ?? this.#targets.get()?.name ?? 'default',
      emit: (p, g, o) => this.#emit(p, g, { ...o, target: options.target })
    }
    return generateCode(project, graph, pipelinedTarget, options)
  }

  /** Scans a project directory with all registered library definitions and runs the `scan` pipeline. */
  scan(root: string): ICodegenProject {
    this.#assertOpen()
    /** Base scanned project merging all definitions from the `registry` Feature. */
    const project = scanCodegenProject(root, { definitions: this.#registry.list() })
    /** Scan pipeline payload. */
    const payload: IPartScanPayload = { root, project }
    this.#host.pipeline(PartPipelinePoint.scan).run(payload, (p) => p)
    return payload.project
  }

  /** Builds the point-line-surface capability graph and runs the `graph` pipeline. */
  graph(project: ICodegenProject): ICodegenGraph {
    this.#assertOpen()
    /** Base capability graph. */
    const graph = buildCodegenGraph(project)
    /** Graph pipeline payload. */
    const payload: IPartGraphPayload = { project, graph }
    this.#host.pipeline(PartPipelinePoint.graph).run(payload, (p) => p)
    return payload.graph
  }

  /** Runs AST contract checks plus every plugin stage on the `check` pipeline. */
  check(project: ICodegenProject, graph?: ICodegenGraph): ICodegenFinding[] {
    this.#assertOpen()
    /** Resolved graph passed into check stages. */
    const resolvedGraph = graph ?? buildCodegenGraph(project)
    /** Built-in AST findings plus plugin `check` pipeline findings. */
    const findings = checkCodegenProject(project)
    /** Check pipeline payload. */
    const payload: IPartCheckPayload = { project, graph: resolvedGraph, findings }
    this.#host.pipeline(PartPipelinePoint.check).run(payload, (p) => p)
    return payload.findings
  }

  /** Runs an O(V+E) Agent/developer query against `graph`. */
  query(graph: ICodegenGraph, request: IPartGraphQuery): unknown {
    this.#assertOpen()
    return dispatchGraphQuery(graph, request)
  }

  /** Lists all registered plugin definitions in install order. */
  definitions(): readonly IPluginUnitDefinition[] {
    this.#assertOpen()
    return this.#registry.list()
  }

  /** Lists all installed codegen target names. */
  targets(): readonly string[] {
    this.#assertOpen()
    return this.#targets.list()
  }

  /** Disposes the underlying `@migaia/plugin-host` and all installed plugins. */
  dispose(): Promise<IPluginHostDisposalResult> {
    this.#disposed = true
    return this.#host.dispose()
  }

  /** Standard AsyncDisposable hook delegating to `dispose()`. */
  async [asyncDisposeKey](): Promise<void> {
    await this.dispose()
  }
}

/**
 * Creates the single unified `PartHost` backed by `@migaia/plugin-host` (`features`,
 * `feature-dependencies`, `named-pipelines`, `sync` pipeline mode).
 */
export async function createPartHost(options: IPartHostOptions = {}): Promise<IPartHost> {
  /** Validated cold plugins snapshotted before any side effects. */
  const plugins = admitPlugins(options)
  /** Canonical `@migaia/plugin-host` instance. */
  const host = defineHost({
    modules: [featuresModule, featureDependenciesModule, namedPipelinesModule, syncPipelineModule],
    pipelines: PartPipelines
  })

  /** Core plugin handle providing the `registry` and `targets` Features. */
  const [coreHandle] = await host.use(partCorePluginImpl)
  /** Installed registry Feature instance. */
  const registry = (
    coreHandle as unknown as { getFeature(name: 'registry'): IPartRegistryFeature }
  ).getFeature('registry')
  /** Installed targets Feature instance. */
  const targets = (
    coreHandle as unknown as { getFeature(name: 'targets'): IPartTargetsFeature }
  ).getFeature('targets')

  try {
    for (const plugin of plugins) {
      await host.use(plugin as never)
    }
  } catch (error) {
    await host.dispose()
    throw error
  }

  return new PartHost(host as unknown as IUnderlyingPluginHost, registry, targets)
}
