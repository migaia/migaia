/**
 * Region and grid actions of the layout designer. Each action changes the layout tree in the draft;
 * once the layout is saved the tree is written to `layouts/<id>.ts` through the page write (the
 * server rewrites only the tree), and the declared slots follow through `set-unit-config`.
 */
import { defineEffect } from '@migaia/part-host'
import { applyDesignerTreeAction, type ILayoutDesignerAction } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { writingStatus, writtenStatus } from '../helpers/designer-status.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { isLayoutPage, isUnsavedLayoutPage, layoutSlotsEdit } from '../helpers/layout-page.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { INode, IPage, IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'designerWrite',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Actions that change which slots the layout declares. */
const SLOT_ACTIONS: ReadonlySet<ILayoutDesignerAction['type']> = new Set([
  'add',
  'remove',
  'primary'
])

/** Writes the saved tree `next`, then its slot declarations when the action moved slots. */
async function storeTree(
  ctx: IProjectEffectContext<'designer-write'>,
  next: IPage,
  action: ILayoutDesignerAction
): Promise<void> {
  const project = ctx.stores.project.get() as IProjectState
  ctx.stores.ui.update((u) => writingStatus(u as unknown as IUiState) as never)
  const written = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: next,
    immediate: true
  })) as IWritePageResult
  /** True while every write succeeded. */
  let ok = written.ok && written.coalesced !== true
  /** Server error of a failed write. */
  let error = written.error
  /** Slot declarations of the saved tree, sent when the action moved slots. */
  const slotsEdit = ok && SLOT_ACTIONS.has(action.type) ? layoutSlotsEdit(next) : undefined
  if (slotsEdit !== undefined) {
    const res = (await ctx.resources['dev-server'].runEditCommand({
      project: project.projectId,
      ...slotsEdit
    })) as IEditCommandHttpResult
    ok = res.ok
    error = res.error
  }
  ctx.stores.ui.update((u) => writtenStatus(u as unknown as IUiState, ok, error) as never)
  if (!ok) return
  const state = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: next.id,
    nodeId: next.root.id
  })) as IProjectState['codeData']
  ctx.stores.project.update((s) => ({ ...s, state, codeData }))
}

/** Effect entry point: applies one region or grid action to the layout tree. */
export async function designerWrite(ctx: IProjectEffectContext<'designer-write'>): Promise<void> {
  const action = ctx.detail as ILayoutDesignerAction | undefined
  const project = ctx.stores.project.get() as IProjectState
  if (action === undefined || project.state?.readOnly === true) return
  const draft = ctx.stores.draft.get() as IDraftState
  const page = draft.page
  if (page === undefined || !isLayoutPage(page)) return
  const ui = ctx.stores.ui.get() as IUiState
  /** Tree after the action. */
  const root = applyDesignerTreeAction(page.root as never, action, ui.deviceWidth)
  if (root === undefined) return
  /** Draft page after the action. */
  const next: IPage = { ...page, root: root as unknown as INode }
  /** Selection after a rename follows the renamed region. */
  const selected =
    action.type === 'rename' && draft.selected === action.id ? action.next : draft.selected
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, page, null),
    page: next,
    selected
  }))
  if (!isUnsavedLayoutPage(page)) await storeTree(ctx, next, action)
}
