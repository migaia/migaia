/**
 * Pluggable Context emitter (`framework/react/emitters/context.ts`, D11 / State R14):
 *
 * - Default store-backed implementation: the providing node holds a `Store` synced from backing
 *   stores via `useSyncContextStore`; each consumer subscribes ONLY to the specific field it reads
 *   (`useSelect(ctxStore, sel_ctx_<id>_<field>)`), so changing one field NEVER re-renders consumers
 *   of other fields.
 * - When `config.emit` is set, delegates wiring, provide, wrap, and read cleanly to the registered
 *   `IContextEmitter` plugin in `project.pluginRegistry.contextEmitters`.
 */
import type {
  IContextEmitter,
  IContextProvideEmitArgs,
  IContextReadEmitArgs,
  IContextWiringCtx
} from '@migaia/part-host'
import type { IPageNode, IProject, IUnit } from '@migaia/part-host'
import {
  buildPropertyAccess,
  contextEmitterOf,
  ident,
  isExternalSourceStore,
  requireUnit,
  RUNTIME_CORE,
  RUNTIME_REACT,
  spec,
  storeEmitterOf,
  type ILayerEmitter,
  type Imports,
  type INodeEmitState,
  type IPageEmitCtx,
  type SelectorRegistry
} from '../layer-emitter.ts'

/**
 * Emits a synchronous state-read expression for one backing store (built-in, `source`, or plugin
 * `emit`).
 */
function emitStoreGetExpr(
  project: IProject,
  storeId: string,
  file: string,
  imports: Imports
): string {
  /** Store identifier suffix. */
  const sid = ident(storeId)
  /** Store expression in `wiring.ts`. */
  const storeExpr = `store_${sid}`
  /** Optional plugin store emitter for `storeId`. */
  const emitter = storeEmitterOf(project, storeId)
  if (emitter !== undefined) {
    return emitter.emitGetState
      ? emitter.emitGetState({ file, imports, storeExpr })
      : `${storeExpr}.getState()`
  }
  return isExternalSourceStore(project, storeId) ? `${storeExpr}.getState()` : `${storeExpr}.get()`
}

/** Emits a subscribe expression returning an unsubscribe function for one backing store. */
function emitStoreSubExpr(
  project: IProject,
  storeId: string,
  file: string,
  imports: Imports
): string {
  /** Store identifier suffix. */
  const sid = ident(storeId)
  /** Store expression in `wiring.ts`. */
  const storeExpr = `store_${sid}`
  /** Optional plugin store emitter for `storeId`. */
  const emitter = storeEmitterOf(project, storeId)
  if (emitter?.emitSubscribe !== undefined) {
    return emitter.emitSubscribe({ file, imports, storeExpr, listenerExpr: 'onChange' })
  }
  return `${storeExpr}.subscribe(onChange)`
}

/**
 * Default store-backed `IContextEmitter`: per-field `useSelect` subscriptions with zero sibling
 * re-renders.
 */
