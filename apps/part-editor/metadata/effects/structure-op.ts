/**
 * Executes node structure operations (Move Up/Down, Duplicate, Wrap in Fragment, Multi-Select batch ops)
 * via the shared `POST /__part/edit` command endpoint with automatic fallback to `dev-server.writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { applyBatchNodes, applyCopyNode, applyMoveNode, applyWrapFragment } from '../helpers/structure-ops.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IPage, IState, IWritePageResult } from '../types.ts'
import type { IStructureAction } from '../types-ext.ts'

/** Maps a structure action into its `/__part/edit` command + payload, if server-supported. */
function buildEditRequest(
  pageId: string,
  nodeId: string,
  selectedIds: readonly string[],
  action: IStructureAction
): { readonly command: string; readonly payload: Readonly<Record<string, unknown>> } | undefined {
  if (action.op === 'move') return { command: 'move-node', payload: { page: pageId, nodeId, delta: action.delta } }
  if (action.op === 'copy') return { command: 'copy-node', payload: { page: pageId, nodeId } }
  if (action.op === 'wrap-fragment') {
    return {
      command: 'wrap-fragment',
      payload: {
        page: pageId,
        nodeId,
        fragmentId: `${nodeId}-fragment`,
        createFragment: true,
        containerPart: action.wrapperPart ?? 'shadcn:stack'
      }
    }
  }
  if (action.op === 'batch-delete') {
    return { command: 'batch-nodes', payload: { page: pageId, nodeIds: selectedIds, action: 'remove' } }
  }
  if (action.op === 'batch-move') {
    return { command: 'batch-nodes', payload: { page: pageId, nodeIds: selectedIds, action: 'move', delta: action.delta } }
  }
  return undefined
}

/** Applies the structure action locally as a fallback (and for optimistic draft updates). */
function applyLocalFallback(
  page: IPage,
  nodeId: string,
  selectedIds: readonly string[],
  action: IStructureAction
): { readonly page: IPage; readonly nextSelected: string; readonly nextIds: readonly string[] } | undefined {
  if (action.op === 'move') {
    const moved = applyMoveNode(page, nodeId, action.delta)
    return moved ? { page: moved, nextSelected: nodeId, nextIds: selectedIds } : undefined
  }
  if (action.op === 'copy') {
    const copied = applyCopyNode(page, nodeId)
    return copied ? { page: copied.page, nextSelected: copied.newId, nextIds: selectedIds } : undefined
  }
  if (action.op === 'wrap-fragment') {
    const wrapped = applyWrapFragment(page, nodeId, action.wrapperPart)
    return wrapped ? { page: wrapped.page, nextSelected: wrapped.wrapperId, nextIds: selectedIds } : undefined
  }
  if (action.op === 'batch-delete' || action.op === 'batch-duplicate' || action.op === 'batch-move') {
    const batchKind =
      action.op === 'batch-delete'
        ? 'delete'
        : action.op === 'batch-duplicate'
          ? 'duplicate'
          : action.delta < 0
            ? 'move-up'
            : 'move-down'
    const res = applyBatchNodes(page, selectedIds, batchKind)
    return res ? { page: res.page, nextSelected: res.selectedIds[0] ?? page.root.id, nextIds: res.selectedIds } : undefined
  }
  return undefined
}

export default defineEffect({
  run: 'structureOp',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Executes a structure toolbar action through `/__part/edit` (falling back to `writePage`) and refreshes Studio state. */
export async function structureOp(ctx: IProjectEffectContext<'structure-op'>): Promise<void> {
  /** Incoming toolbar action payload. */
  const action = ctx.detail as IStructureAction | undefined
  if (!action) return
  /** Active draft store state. */
  const draft = ctx.stores.draft.get() as IDraftState
  /** Active project store state. */
  const project = ctx.stores.project.get() as IProjectState

  if (action.op === 'toggle-multi-select') {
    ctx.stores.draft.update((d) => {
      const nextMode = !d.multiSelectMode
      const seedIds = nextMode && d.selected ? [d.selected] : []
      return { ...d, multiSelectMode: nextMode, selectedIds: seedIds }
    })
    return
  }
  if (action.op === 'toggle-node-select') {
    const exists = draft.selectedIds.includes(action.nodeId)
    const nextIds = exists ? draft.selectedIds.filter((id) => id !== action.nodeId) : [...draft.selectedIds, action.nodeId]
    ctx.stores.draft.update((d) => ({ ...d, selectedIds: nextIds }))
    return
  }

  if (!draft.page || !draft.selected) return
  /** Active page snapshot before mutation (pushed onto undo history). */
  const prevPage = draft.page
  /** Local fallback result ensuring immediate deterministic behavior. */
  const fallback = applyLocalFallback(draft.page, draft.selected, draft.selectedIds, action)
  /** Command request targeting `POST /__part/edit`. */
  const editReq = buildEditRequest(draft.page.id, draft.selected, draft.selectedIds, action)

  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: { phase: 'writing', lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs, paintMs: undefined }
  }))

  /** True once `/__part/edit` persisted the mutation cleanly. */
  let committedViaEdit = false
  /** Selected node id to focus after reload. */
  let focusNodeId = fallback?.nextSelected ?? draft.selected
  /** Updated multi-select id list after mutation. */
  let nextSelectedIds = fallback?.nextIds ?? draft.selectedIds

  if (editReq) {
    const editRes = (await ctx.resources['dev-server'].runEditCommand({
      project: project.projectId,
      command: editReq.command,
      payload: editReq.payload
    })) as { readonly ok: boolean; readonly affectedIds?: readonly string[] }
    if (editRes.ok) {
      committedViaEdit = true
      if (editRes.affectedIds && editRes.affectedIds.length > 0) focusNodeId = editRes.affectedIds[0]
    }
  }

  if (!committedViaEdit) {
    if (!fallback) return
    const writeRes = (await ctx.resources['dev-server'].writePage({
      project: project.projectId,
      page: fallback.page,
      immediate: true
    })) as IWritePageResult
    if (!writeRes.ok) {
      ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'error', error: writeRes.error } }))
      return
    }
  }

  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  const refreshedPage = nextState.pages.find((p) => p.id === prevPage.id) ?? fallback?.page ?? prevPage
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: refreshedPage.id,
    nodeId: focusNodeId
  })) as { readonly metadata?: unknown; readonly code: string }

  ctx.stores.draft.update((d) => ({
    ...d,
    past: [...(d as unknown as IDraftState).past, prevPage],
    future: [],
    page: refreshedPage,
    selected: focusNodeId,
    selectedIds: nextSelectedIds
  }))
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
  ctx.stores.ui.update((u) => ({
    ...u,
    frameKey: Number((u as unknown as IUiState).frameKey ?? 0) + 1,
    writeStatus: { phase: 'saved', lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs }
  }))
}
