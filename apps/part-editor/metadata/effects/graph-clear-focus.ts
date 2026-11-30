/** Clears active agent focus via `POST /__part/agent/focus` and `ui.agentFocus`. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { partApiUrl } from '../helpers/api-origin.ts'

export default defineEffect({
  run: 'graphClearFocus',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Clears `ui.agentFocus` and notifies `/__part/agent/focus`. */
export async function graphClearFocus(
  ctx: IProjectEffectContext<'graph-clear-focus'>
): Promise<void> {
  ctx.stores.ui.update((u) => ({ ...u, agentFocus: [] }))
  if (typeof fetch === 'function') {
    await fetch(partApiUrl('/__part/agent/focus'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clear: true })
    }).catch(() => undefined)
  }
}
