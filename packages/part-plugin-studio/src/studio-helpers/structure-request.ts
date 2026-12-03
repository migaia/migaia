/** Command-request builder and local fallback mapper for studio structure actions. */
import {
  applyBatchNodes,
  applyCopyNode,
  applyMoveNode,
  applyWrapFragment
} from '../helpers/structure-ops.ts'
import type { IPage } from './types.ts'
import type { IStructureAction } from './types-ext.ts'

/** Maps a structure action into its `/__part/edit` command + payload, if server-supported. */
export function buildStructureEditRequest(
  pageId: string,
  nodeId: string,
  selectedIds: readonly string[],
  action: IStructureAction
): { readonly command: string; readonly payload: Readonly<Record<string, unknown>> } | undefined {
  if (action.op === 'move') {
    return { command: 'move-node', payload: { page: pageId, nodeId, delta: action.delta } }
  }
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
  if (action.op === 'save-fragment') {
    return {
      command: 'wrap-fragment',
      payload: {
        page: pageId,
        mode: 'extract',
        // A node inside a multi-selection extracts every selected sibling; else only the node.
        nodeIds: selectedIds.length > 1 && selectedIds.includes(nodeId) ? selectedIds : [nodeId],
        fragmentId: action.fragmentId,
        title: action.title
      }
    }
  }
  if (action.op === 'batch-delete') {
    return {
      command: 'batch-nodes',
      payload: { page: pageId, nodeIds: selectedIds, action: 'remove' }
    }
  }
  if (action.op === 'batch-move') {
    return {
      command: 'batch-nodes',
      payload: { page: pageId, nodeIds: selectedIds, action: 'move', delta: action.delta }
    }
  }
  return undefined
}

/** Applies the structure action locally as a fallback (and for optimistic draft updates). */
export function applyStructureLocalFallback(
  page: IPage,
  nodeId: string,
  selectedIds: readonly string[],
  action: IStructureAction
):
  | { readonly page: IPage; readonly nextSelected: string; readonly nextIds: readonly string[] }
  | undefined {
  if (action.op === 'move') {
    const moved = applyMoveNode(page, nodeId, action.delta)
    return moved ? { page: moved, nextSelected: nodeId, nextIds: selectedIds } : undefined
  }
  if (action.op === 'copy') {
    const copied = applyCopyNode(page, nodeId)
    return copied
      ? { page: copied.page, nextSelected: copied.newId, nextIds: selectedIds }
      : undefined
  }
  if (action.op === 'wrap-fragment') {
    const wrapped = applyWrapFragment(page, nodeId, action.wrapperPart)
    return wrapped
      ? { page: wrapped.page, nextSelected: wrapped.wrapperId, nextIds: selectedIds }
      : undefined
  }
  if (
    action.op === 'batch-delete' ||
    action.op === 'batch-duplicate' ||
    action.op === 'batch-move'
  ) {
    const batchKind =
      action.op === 'batch-delete'
        ? 'delete'
        : action.op === 'batch-duplicate'
          ? 'duplicate'
          : action.delta < 0
            ? 'move-up'
            : 'move-down'
    const res = applyBatchNodes(page, selectedIds, batchKind)
    return res
      ? {
          page: res.page,
          nextSelected: res.selectedIds[0] ?? page.root.id,
          nextIds: res.selectedIds
        }
      : undefined
  }
  return undefined
}
