/**
 * Moves a free-layout child to snapped `x`/`y` coordinates and schedules a debounced write via
 * `dev-server`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { applyMoveFreeNode } from '../helpers/draft-ops.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState, IWritePageResult } from '../types.ts'

export default defineEffect({
  run: 'moveFreeNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Applies free-layout movement to the draft page and persists via debounced `dev-server.writePage`. */
export async function moveFreeNode(ctx: IProjectEffectContext<'move-free-node'>): Promise<void> {
  const detail = ctx.detail as
    | { readonly id: string; readonly x: number; readonly y: number }
    | undefined
  if (!detail) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!draft.page) return
  const next = applyMoveFreeNode(draft.page, detail.id, detail.x, detail.y)
  if (!next) return

  const prev = draft.page
  ctx.stores.draft.update((d) => ({
    ...d,
    past: [...(d as unknown as IDraftState).past, prev],
    future: [],
    page: next
  }))
  ctx.stores.ui.update((u) => ({
    ...u,
    pendingWriteAt: performance.now(),
    writeStatus: {
      phase: 'writing',
      lastWriteMs: (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: undefined
    }
  }))

  const writeRes = (await ctx.resources['dev-server'].writePage({
    project: project.projectId,
    page: next,
    immediate: false
  })) as IWritePageResult
  if (writeRes.coalesced) return

  ctx.stores.ui.update((u) => ({
    ...u,
    writeStatus: {
      phase: writeRes.ok ? 'saved' : 'error',
      error: writeRes.error,
      lastWriteMs: writeRes.lastWriteMs ?? (u as unknown as IUiState).writeStatus.lastWriteMs,
      paintMs: (u as unknown as IUiState).writeStatus.paintMs
    }
  }))
  if (!writeRes.ok) return

  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: next.id,
    nodeId: detail.id
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
}
