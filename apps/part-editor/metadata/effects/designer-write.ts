/**
 * Writes of the layout designer. Region and grid actions change the layout tree in the draft; once
 * the layout is saved they are written to `layouts/<id>.ts` through the shared page write (the
 * server rewrites only the tree), and the declared slots follow through `set-unit-config`. The
 * status bar helpers and the state refresh here are shared by the other designer effects.
 */
import { defineEffect } from '@migaia/part-host'
import { applyDesignerTreeAction, type ILayoutDesignerAction } from '@migaia/part-plugin-studio'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { isLayoutPage, isUnsavedLayoutPage, layoutSlotsEdit } from '../helpers/layout-page.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { INode, IPage, IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'designerWrite',
  writes: ['designer', 'draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Stores and resources the designer effects share. */
export type IDesignerCtx = Pick<IProjectEffectContext<'designer-write'>, 'stores' | 'resources'>

/** Actions that change which slots the layout declares. */
const SLOT_ACTIONS: ReadonlySet<ILayoutDesignerAction['type']> = new Set([
  'add',
  'remove',
  'primary'
])

/** Marks a write as started in the status bar. */
export function markWriting(ctx: IDesignerCtx): void {
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: {
      phase: 'writing',
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: undefined
    }
  }))
}

/** Shows the outcome of a write in the status bar. */
export function markWritten(ctx: IDesignerCtx, ok: boolean, error: string | undefined): void {
  ctx.stores.ui.update((u) => ({
    ...u,
    writeStatus: {
      phase: ok ? 'saved' : 'error',
      error,
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: (u as unknown as IUiState).writeStatus.paintMs
    }
  }))
}

/** Runs one shared edit command for the open project. */
export function runEdit(
  ctx: IDesignerCtx,
  command: string,
  payload: Readonly<Record<string, unknown>>
): Promise<IEditCommandHttpResult> {
  const project = ctx.stores.project.get() as IProjectState
  return ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command,
    payload
  }) as Promise<IEditCommandHttpResult>
}

/** Writes a page (or the layout tree page) immediately; true when the server stored it. */
export async function writeNow(ctx: IDesignerCtx, page: IPage): Promise<boolean> {
  const project = ctx.stores.project.get() as IProjectState
  const result = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page,
    immediate: true
  })) as IWritePageResult
  return result.ok && result.coalesced !== true
}

/** Reloads the scanned state and the saved layout source shown by the designer. */
export async function refresh(ctx: IDesignerCtx, page: IPage | undefined): Promise<IState> {
  const project = ctx.stores.project.get() as IProjectState
  const state = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  /** Source of the saved layout, when the draft is one. */
  const codeData =
    page !== undefined && isLayoutPage(page) && !isUnsavedLayoutPage(page)
      ? ((await ctx.resources['dev-server'].getNodeCode({
          project: project.projectId,
          pageId: page.id,
          nodeId: page.root.id
        })) as IProjectState['codeData'])
      : project.codeData
  ctx.stores.project.update((s) => ({ ...s, state, codeData }))
  return state
}

/** Applies a region or grid action to the layout tree, writing it once the layout is saved. */
export async function applyTreeAction(
  ctx: IDesignerCtx,
  action: ILayoutDesignerAction
): Promise<void> {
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
  if (isUnsavedLayoutPage(page)) return
  markWriting(ctx)
  /** True when the tree is stored. */
  let ok = await writeNow(ctx, next)
  /** Error of the slot declaration write, if it failed. */
  let error: string | undefined
  /** Slot declarations of the saved tree, sent when the action moved slots. */
  const slotsEdit = ok && SLOT_ACTIONS.has(action.type) ? layoutSlotsEdit(next) : undefined
  if (slotsEdit !== undefined) {
    const res = await runEdit(ctx, slotsEdit.command, slotsEdit.payload)
    ok = res.ok
    error = res.error
  }
  markWritten(ctx, ok, error)
  if (ok) await refresh(ctx, next)
}

/** Effect entry point: applies one region or grid action. */
export async function designerWrite(ctx: IProjectEffectContext<'designer-write'>): Promise<void> {
  const action = ctx.detail as ILayoutDesignerAction | undefined
  if (action !== undefined) await applyTreeAction(ctx, action)
}
