import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IChainDemoState } from '../stores/chain-demo.ts'

/**
 * Pre-activation route guard for `/guarded`: allows when `chain-demo.guardFlag` is true, else
 * redirects.
 */
export function runRouteGuard(ctx: IEffectContext): boolean | string {
  /** Current chain-demo state snapshot containing `guardFlag`. */
  const state = ctx.stores['chain-demo'].get() as IChainDemoState
  return state.guardFlag ? true : '/chains?blocked=1'
}

/** Route guard effect wired into `pages/guarded.json` (`guard: 'route-guard'`). */
export default defineEffect({
  run: 'runRouteGuard',
  reads: ['chain-demo'],
  writes: [],
  resources: []
})
