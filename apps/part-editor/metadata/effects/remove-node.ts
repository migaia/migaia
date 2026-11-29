/**
 * Removes the currently selected node (or clears a column template root) via `dev-server.writePage`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { applyRemoveNode } from '../helpers/draft-ops.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'removeNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Removes the selected node, selects its parent (or owning table), and persists immediately. */
export async function removeNode(ctx: IProjectEffectContext<'remove-node'>): Promise<void> {
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page || !draft.selected) return
  const res = applyRemoveNode(draft.page, draft.selected)
  if (!res) return

  const prev = draft.page
  ctx.stores.draft.update((d) => ({
    ...d,
    past: [...(d as unknown as IDraftState).past, prev],
    future: [],
    page: res.page,
    selected: res.nextSelected
  }))
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: { phase: 'writing', lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs, paintMs: undefined }
  }))

  const writeRes = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: res.page,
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
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: res.page.id,
    nodeId: res.nextSelected
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
}
