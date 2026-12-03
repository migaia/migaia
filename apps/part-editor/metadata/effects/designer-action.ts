/**
 * Routes one layout designer action: selection, names and saving, region and grid edits, applying
 * the saved layout to a page, and closing the designer, which returns to the page shown before.
 */
import { defineEffect } from '@migaia/part-host'
import type { ILayoutDesignerAction } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDesignerState } from '../stores/designer.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IPage } from '../types.ts'
import { applyNames, saveLayout } from './designer-save.ts'
import {
  applyTreeAction,
  markWriting,
  markWritten,
  refresh,
  writeNow,
  type IDesignerCtx
} from './designer-write.ts'

export default defineEffect({
  run: 'designerAction',
  writes: ['designer', 'draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Page `page` with its layout set to `layoutId`, or without a layout when it is empty. */
function withLayout(page: IPage, layoutId: string): IPage {
  /** Page record to write. */
  const next = { ...(page as IPage & { layout?: string }) }
  if (layoutId === '') delete next.layout
  else next.layout = layoutId
  return next
}

/** Applies the saved layout to `pageId` (or to no page); the preview follows the page write. */
async function applyToPage(ctx: IDesignerCtx, pageId: string): Promise<void> {
  const designer = ctx.stores.designer.get() as IDesignerState
  const project = ctx.stores.project.get() as IProjectState
  if (designer.layoutId === '') return
  /** Pages of the project. */
  const pages = (project.state?.pages ?? []) as readonly (IPage & { layout?: string })[]
  /** Page using the layout now. */
  const current = pages.find((page) => page.layout === designer.layoutId)
  if (current?.id === pageId) return
  /** Page that takes the layout. */
  const target = pages.find((page) => page.id === pageId)
  markWriting(ctx)
  /** True while every write succeeded. */
  let ok = true
  // The new page takes the layout first: a failed write then leaves the old page as it was.
  if (target !== undefined) ok = await writeNow(ctx, withLayout(target, designer.layoutId))
  if (ok && current !== undefined) ok = await writeNow(ctx, withLayout(current, ''))
  markWritten(ctx, ok, undefined)
  await refresh(ctx, (ctx.stores.draft.get() as IDraftState).page)
}

/** Closes the designer and shows the page shown before it opened. */
function closeDesigner(ctx: IDesignerCtx): void {
  const designer = ctx.stores.designer.get() as IDesignerState
  const project = ctx.stores.project.get() as IProjectState
  /** Pages of the project. */
  const pages = project.state?.pages ?? []
  /** Page to show again. */
  const page = pages.find((p) => p.id === designer.returnPageId) ?? pages[0]
  ctx.stores.designer.update((s) => ({ ...s, open: false, layoutId: '', returnPageId: '' }))
  ctx.stores.draft.update((d) => ({
    ...d,
    page,
    selected: page?.root.id,
    past: [],
    future: [],
    i18nPast: [],
    i18nFuture: []
  }))
}

/** Routes one designer action. */
export async function designerAction(ctx: IProjectEffectContext<'designer-action'>): Promise<void> {
  const action = ctx.detail as ILayoutDesignerAction | undefined
  if (action === undefined) return
  if ((ctx.stores.project.get() as IProjectState).state?.readOnly === true) return
  if (action.type === 'select') {
    ctx.stores.draft.update((d) => ({ ...d, selected: action.id }))
    return
  }
  if (action.type === 'names') return applyNames(ctx, action.zh, action.en)
  if (action.type === 'save') return saveLayout(ctx, action.zh, action.en)
  if (action.type === 'apply') return applyToPage(ctx, action.pageId)
  if (action.type === 'close') return closeDesigner(ctx)
  return applyTreeAction(ctx, action)
}
