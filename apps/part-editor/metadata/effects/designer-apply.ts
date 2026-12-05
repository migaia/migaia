/**
 * Applies the saved layout of the designer to one page, or to no page. One page uses a layout at a
 * time: the new page takes the layout first, then the page that used it before drops it, so a
 * failed write never leaves the layout on no page. The preview follows the page write.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { writingStatus, writtenStatus } from '../helpers/designer-status.ts'
import { NO_PAGE } from '../helpers/designer-sources.ts'
import type { IDesignerState } from '../stores/designer.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IPage, IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'designerApply',
  reads: ['designer'],
  writes: ['project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Page with its layout field as written in `pages/<id>.json`. */
type IPageWithLayout = IPage & { layout?: string }

/** Page `page` with its layout set to `layoutId`, or without a layout when it is empty. */
function withLayout(page: IPageWithLayout, layoutId: string): IPageWithLayout {
  /** Page record to write. */
  const next = { ...page }
  if (layoutId === '') delete next.layout
  else next.layout = layoutId
  return next
}

/** Effect entry point: applies the saved layout to `detail.pageId` (empty for no page). */
export async function designerApply(ctx: IProjectEffectContext<'designer-apply'>): Promise<void> {
  const designer = ctx.stores.designer.get() as IDesignerState
  const project = ctx.stores.project.get() as IProjectState
  /** Value chosen in the apply-to-page select. */
  const chosen = (ctx.detail as { readonly pageId?: string } | undefined)?.pageId ?? ''
  /** Page that takes the layout; empty for none (the select's "none" value). */
  const pageId = chosen === NO_PAGE ? '' : chosen
  if (designer.layoutId === '' || project.state?.readOnly === true) return
  /** Pages of the project. */
  const pages = (project.state?.pages ?? []) as readonly IPageWithLayout[]
  /** Page using the layout now. */
  const current = pages.find((page) => page.layout === designer.layoutId)
  if (current?.id === pageId) return
  /** Pages to write in order: the new page first, then the page that drops the layout. */
  const writes: IPageWithLayout[] = []
  /** Page that takes the layout. */
  const target = pages.find((page) => page.id === pageId)
  if (target !== undefined) writes.push(withLayout(target, designer.layoutId))
  if (current !== undefined) writes.push(withLayout(current, ''))
  ctx.stores.ui.update((u) => writingStatus(u as unknown as IUiState) as never)
  /** True while every write succeeded. */
  let ok = true
  /** Server error of the failed write. */
  let error: string | undefined
  for (const page of writes) {
    const res = (await ctx.resources['dev-server'].writePage({
      project: project.projectId,
      page,
      immediate: true
    })) as IWritePageResult
    ok = res.ok && res.coalesced !== true
    error = res.error
    if (!ok) break
  }
  ctx.stores.ui.update((u) => writtenStatus(u as unknown as IUiState, ok, error) as never)
  const state = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  ctx.stores.project.update((s) => ({ ...s, state }))
}
