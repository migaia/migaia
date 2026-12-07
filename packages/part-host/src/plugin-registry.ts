/**
 * Generic Plugin Extension Registry (`framework/plugin-registry.ts`): Defines the pluggable
 * extension contracts (`IPartPlugin`, `IStoreEmitter`, `IResourceEmitter`, `IContextEmitter`,
 * `IRouterAppEmitter`, `IHttpFeaturePlugin`) with zero hardcoded plugin names. Built-in `http`
 * features (`fetch`, `xhr`) are registered here; all third-party/plugin emitters are discovered
 * dynamically from each plugin's `plugin.json` `"entry"` module during `scanProject`.
 */
import { join } from 'node:path'
import type { IContextConfig, IResourceConfig, IStoreConfig } from './define.ts'
import type {
  IAppRootWrapper,
  IBuildEnhancer,
  IFormEmitCtx,
  IFormEmitter,
  IFormScopeRuntime,
  IFormWiringCtx,
  IPluginConflict,
  ISchemaAdapterPlugin
} from './plugin-contracts.ts'
import type {
  ILayerEmitter,
  Imports,
  INodeEmitState,
  IPageEmitCtx,
  SelectorRegistry
} from './emit/kit.ts'
import type { IPageNode, IProject, IUnit } from './scan-types.ts'

export type {
  IAppRootWrapper,
  IBuildEnhancer,
  IFormEmitCtx,
  IFormEmitter,
  IFormScopeRuntime,
  IFormWiringCtx,
  IPluginConflict,
  ISchemaAdapterPlugin
}

/** Replaceable `http` Feature registration contributed by built-ins or plugins. */
export type IHttpFeaturePlugin = {
  readonly name: string
  /** Absolute path to the runtime module exporting the `IHttpFeature` instance. */
  readonly modulePath: string
  /** Named export of the `IHttpFeature` object in `modulePath`. */
  readonly exportName: string
}

/**
 * Business Feature a plugin provides by name (`IPartPlugin.features`): the runtime module and its
 * named export holding the Feature object. Effects that declare the name receive it in
 * `ctx.features`; flows whose steps need it become enabled.
 */
export type IFeatureProvider = {
  /** Absolute path to the runtime module exporting the Feature object. */
  readonly modulePath: string
  /** Named export of the Feature object in `modulePath`. */
  readonly exportName: string
}

/** Arguments passed to `IStoreEmitter.emitWiring`. */
export type IStoreWiringCtx = {
  readonly project: IProject
  readonly unit: IUnit
  readonly config: IStoreConfig
  /** Identifier-safe store suffix (`ident(unit.id)`). */
  readonly sid: string
  /** Absolute path to the generated `wiring.ts` file. */
  readonly file: string
  readonly imports: Imports
  readonly body: string[]
}

/** Pluggable store codegen emitter selected by `defineStore({ emit: '<name>', ... })`. */
export type IStoreEmitter = {
  readonly name: string
  /** Emits `IState_<sid>` and `store_<sid>` (plus scoped helpers if any) into `wiring.ts`. */
  readonly emitWiring: (ctx: IStoreWiringCtx) => void
  /** Emits a React hook expression subscribing to a selected slice of `storeExpr`. */
  readonly emitSelect: (args: {
    readonly file: string
    readonly imports: Imports
    readonly storeExpr: string
    readonly selectorExpr: string
  }) => string
  /** Emits a statement mutating one field on `storeExpr` (for event-chain `set` steps). */
  readonly emitSetField: (args: {
    readonly file: string
    readonly imports: Imports
    readonly storeExpr: string
    readonly field: string
    readonly valueExpr: string
  }) => string
  /**
   * Optional: emits a statement applying structural-sharing patch ops to `storeExpr` (for `patch`
   * steps).
   */
  readonly emitPatch?: (args: {
    readonly file: string
    readonly imports: Imports
    readonly storeExpr: string
    readonly opsExpr: string
  }) => string
  /** Optional: emits a statement dispatching `{ type, payload }` to a reducer-backed store. */
  readonly emitDispatch?: (args: {
    readonly file: string
    readonly imports: Imports
    readonly storeExpr: string
    readonly actionType: string
    readonly payloadExpr?: string
  }) => string
  /** Optional: emits an expression reading the current state synchronously (used by context sync). */
  readonly emitGetState?: (args: {
    readonly file: string
    readonly imports: Imports
    readonly storeExpr: string
  }) => string
  /** Optional: emits an expression subscribing a listener `() => void` returning unsubscribe. */
  readonly emitSubscribe?: (args: {
    readonly file: string
    readonly imports: Imports
    readonly storeExpr: string
    readonly listenerExpr: string
  }) => string
  /** Emits an `IStoreHandle` expression for `effects.ts` (`stores: { '<id>': <expr> }`). */
  readonly emitEffectHandle: (args: {
    readonly file: string
    readonly imports: Imports
    readonly storeExpr: string
  }) => string
}

