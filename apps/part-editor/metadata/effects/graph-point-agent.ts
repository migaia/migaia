/**
 * Points the project's agent at an address ("point agent here"). The dev server keeps the focus
 * (the catalog for a hosted project), where the agent's `graph_focus` reads it; the graph marks it
 * only once kept, and a refusal shows as an error instead of a silent success.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IProjectState } from '../stores/project.ts'

export default defineEffect({
  run: 'graphPointAgent',
  reads: ['project'],
  writes: ['ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Sends `detail.address` as the agent focus and marks it on the graph once kept. */
export async function graphPointAgent(
  ctx: IProjectEffectContext<'graph-point-agent'>
): Promise<void> {
  const raw = ctx.detail as { readonly address?: unknown } | undefined
  const address = typeof raw?.address === 'string' ? raw.address : ''
  if (!address) return
  const project = ctx.stores.project.get() as IProjectState
  const res = (await ctx.resources['dev-server'].pointAgent({
    project: project.projectId,
    address
  })) as { readonly ok: boolean; readonly error?: string }
  if (!res.ok) {
    ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'error', error: res.error } }))
    return
  }
  ctx.stores.ui.update((u) => ({ ...u, agentFocus: [address] }))
}
