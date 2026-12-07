/**
 * Keeps the hosted project's change list current: on each `studio:remote-watch` check it reads who
 * changed what when the catalog revision moved since the last read. Local dev keeps no revision
 * history here, so it is not asked.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IProjectChange, IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'pullChanges',
  reads: ['project'],
  writes: ['ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Reads the change list when the revision differs from the one it was read at. */
export async function pullChanges(ctx: IProjectEffectContext<'pull-changes'>): Promise<void> {
  const project = ctx.stores.project.get() as IProjectState
  /** Catalog revision the editor holds. */
  const rev = project.state?.rev
  if (typeof rev !== 'number' || (ctx.stores.ui.get() as IUiState).changesRev === rev) return
  const answer = (await ctx.resources['dev-server'].listChanges({
    project: project.projectId
  })) as { readonly items?: readonly IProjectChange[] }
  if (!Array.isArray(answer.items)) return
  /** Listed changes. */
  const changes = answer.items
  ctx.stores.ui.update((u) => ({ ...u, changes, changesRev: rev }))
}
