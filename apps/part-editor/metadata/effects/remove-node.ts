/**
 * Removes the currently selected node (or clears a column template root) via `dev-server.writePage`.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import { applyRemoveNode } from '../helpers/draft-ops.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'removeNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server']
})

/** Removes the selected node, selects its parent (or owning table), and persists immediately. */
export async function removeNode(ctx: IEffectContext): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page || !draft.selected) return
  const res = applyRemoveNode(draft.page, draft.selected)
  if (!res) return

  const prev = draft.page
  ctx.stores.draft.update((d: IDraftState) => ({
    ...d,
    past: [...d.past, prev],
    future: [],
    page: res.page,
    selected: res.nextSelected
  }))
  ctx.stores.ui.update((u: IUiState) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: { phase: 'writing', lastWriteMs: u.writeStatus.lastWriteMs, paintMs: undefined }
  }))

  const writeRes = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: res.page,
    immediate: true
  })) as IWritePageResult
  if (writeRes.coalesced) return

  ctx.stores.ui.update((u: IUiState) => ({
    ...u,
    writeStatus: {
      phase: writeRes.ok ? 'saved' : 'error',
      error: writeRes.error,
      lastWriteMs: writeRes.lastWriteMs ?? u.writeStatus.lastWriteMs,
      paintMs: u.writeStatus.paintMs
    }
  }))
  if (!writeRes.ok) return

  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: res.page.id,
    nodeId: res.nextSelected
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s: IProjectState) => ({ ...s, state: nextState, codeData }))
}
