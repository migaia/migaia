/** Switches the active page in the editor top bar and refreshes code preview. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'

export default defineEffect({
  run: 'switchPage',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/**
 * Switches the active draft page to `detail.pageId` and reloads its root node snippet; does nothing
 * when that page is already open.
 */
export async function switchPage(ctx: IProjectEffectContext<'switch-page'>): Promise<void> {
  const detail = ctx.detail as { readonly pageId?: string } | undefined
  if (!detail?.pageId) return
  // Opening the page already open keeps its selection and undo history (a problem jump on it).
  if ((ctx.stores.draft.get() as IDraftState).page?.id === detail.pageId) return
  const project = ctx.stores.project.get() as IProjectState
  const nextPage = project.state?.pages.find((p) => p.id === detail.pageId)
  if (!nextPage) return
  ctx.stores.draft.update((d) => ({
    ...d,
    page: nextPage,
    selected: nextPage.root.id,
    past: [],
    future: []
  }))
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: nextPage.id,
    nodeId: nextPage.root.id
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s) => ({ ...s, codeData }))
  ctx.stores.ui.update((u) => ({ ...u, frameKey: Number(u.frameKey ?? 0) + 1 }))
}