/** Arguments passed to `IResourceEmitter.emitWiring`. */
export type IResourceWiringCtx = {
  readonly project: IProject
  readonly unit: IUnit
  readonly config: IResourceConfig
  /** Identifier-safe resource suffix (`ident(unit.id)`). */
  readonly rid: string
  /** Absolute path to the generated `wiring.ts` file. */
  readonly file: string
  readonly imports: Imports
  readonly body: string[]
}

/** Arguments passed to `IResourceEmitter.emitRead` when a page node binds `{ resource, select? }`. */
export type IResourceReadEmitArgs = {
  readonly project: IProject
  readonly unit: IUnit
  readonly config: IResourceConfig
  readonly resourceId: string
  readonly op: string
  readonly fieldPath?: string
  /** Absolute path to the generated page `.tsx` file. */
  readonly file: string
  /** Absolute path to the generated `wiring.ts` file. */
  readonly wiringFile: string
  readonly imports: Imports
  readonly selectors: SelectorRegistry
}

/** Pluggable resource engine emitter selected by `defineResource({ emit: '<name>', ... })`. */
export type IResourceEmitter = {
  readonly name: string
  /** Emits resource hooks/handles and `const resource_<rid> = { ... }` into `wiring.ts`. */
  readonly emitWiring: (ctx: IResourceWiringCtx) => void
  /**
   * Emits a React hook expression inside a page node for `{ resource: 'res.op', select? }`. Without
   * `fieldPath`, must return `{ status: 'loading' | 'ready' | 'error', data?, error?, refetch? }`.
   */
  readonly emitRead: (args: IResourceReadEmitArgs) => string
  /** Optional root Provider wrappers (e.g. query client provider) added to `app.tsx` when used. */
  readonly appRootWrappers?: readonly IAppRootWrapper[]
}

/** Arguments passed to `IContextEmitter.emitWiring`. */
export type IContextWiringCtx = {
  readonly project: IProject
  readonly unit: IUnit
  readonly config: IContextConfig
  /** Identifier-safe context suffix (`ident(unit.id)`). */
  readonly cid: string
  /** Absolute path to the generated `wiring.ts` file. */
  readonly file: string
  readonly imports: Imports
  readonly selectors: SelectorRegistry
  readonly body: string[]
}

/** Arguments passed to `IContextEmitter.emitProvide` / `wrapProvide` on a providing node. */
export type IContextProvideEmitArgs = {
  readonly ctx: IPageEmitCtx
  readonly state: INodeEmitState
  readonly node: IPageNode
  readonly unit: IUnit
  readonly config: IContextConfig
  readonly cid: string
}

/** Arguments passed to `IContextEmitter.emitRead` on a consumer node binding `{ context, field }`. */
export type IContextReadEmitArgs = {
  readonly ctx: IPageEmitCtx
  readonly state: INodeEmitState
  readonly unit: IUnit
  readonly config: IContextConfig
  readonly cid: string
  readonly field: string
}

/** Pluggable context emitter selected by `defineContext({ emit: '<name>',... })`. */
export type IContextEmitter = {
  readonly name: string
  /** Emits pure-TS context descriptors/hooks into `wiring.ts` (no JSX). */
  readonly emitWiring: (ctx: IContextWiringCtx) => void
  /** Emits provider setup hooks into `state.lines` on a node declaring `node.context`. */
  readonly emitProvide: (args: IContextProvideEmitArgs) => void
  /** Wraps the rendered JSX element of a providing node with the context Provider. */
  readonly wrapProvide: (args: IContextProvideEmitArgs, element: string) => string
  /** Emits a reactive expression reading `field` from the ancestor context provider. */
  readonly emitRead: (args: IContextReadEmitArgs) => string
}

/** Pluggable SPA router app emitter selected by `defineProjectConfig({ router: '<name>' })`. */
export type IRouterAppEmitter = {
  readonly name: string
  /** Emits `.generated/app.tsx` wiring project pages and wrapping any `rootWrappers`. */
  readonly emitApp: (
    project: IProject,
    appFile: string,
    rootWrappers: readonly IAppRootWrapper[]
  ) => string
}

