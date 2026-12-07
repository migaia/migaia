/**
 * Problem row click in the top bar: opens the page the problem is about when another page is open,
 * then selects its node and scrolls the preview to it.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'
import { selectNode } from './select-node.ts'
import { switchPage } from './switch-page.ts'

export default defineEffect({
  run: 'jumpToProblem',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Opens `detail.pageId` when it is not the open page and selects `detail.nodeId` on it. */
export async function jumpToProblem(ctx: IProjectEffectContext<'jump-to-problem'>): Promise<void> {
  const detail = ctx.detail as { readonly pageId?: string; readonly nodeId?: string } | undefined
  if (!detail?.pageId || !detail.nodeId) return
  /** Draft before the jump. */
  const draft = ctx.stores.draft.get() as IDraftState
  if (draft.page?.id !== detail.pageId) {
    await switchPage({ ...ctx, detail: { pageId: detail.pageId } } as never)
  }
  await selectNode({ ...ctx, detail: { id: detail.nodeId, scroll: true } } as never)
}
