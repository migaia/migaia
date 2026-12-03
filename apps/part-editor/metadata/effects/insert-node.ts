/**
 * Inserts a dropped part into a container node (appended as last child) or right after a leaf node,
 * persisting through `POST /__part/edit` (`add-node`) with fallback to `writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { applyInsertNode } from '../helpers/draft-ops.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { buildPartLookup, locate, lookupPart } from '../helpers/tree.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IPage, IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'insertNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Resolves container parent id and sibling insertion index (`undefined` = append last child). */
function resolveDropPlacement(
  page: IPage,
  partLookup: ReturnType<typeof buildPartLookup>,
  targetId: string
): { readonly parentId: string; readonly insertIndex: number | undefined } {
  /** Located drop target node and its parent container. */
  const located = locate(page.root, targetId)
  /** Declared part config of the drop target node. */
  const targetPart = located ? lookupPart(partLookup, located.node.part) : undefined
  if (targetPart?.config?.container === true) {
    return { parentId: targetId, insertIndex: undefined }
  }
  if (located?.parent) {
    /** Index of the dropped-on leaf inside its parent's children. */
    const siblings = located.parent.children ?? []
    const leafIndex = siblings.findIndex((c) => c.id === located.node.id)
    return {
      parentId: located.parent.id,
      insertIndex: leafIndex >= 0 ? leafIndex + 1 : undefined
    }
  }
  return { parentId: page.root.id, insertIndex: undefined }
}

/** Inserts a new part instance into `parentId` (container append or leaf insert-after). */
export async function insertNode(ctx: IProjectEffectContext<'insert-node'>): Promise<void> {
  const detail = ctx.detail as
    | {
        readonly partId: string
        readonly parentId: string
        readonly at?: { readonly x: number; readonly y: number }
        /** Named slot of `parentId` to place the part in (a drop on an outline slot row). */
        readonly slot?: string
      }
    | undefined
  if (!detail) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  const ui = ctx.stores.ui.get() as IUiState
  if (!draft.page || !project.state) return
  const partLookup = buildPartLookup(project.state.units)
  const partUnit = lookupPart(partLookup, detail.partId)
  if (!partUnit || partUnit.config?.role === 'cell') return

  // A slot drop goes into that slot of the owner; any other drop resolves its container.
  const { parentId: resolvedParentId, insertIndex } =
    detail.slot === undefined
      ? resolveDropPlacement(draft.page, partLookup, detail.parentId)
      : { parentId: detail.parentId, insertIndex: undefined }
  const res = applyInsertNode(
    draft.page,
    partUnit,
    resolvedParentId,
    detail.at,
    ui.locale,
    undefined,
    insertIndex
  )
  if (!res) return

  const prev = draft.page
  ctx.stores.draft.update((d) => ({ ...d, dragPart: undefined }))
  ctx.stores.ui.update((u) => {
    const cur = u as unknown as IUiState
    return {
      ...u,
      pendingWrites: (cur.pendingWrites ?? 0) + 1,
      pendingWriteAt: performance.now(),
      writeStatus: {
        phase: 'writing',
        lastWriteMs: cur.writeStatus.lastWriteMs,
        paintMs: undefined
      }
    }
  })

  /** Persist through shared `POST /__part/edit` (`add-node`), falling back to `writePage` on 404. */
  const editRes = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'add-node',
    payload: {
      page: prev.id,
      parentId: resolvedParentId,
      node: res.createdNode,
      ...(detail.slot === undefined ? {} : { slot: detail.slot }),
      ...(insertIndex !== undefined ? { index: insertIndex } : {})
    }
  })) as { readonly ok: boolean; readonly error?: string; readonly status?: number }

  let ok = editRes.ok
  let errorText = editRes.error
  let lastWriteMs: number | undefined
  // The whole-page fallback only knows children, so a slot insert has no fallback.
  if (!editRes.ok && editRes.status === 404 && detail.slot === undefined) {
    const writeRes = (await ctx.resources['dev-server'].writePage({
      project: project.projectId,
      page: res.page,
      immediate: true
    })) as IWritePageResult
    if (writeRes.coalesced) ok = true
    else {
      ok = writeRes.ok
      errorText = writeRes.error
      lastWriteMs = writeRes.lastWriteMs
    }
  }

  ctx.stores.ui.update((u) => {
    const cur = u as unknown as IUiState
    const remaining = Math.max(0, (cur.pendingWrites ?? 1) - 1)
    return {
      ...u,
      pendingWrites: remaining,
      writeStatus: {
        phase: !ok ? 'error' : remaining > 0 ? 'writing' : 'saved',
        error: errorText,
        lastWriteMs: lastWriteMs ?? cur.writeStatus.lastWriteMs,
        paintMs: cur.writeStatus.paintMs
      }
    }
  })
  if (!ok) return

  const [nextState, codeData] = (await Promise.all([
    ctx.resources['dev-server'].getState({ project: project.projectId }),
    ctx.resources['dev-server'].getNodeCode({
      project: project.projectId,
      pageId: res.page.id,
      nodeId: res.newId
    })
  ])) as [IState, { readonly metadata?: unknown; readonly code: string }]

  /** Authoritative persisted page returned by the dev server, falling back to local `res.page`. */
  const serverPage = nextState.pages.find((p) => p.id === res.page.id) ?? res.page
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, prev, null),
    page: serverPage,
    selected: res.newId,
    dragPart: undefined
  }))
}
