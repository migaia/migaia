/**
 * Opens a project unit source file in VS Code via `dev-server.openSource`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IProjectState } from '../stores/project.ts'

export default defineEffect({
  run: 'openSource',
  reads: ['project'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Opens the given relative file path in the user's editor. */
export async function openSource(ctx: IProjectEffectContext<'open-source'>): Promise<void> {
  const relPath = typeof ctx.detail === 'string' ? ctx.detail : ''
  if (!relPath) return
  const project = ctx.stores.project.get() as IProjectState
  await ctx.resources['dev-server'].openSource({ project: project.projectId, relPath })
}
