/**
 * Inserts a dropped part into a container node (appended as last child) or right after a leaf node,
 * persisting through `POST /__part/edit` (`add-node`) with fallback to `writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { applyInsertNode } from '../helpers/draft-ops.ts'
import { draftWriteOrder } from '../helpers/draft-write-order.ts'
import { landedPage } from '../helpers/landed-page.ts'
import { savePendingPage, writeLandedPage } from '../helpers/pending-page.ts'
import { appendHistoryStep } from '../helpers/e4-ops.ts'
import { resolveDropPlacement } from '../helpers/drop-placement.ts'
import { buildPartLookup, lookupPart } from '../helpers/tree.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'insertNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/**
 * Inserts a new part instance into `parentId` (container append or leaf insert-after). It runs in
 * the draft write order, after the step edits queued before it, because it reads the page back from
 * the server into the draft.
 */
export function insertNode(ctx: IProjectEffectContext<'insert-node'>): Promise<void> {
  return draftWriteOrder.run(() => insertNodeNow(ctx))
}

/** Inserts the dropped part once the writes queued before it ran. */
async function insertNodeNow(ctx: IProjectEffectContext<'insert-node'>): Promise<void> {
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

  // A page write still waiting would land after this server edit and the page read back below.
  await savePendingPage(ctx.resources['dev-server'], project.projectId, prev)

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
  /** Stored page with the draft edits made while the insert ran. */
  const landed = landedPage(prev, (ctx.stores.draft.get() as IDraftState).page, serverPage)
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, prev, null),
    page: landed,
    selected: res.newId,
    dragPart: undefined
  }))
  await writeLandedPage(ctx.resources['dev-server'], project.projectId, landed, serverPage)
}
