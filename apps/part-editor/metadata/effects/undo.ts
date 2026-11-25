/**
 * Reverts the active page draft to the previous history entry and flushes via `dev-server.writePage`.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'undoDraft',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server']
})

/** Pops the undo stack, flushes the previous page immediately, and refreshes state + code. */
export async function undoDraft(ctx: IEffectContext): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (draft.past.length === 0 || !draft.page) return
  const prev = draft.past[draft.past.length - 1]

  ctx.stores.draft.update((d: IDraftState) => ({
    ...d,
    past: d.past.slice(0, -1),
    page: prev,
    future: d.page ? [d.page, ...d.future] : d.future
  }))
  ctx.stores.ui.update((u: IUiState) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: { phase: 'writing', lastWriteMs: u.writeStatus.lastWriteMs, paintMs: undefined }
  }))

  const writeRes = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: prev,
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
  const selectedId = (ctx.stores.draft.get() as IDraftState).selected
  if (selectedId) {
    const codeData = (await ctx.resources['dev-server'].getNodeCode({
      project: project.projectId,
      pageId: prev.id,
      nodeId: selectedId
    })) as { readonly metadata?: unknown; readonly code: string }
    ctx.stores.project.update((s: IProjectState) => ({ ...s, state: nextState, codeData }))
  } else {
    ctx.stores.project.update((s: IProjectState) => ({ ...s, state: nextState }))
  }
}
