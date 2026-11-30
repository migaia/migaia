/** Reports a "point agent here" focus address to `POST /__part/agent/focus` and `ui.agentFocus`. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { partApiUrl } from '../helpers/api-origin.ts'

export default defineEffect({
  run: 'graphPointAgent',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Focuses the agent channel on `detail.address`. */
export async function graphPointAgent(
  ctx: IProjectEffectContext<'graph-point-agent'>
): Promise<void> {
  const raw = ctx.detail as { readonly address?: unknown } | undefined
  const address = typeof raw?.address === 'string' ? raw.address : ''
  if (!address) return
  ctx.stores.ui.update((u) => ({ ...u, agentFocus: [address] }))
  if (typeof fetch === 'function') {
    await fetch(partApiUrl('/__part/agent/focus'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address, addresses: [address] })
    }).catch(() => undefined)
  }
}
