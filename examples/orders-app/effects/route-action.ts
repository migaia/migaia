import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Route action effect wired into `pages/guarded.json` (`action: 'route-action'`). */
export function runGuardedAction(ctx: IEffectContext): string {
  /** Formatted string representation of the submitted route action payload. */
  const summary = `action:${typeof ctx.detail === 'string' ? ctx.detail : JSON.stringify(ctx.detail ?? 'ok')}`
  ctx.stores['chain-demo'].setField?.('actionResult', summary)
  return summary
}

/** Route mutation action effect invoked via `submitRouteAction(payload)` on `/guarded`. */
export default defineEffect({
  run: 'runGuardedAction',
  reads: [],
  writes: ['chain-demo'],
  resources: []
})