/** Contract default-exported by any plugin's `entry` module (`plugin.ts`). */
export type IPartPlugin = {
  readonly name: string
  readonly layerEmitters?: readonly ILayerEmitter[]
  readonly storeEmitters?: Readonly<Record<string, IStoreEmitter>>
  readonly resourceEmitters?: Readonly<Record<string, IResourceEmitter>>
  readonly contextEmitters?: Readonly<Record<string, IContextEmitter>>
  readonly routerEmitters?: Readonly<Record<string, IRouterAppEmitter>>
  readonly formEmitters?: Readonly<Record<string, IFormEmitter>>
  readonly schemaAdapters?: Readonly<Record<string, ISchemaAdapterPlugin>>
  readonly httpFeatures?: Readonly<Record<string, IHttpFeaturePlugin>>
  /** Business Features this plugin provides, by name. */
  readonly features?: Readonly<Record<string, IFeatureProvider>>
  /** Build-time enhancers executed before codegen emits files. */
  readonly enhancers?: readonly IBuildEnhancer[]
  /** Static root Provider wrappers contributed unconditionally when this plugin is enabled. */
  readonly appRootWrappers?: readonly IAppRootWrapper[]
  /** Dynamic root Provider wrappers computed from `project` and build context (`{ dev }`). */
  readonly getAppRootWrappers?: (
    project: IProject,
    context?: { readonly dev: boolean }
  ) => readonly IAppRootWrapper[]
}

/** Merged runtime plugin registry attached to `project.pluginRegistry` by `scanProject`. */
export type IPluginRegistry = {
  readonly layerEmitters: readonly ILayerEmitter[]
  readonly storeEmitters: ReadonlyMap<string, IStoreEmitter>
  readonly resourceEmitters: ReadonlyMap<string, IResourceEmitter>
  readonly contextEmitters: ReadonlyMap<string, IContextEmitter>
  readonly routerEmitters: ReadonlyMap<string, IRouterAppEmitter>
  readonly formEmitters: ReadonlyMap<string, IFormEmitter>
  readonly schemaAdapters: ReadonlyMap<string, ISchemaAdapterPlugin>
  readonly httpFeatures: ReadonlyMap<string, IHttpFeaturePlugin>
  /** Business Features provided by enabled plugins, by name. */
  readonly features: ReadonlyMap<string, IFeatureProvider>
  readonly enhancers: readonly IBuildEnhancer[]
  readonly appRootWrappers: readonly IAppRootWrapper[]
  readonly appRootWrapperResolvers: readonly ((
    project: IProject,
    context?: { readonly dev: boolean }
  ) => readonly IAppRootWrapper[])[]
  readonly conflicts: readonly IPluginConflict[]
}

/** Mutable builder backing `IPluginRegistry` during `scanProject`. */
export type IMutablePluginRegistry = {
  readonly layerEmitters: ILayerEmitter[]
  readonly layerOwners: Map<string, string>
  readonly storeEmitters: Map<string, IStoreEmitter>
  readonly resourceEmitters: Map<string, IResourceEmitter>
  readonly contextEmitters: Map<string, IContextEmitter>
  readonly routerEmitters: Map<string, IRouterAppEmitter>
  readonly formEmitters: Map<string, IFormEmitter>
  readonly schemaAdapters: Map<string, ISchemaAdapterPlugin>
  readonly httpFeatures: Map<string, IHttpFeaturePlugin>
  readonly features: Map<string, IFeatureProvider>
  readonly enhancers: IBuildEnhancer[]
  readonly emitterOwners: Map<string, string>
  readonly appRootWrappers: IAppRootWrapper[]
  readonly appRootWrapperResolvers: ((
    project: IProject,
    context?: { readonly dev: boolean }
  ) => readonly IAppRootWrapper[])[]
  readonly conflicts: IPluginConflict[]
}

/** Built-in core runtime path for default `fetch` HTTP feature registration. */
const BUILTIN_CORE_PATH = join(import.meta.dirname, 'core/index.ts')
/** Built-in browser runtime path for `xhr` HTTP feature registration. */
const BUILTIN_BROWSER_PATH = join(import.meta.dirname, 'browser/index.ts')

/**
 * Registers a named extension into `target` and records a `PLUGIN_CONFLICT` if another plugin
 * already owns it.
 */