export const defaultContextEmitter: IContextEmitter = {
  name: 'default',
  emitWiring(ctx: IContextWiringCtx): void {
    const { project, unit, config, cid, file, imports, body } = ctx
    /** Core runtime import specifier. */
    const coreSpec = spec(file, RUNTIME_CORE)
    /** React runtime import specifier. */
    const reactSpec = spec(file, RUNTIME_REACT)
    imports.add('react', 'createContext')
    imports.add('react', 'useContext')
    imports.add(coreSpec, 'Store')
    imports.add(coreSpec, 'CoreErrorCode')
    imports.add(coreSpec, 'coreErrorText')
    imports.add(coreSpec, 'createCoreError')
    imports.add(reactSpec, 'useStoreInstance')
    imports.add(reactSpec, 'useSyncContextStore')

    /** Unique backing store ids referenced by this context's fields. */
    const uniqueStores: string[] = []
    /** Dedup set for backing store ids. */
    const seenStores = new Set<string>()
    /** Field reader property expressions `{ field: store.get().path }`. */
    const readEntries: string[] = []
    /** Type field declarations for `IContextState_<cid>`. */
    const typeFields: string[] = []

    for (const [field, src] of Object.entries(config.fields)) {
      if (!seenStores.has(src.store)) {
        seenStores.add(src.store)
        uniqueStores.push(src.store)
      }
      const getExpr = emitStoreGetExpr(project, src.store, file, imports)
      readEntries.push(
        `${JSON.stringify(field)}: ${buildPropertyAccess(getExpr, src.select, true)}`
      )
      typeFields.push(`readonly ${JSON.stringify(field)}: any`)
    }

    /** Per-store unsubscribe binding statements inside `subscribeCtx_<cid>`. */
    const subLines: string[] = []
    /** Unsubscribe calls executed during cleanup. */
    const unsubCalls: string[] = []
    for (let i = 0; i < uniqueStores.length; i += 1) {
      subLines.push(`  const u${i} = ${emitStoreSubExpr(project, uniqueStores[i], file, imports)}`)
      unsubCalls.push(`u${i}()`)
    }

    body.push(
      `export type IContextState_${cid} = { ${typeFields.join('; ')} }`,
      `export const Ctx_${cid} = createContext<Store<IContextState_${cid}> | undefined>(undefined)`,
      `function readCtx_${cid}(): IContextState_${cid} {`,
      `  return { ${readEntries.join(', ')} }`,
      '}',
      `function subscribeCtx_${cid}(onChange: () => void): () => void {`,
      ...subLines,
      `  return () => { ${unsubCalls.join('; ')} }`,
      '}',
      `export function createCtxStore_${cid}(): Store<IContextState_${cid}> {`,
      `  return new Store(readCtx_${cid}())`,
      '}',
      `export function useProvideCtx_${cid}(): Store<IContextState_${cid}> {`,
      `  const ctxStore = useStoreInstance(createCtxStore_${cid})`,
      `  useSyncContextStore(ctxStore, readCtx_${cid}, subscribeCtx_${cid})`,
      '  return ctxStore',
      '}',
      `export function useCtxStore_${cid}(): Store<IContextState_${cid}> {`,
      `  const ctxStore = useContext(Ctx_${cid})`,
      `  if (ctxStore === undefined) throw createCoreError(CoreErrorCode.CONTEXT_PROVIDER_MISSING, coreErrorText.contextProviderMissing('${unit.id}'))`,
      '  return ctxStore',
      '}'
    )
  },
  emitProvide({ ctx, state, unit, cid }: IContextProvideEmitArgs): void {
    /** Relative import specifier to `wiring.ts`. */
    const wiringSpec = spec(ctx.file, ctx.wiringFile)
    ctx.imports.add(wiringSpec, `Ctx_${cid}`)
    ctx.imports.add(wiringSpec, `useProvideCtx_${cid}`)
    /** Local variable name holding this provider node's context store. */
    const varName = `ctxStore_${cid}`
    state.nodeContextVars.set(unit.id, varName)
    state.lines.push(`  const ${varName} = useProvideCtx_${cid}()`)
  },
  wrapProvide({ cid }: IContextProvideEmitArgs, element: string): string {
    return `<Ctx_${cid}.Provider value={ctxStore_${cid}}>${element}</Ctx_${cid}.Provider>`
  },
  emitRead({ ctx, state, unit, cid, field }: IContextReadEmitArgs): string {
    /** Relative import specifier to `wiring.ts`. */
    const wiringSpec = spec(ctx.file, ctx.wiringFile)
    /** Relative import specifier to the React runtime. */
    const reactSpec = spec(ctx.file, RUNTIME_REACT)
    /** Local variable holding the ancestor context `Store` instance. */
    let varName = state.nodeContextVars.get(unit.id)
    if (varName === undefined) {
      varName = `ctxStore_${cid}`
      state.nodeContextVars.set(unit.id, varName)
      ctx.imports.add(wiringSpec, `useCtxStore_${cid}`)
      state.lines.push(`  const ${varName} = useCtxStore_${cid}()`)
    }
    /** State type imported from `wiring.ts` for the hoisted field selector. */
    const stateType = `IContextState_${cid}`
    ctx.imports.add(wiringSpec, `type ${stateType}`)
    ctx.imports.add(reactSpec, 'useSelect')
    /** Hoisted module-level selector for this single context field. */
    const selName = ctx.selectors.storeField(`ctx_${cid}`, field, stateType)
    return `useSelect(${varName}, ${selName})`
  }
}

/**
 * Resolves the active `IContextEmitter` for `contextId` (plugin emitter when `emit` is set, else
 * default).
 */
export function resolveContextEmitter(project: IProject, contextId: string): IContextEmitter {
  return contextEmitterOf(project, contextId) ?? defaultContextEmitter
}

/** Emits all `context` units into `wiring.ts` via their selected `IContextEmitter`. */
export function emitWiringContexts(
  project: IProject,
  contexts: readonly IUnit[],
  file: string,
  imports: Imports,
  selectors: SelectorRegistry,
  body: string[]
): void {
  if (contexts.length === 0) return
  body.push('', '// contexts')
  for (const unit of contexts) {
    if (unit.config.kind !== 'context') continue
    /** Resolved context emitter (`emit` plugin or built-in store-backed default). */
    const emitter = resolveContextEmitter(project, unit.id)
    emitter.emitWiring({
      project,
      unit,
      config: unit.config,
      cid: ident(unit.id),
      file,
      imports,
      selectors,
      body
    })
  }
}

/** Layer emitter wiring `node.context` providers using the context unit's active `IContextEmitter`. */
export const contextLayerEmitter: ILayerEmitter = {
  name: 'context',
  beforeRender(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    if (node.context === undefined) return
    /** Context unit referenced by `node.context`. */
    const unit = requireUnit(ctx.project, 'context', node.context)
    if (unit.config.kind !== 'context') return
    const emitter = resolveContextEmitter(ctx.project, unit.id)
    emitter.emitProvide({ ctx, state, node, unit, config: unit.config, cid: ident(unit.id) })
  },
  wrapElement(
    ctx: IPageEmitCtx,
    state: INodeEmitState,
    node: IPageNode,
    _part,
    element: string
  ): string {
    if (node.context === undefined) return element
    /** Context unit referenced by `node.context`. */
    const unit = requireUnit(ctx.project, 'context', node.context)
    if (unit.config.kind !== 'context') return element
    const emitter = resolveContextEmitter(ctx.project, unit.id)
    return emitter.wrapProvide(
      { ctx, state, node, unit, config: unit.config, cid: ident(unit.id) },
      element
    )
  }
}
