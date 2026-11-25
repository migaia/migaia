/**
 * Applies a structured inspector patch to the selected node and persists via `dev-server.writePage`.
 */
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import { applyNodePatch } from '../helpers/draft-ops.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { INodePatch, IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'patchNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server']
})

/** Applies an inspector patch, writes via debounced/flushed `dev-server`, and syncs state + code. */
export async function patchNode(ctx: IEffectContext): Promise<void> {
  const patch = ctx.detail as INodePatch | undefined
  if (!patch) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page || !draft.selected) return
  const next = applyNodePatch(draft.page, draft.selected, patch)
  if (!next) return

  const prev = draft.page
  const selectedId = draft.selected
  ctx.stores.draft.update((d: IDraftState) => ({ ...d, past: [...d.past, prev], future: [], page: next }))
  ctx.stores.ui.update((u: IUiState) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: { phase: 'writing', lastWriteMs: u.writeStatus.lastWriteMs, paintMs: undefined }
  }))

  const result = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: next,
    immediate: patch.immediate === true
  })) as IWritePageResult
  if (result.coalesced) return

  ctx.stores.ui.update((u: IUiState) => ({
    ...u,
    writeStatus: {
      phase: result.ok ? 'saved' : 'error',
      error: result.error,
      lastWriteMs: result.lastWriteMs ?? u.writeStatus.lastWriteMs,
      paintMs: u.writeStatus.paintMs
    }
  }))
  if (!result.ok) return

  const nextState = (await ctx.resources['dev-server'].getState({ project: project.projectId })) as IState
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: next.id,
    nodeId: selectedId
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s: IProjectState) => ({ ...s, state: nextState, codeData }))
}
