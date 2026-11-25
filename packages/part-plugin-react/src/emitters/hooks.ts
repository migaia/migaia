/**
 * Hooks & section-store scope layer emitter (`framework/react/emitters/hooks.ts`): Instantiates
 * section-scoped stores, invokes `node.hooks`, and wraps the element in section Providers.
 */
import { sectionStoresOf, type IPageNode } from '@migaia/part-host'
import {
  ident,
  requireUnit,
  RUNTIME_REACT,
  spec,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '../layer-emitter.ts'
import { bindingExpr } from './bindings.ts'

/** Layer emitter for `node.sectionStore`/`node.stores` providers and `node.hooks` invocations. */
export const hooksLayerEmitter: ILayerEmitter = {
  name: 'hooks',
  beforeRender(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    if (state.inTemplate) {
      state.lines.push('  const { item, itemIndex } = nodeProps')
      state.lines.push('  void item; void itemIndex')
    }

    for (const storeId of sectionStoresOf(node)) {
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
        /**
         * Serialized hook arguments expression with optional reactive `enabled` flag merged in
         * (Core R15).
         */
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
    _ctx: IPageEmitCtx,
    _state: INodeEmitState,
    node: IPageNode,
    _part,
    element: string
  ): string {
    const provided = sectionStoresOf(node)
    let wrapped = element
    for (let i = provided.length - 1; i >= 0; i -= 1) {
      const sid = ident(provided[i])
      wrapped = `<StoreContext_${sid}.Provider value={sectionStore_${sid}}>${wrapped}</StoreContext_${sid}.Provider>`
    }
    return wrapped
  }
}
