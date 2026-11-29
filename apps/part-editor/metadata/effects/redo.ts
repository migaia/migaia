/**
 * Re-applies the next history entry to the active page draft and flushes via `dev-server.writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'redoDraft',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-void',
  result: 'studio-void'
})

/** Pops the redo stack, flushes the next page immediately, and refreshes state + code. */
export async function redoDraft(ctx: IProjectEffectContext<'redo'>): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (draft.future.length === 0 || !draft.page) return
  const next = draft.future[0]

  ctx.stores.draft.update((d) => ({
    ...d,
    past: (d as unknown as IDraftState).page ? [...(d as unknown as IDraftState).past, (d as unknown as IDraftState).page] : (d as unknown as IDraftState).past,
    page: next,
    future: (d as unknown as IDraftState).future.slice(1)
  }))
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: { phase: 'writing', lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs, paintMs: undefined }
  }))

  const writeRes = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: next,
    immediate: true
  })) as IWritePageResult
  if (writeRes.coalesced) return

  ctx.stores.ui.update((u) => ({
    ...u,
    ...(writeRes.ok ? { frameKey: Number((u as unknown as IUiState).frameKey ?? 0) + 1 } : {}),
    writeStatus: {
      phase: writeRes.ok ? 'saved' : 'error',
      error: writeRes.error,
      lastWriteMs: writeRes.lastWriteMs ?? (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: (u as unknown as IUiState).writeStatus.paintMs
    }
  }))
  if (!writeRes.ok) return

  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  const selectedId = (ctx.stores.draft.get() as IDraftState).selected
  if (selectedId) {
    const codeData = (await ctx.resources['dev-server'].getNodeCode({
      project: project.projectId,
      pageId: next.id,
      nodeId: selectedId
    })) as { readonly metadata?: unknown; readonly code: string }
    ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
  } else {
    ctx.stores.project.update((s) => ({ ...s, state: nextState }))
  }
}
