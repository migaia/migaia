/**
 * Clears the agent focus where the dev server keeps it (the catalog for a hosted project). The
 * graph drops the focus only once cleared; a refusal shows as an error instead of a silent
 * success.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IProjectState } from '../stores/project.ts'

export default defineEffect({
  run: 'graphClearFocus',
  reads: ['project'],
  writes: ['ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Clears the focus on the server, then `ui.agentFocus`. */
export async function graphClearFocus(
  ctx: IProjectEffectContext<'graph-clear-focus'>
): Promise<void> {
  const project = ctx.stores.project.get() as IProjectState
  const res = (await ctx.resources['dev-server'].pointAgent({
    project: project.projectId,
    address: ''
  })) as { readonly ok: boolean; readonly error?: string }
  if (!res.ok) {
    ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'error', error: res.error } }))
    return
  }
  ctx.stores.ui.update((u) => ({ ...u, agentFocus: [] }))
}
