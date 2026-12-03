/**
 * Hooks & section-store scope layer emitter (`framework/react/emitters/hooks.ts`): Instantiates
 * section-scoped stores, invokes `node.hooks`, and wraps the element in section Providers.
 */
import { sectionStoresOf, type IPageNode } from '@migaia/part-host'
import {
  canonicalStoreId,
  ident,
  requireUnit,
  RUNTIME_REACT,
  spec,
  storeScopeOf,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { bindingExpr } from './bindings.ts'

/**
 * Stores of `node`'s `sectionStore`/`stores` layer that get their own instance and provider: the
 * page- and section-scoped ones. An app store already has its one shared instance, and a part store
 * is created by each part that reads it, so naming either on the layer provides nothing.
 */
function providedStoresOf(ctx: IPageEmitCtx, node: IPageNode): string[] {
  /** Provided store ids, in layer order. */
  const out: string[] = []
  for (const storeId of sectionStoresOf(node)) {
    /** Declared lifetime scope of the store. */
    const scope = storeScopeOf(ctx.project, canonicalStoreId(ctx.project, storeId))
    if (scope === 'page' || scope === 'section') out.push(storeId)
  }
  return out
}

/** Layer emitter for `node.sectionStore`/`node.stores` providers and `node.hooks` invocations. */
export const hooksLayerEmitter: ILayerEmitter = {
  name: 'hooks',
  beforeRender(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    if (state.inTemplate) {
      state.lines.push('  const { item, itemIndex } = nodeProps')
      state.lines.push('  void item; void itemIndex')
    }

    for (const storeId of providedStoresOf(ctx, node)) {
      const sid = ident(storeId)
      const varName = `sectionStore_${sid}`
      ctx.imports.add(spec(ctx.file, RUNTIME_REACT), 'useStoreInstance')
      ctx.imports.add(spec(ctx.file, ctx.wiringFile), `createStore_${sid}`)
      ctx.imports.add(spec(ctx.file, ctx.wiringFile), `StoreContext_${sid}`)
      state.nodeStoreVars.set(storeId, varName)
      state.lines.push(`  const ${varName} = useStoreInstance(createStore_${sid})`)
    }

    for (const h of node.hooks ?? []) {
      const hookUnit = requireUnit(ctx.project, 'hook', h.use)
      if (hookUnit.config.kind === 'hook') {
        const hookAlias = `hookFn_${ident(hookUnit.id)}`
        ctx.imports.add(spec(ctx.file, hookUnit.file), `${hookUnit.config.use} as ${hookAlias}`)
        /** Serialized hook arguments expression with optional reactive `enabled` flag merged in. */
        let argExpr = h.args ? JSON.stringify(h.args) : ''
        if (h.enabled !== undefined) {
          const enabledExpr =
            typeof h.enabled === 'boolean'
              ? String(h.enabled)
              : `Boolean(${bindingExpr(ctx, state, h.enabled)})`
          argExpr = h.args
            ? `{ ...${JSON.stringify(h.args)}, enabled: ${enabledExpr} }`
            : `{ enabled: ${enabledExpr} }`
        }
        state.lines.push(`  const hook_${ident(h.as)} = ${hookAlias}(${argExpr})`)
      }
    }
  },
  wrapElement(
    ctx: IPageEmitCtx,
    _state: INodeEmitState,
    node: IPageNode,
    _part,
    element: string
  ): string {
    const provided = providedStoresOf(ctx, node)
    let wrapped = element
    for (let i = provided.length - 1; i >= 0; i -= 1) {
      const sid = ident(provided[i])
      wrapped = `<StoreContext_${sid}.Provider value={sectionStore_${sid}}>${wrapped}</StoreContext_${sid}.Provider>`
    }
    return wrapped
  }
}