function setOwnedExtension<T>(
  registry: IMutablePluginRegistry,
  kind: string,
  target: Map<string, T>,
  name: string,
  value: T,
  pluginName: string
): void {
  /** Composite ownership key `<kind>:<name>`. */
  const ownerKey = `${kind}:${name}`
  /** Previously registered plugin owning `ownerKey`, if any. */
  const existing = registry.emitterOwners.get(ownerKey)
  if (existing !== undefined && existing !== pluginName) {
    registry.conflicts.push({
      kind,
      id: name,
      existingPlugin: existing,
      conflictingPlugin: pluginName
    })
  }
  registry.emitterOwners.set(ownerKey, pluginName)
  target.set(name, value)
}

/** Creates a fresh plugin registry pre-populated with built-in `http` features (`fetch`, `xhr`). */
export function createPluginRegistry(): IMutablePluginRegistry {
  /** Initial `http` features owned by the framework core and browser runtimes. */
  const httpFeatures = new Map<string, IHttpFeaturePlugin>([
    ['fetch', { name: 'fetch', modulePath: BUILTIN_CORE_PATH, exportName: 'fetchHttp' }],
    ['xhr', { name: 'xhr', modulePath: BUILTIN_BROWSER_PATH, exportName: 'xhrHttp' }]
  ])
  return {
    layerEmitters: [],
    layerOwners: new Map(),
    storeEmitters: new Map(),
    resourceEmitters: new Map(),
    contextEmitters: new Map(),
    routerEmitters: new Map(),
    formEmitters: new Map(),
    schemaAdapters: new Map(),
    httpFeatures,
    features: new Map(),
    enhancers: [],
    emitterOwners: new Map(),
    appRootWrappers: [],
    appRootWrapperResolvers: [],
    conflicts: []
  }
}

/**
 * Merges one dynamically loaded `IPartPlugin` into `registry` in deterministic insertion order,
 * recording conflicts.
 */
export function registerPlugin(registry: IMutablePluginRegistry, plugin: IPartPlugin): void {
  for (const layer of plugin.layerEmitters ?? []) {
    const existing = registry.layerOwners.get(layer.name)
    if (existing !== undefined && existing !== plugin.name) {
      registry.conflicts.push({
        kind: 'layerEmitter',
        id: layer.name,
        existingPlugin: existing,
        conflictingPlugin: plugin.name
      })
      continue
    }
    if (existing === undefined) {
      registry.layerOwners.set(layer.name, plugin.name)
      registry.layerEmitters.push(layer)
    }
  }
  for (const [name, emitter] of Object.entries(plugin.storeEmitters ?? {})) {
    setOwnedExtension(registry, 'storeEmitter', registry.storeEmitters, name, emitter, plugin.name)
  }
  for (const [name, emitter] of Object.entries(plugin.resourceEmitters ?? {})) {
    setOwnedExtension(
      registry,
      'resourceEmitter',
      registry.resourceEmitters,
      name,
      emitter,
      plugin.name
    )
  }
  for (const [name, emitter] of Object.entries(plugin.contextEmitters ?? {})) {
    setOwnedExtension(
      registry,
      'contextEmitter',
      registry.contextEmitters,
      name,
      emitter,
      plugin.name
    )
  }
  for (const [name, emitter] of Object.entries(plugin.routerEmitters ?? {})) {
    setOwnedExtension(
      registry,
      'routerEmitter',
      registry.routerEmitters,
      name,
      emitter,
      plugin.name
    )
  }
  for (const [name, emitter] of Object.entries(plugin.formEmitters ?? {})) {
    setOwnedExtension(registry, 'formEmitter', registry.formEmitters, name, emitter, plugin.name)
  }
  for (const [name, adapter] of Object.entries(plugin.schemaAdapters ?? {})) {
    setOwnedExtension(
      registry,
      'schemaAdapter',
      registry.schemaAdapters,
      name,
      adapter,
      plugin.name
    )
  }
  for (const [name, feature] of Object.entries(plugin.httpFeatures ?? {})) {
    setOwnedExtension(registry, 'httpFeature', registry.httpFeatures, name, feature, plugin.name)
  }
  for (const [name, provider] of Object.entries(plugin.features ?? {})) {
    setOwnedExtension(registry, 'feature', registry.features, name, provider, plugin.name)
  }
  for (const enhancer of plugin.enhancers ?? []) {
    registry.enhancers.push(enhancer)
  }
  for (const wrapper of plugin.appRootWrappers ?? []) {
    registry.appRootWrappers.push(wrapper)
  }
  if (plugin.getAppRootWrappers !== undefined) {
    registry.appRootWrapperResolvers.push(plugin.getAppRootWrappers)
  }
}
